/*
 * The one place the API gets its database from.
 * - DATABASE_URL set: a hosted Postgres (Supabase, Neon or any Postgres), see pg.ts.
 * - Otherwise: the local SQLite file, see db.ts and repo.ts.
 * Both answer the same calls, so the routes and the browser do not care which one is in use.
 * The same on/off rule applies to both (db.ts dbEnabled): on in development, off in production
 * unless GEM_READY_DB=on, because there is no login yet.
 */
import { relative } from "node:path";
import type { Sql } from "postgres";
import { dbEnabled, dbError, dbPath, getDb } from "./db";
import * as R from "./repo";
import * as P from "./pg";

export interface Store {
  engine: string;
  /** Where the data is: the SQLite file or the Postgres host. Shown only in development. */
  location: string;
  schemaVersion: number;
  load(ws: string): Promise<R.WorkspaceState | null>;
  save(ws: string, s: R.WorkspaceState): Promise<void>;
  remove(ws: string): Promise<void>;
  recordAuditRun(ws: string, r: R.AuditRun): Promise<void>;
  listAuditRuns(ws: string): Promise<R.AuditRun[]>;
  attention(ws: string, todayISO: string): Promise<{ expiring: unknown[]; unpaid: unknown[] }>;
  counts(): Promise<ReturnType<typeof R.counts>>;
  catalog(): Promise<R.CatalogData | null>;
  listVault(ws: string): Promise<import("../types").VaultDocument[]>;
  deleteVaultDoc(ws: string, docId: string): Promise<import("../types").VaultDocument | null>;
  seedVault(
    ws: string,
    fallbackCompany: import("../types").CompanyProfile,
    sampleDocs: import("../types").VaultDocument[]
  ): Promise<import("../types").VaultDocument[]>;
  close(): Promise<void>;
}

function sqliteStore(): Store {
  const db = getDb();
  if (!db) throw new Error(dbError() ?? "could not open the SQLite file");
  return {
    engine: "SQLite (node:sqlite)",
    location: relative(process.cwd(), dbPath()) || dbPath(),
    schemaVersion: R.SCHEMA_VERSION,
    load: async (ws) => R.loadWorkspace(db, ws),
    save: async (ws, s) => R.saveWorkspace(db, ws, s),
    remove: async (ws) => R.deleteWorkspace(db, ws),
    recordAuditRun: async (ws, r) => R.recordAuditRun(db, ws, r),
    listAuditRuns: async (ws) => R.listAuditRuns(db, ws),
    attention: async (ws, today) => R.attention(db, ws, today),
    counts: async () => R.counts(db),
    catalog: async () => R.loadCatalog(db),
    listVault: async (ws) => R.listVaultDocs(db, ws),
    deleteVaultDoc: async (ws, docId) => R.deleteVaultDoc(db, ws, docId),
    seedVault: async (ws, fc, sd) => R.seedVaultDocs(db, ws, fc, sd),
    close: async () => {},
  };
}

async function postgresStore(url: string): Promise<Store> {
  const problem = P.checkDatabaseUrl(url);
  // Our own message never contains the password, so it is shown as it is.
  if (problem) throw Object.assign(new Error(problem), { safe: true });
  const sql: Sql = P.connectPg(url);
  try {
    const version = await P.migratePg(sql);
    const { engine, host } = P.describePg(url);
    return {
      engine,
      location: host,
      schemaVersion: version,
      load: (ws) => P.loadWorkspacePg(sql, ws),
      save: (ws, s) => P.saveWorkspacePg(sql, ws, s),
      remove: (ws) => P.deleteWorkspacePg(sql, ws),
      recordAuditRun: (ws, r) => P.recordAuditRunPg(sql, ws, r),
      listAuditRuns: (ws) => P.listAuditRunsPg(sql, ws),
      attention: (ws, today) => P.attentionPg(sql, ws, today),
      counts: () => P.countsPg(sql),
      catalog: () => P.loadCatalogPg(sql),
      listVault: (ws) => P.listVaultDocsPg(sql, ws),
      deleteVaultDoc: (ws, docId) => P.deleteVaultDocPg(sql, ws, docId),
      seedVault: (ws, fc, sd) => P.seedVaultDocsPg(sql, ws, fc, sd),
      close: () => sql.end({ timeout: 5 }),
    };
  } catch (e) {
    await sql.end({ timeout: 1 }).catch(() => {});
    throw e;
  }
}

/* Kept on globalThis so hot reloads in development reuse one connection pool. */
const g = globalThis as unknown as {
  __gemReadyStore?: Promise<Store | null>;
  __gemReadyStoreKey?: string;
  __gemReadyStoreError?: string;
  __gemReadyStoreFailedAt?: number;
};

/** A failed connection is tried again after this long, so a network blip does not need a restart. */
const RETRY_MS = 30_000;

/** The database, or null when it is off or cannot be reached (the app then keeps data in the browser). */
export async function getStore(): Promise<Store | null> {
  if (!dbEnabled()) return null;
  const url = process.env.DATABASE_URL?.trim();
  const key = url ? `pg:${url}` : `sqlite:${dbPath()}`;
  if (g.__gemReadyStoreKey !== key) {
    // The settings changed (for example DATABASE_URL was added to .env.local): drop the old connection.
    const old = g.__gemReadyStore;
    g.__gemReadyStore = undefined;
    g.__gemReadyStoreFailedAt = undefined;
    g.__gemReadyStoreKey = key;
    old?.then((s) => s?.close()).catch(() => {});
  }
  if (g.__gemReadyStore) return g.__gemReadyStore;
  if (g.__gemReadyStoreFailedAt && Date.now() - g.__gemReadyStoreFailedAt < RETRY_MS) return null;
  const p = (async () => {
    try {
      const s = url ? await postgresStore(url) : sqliteStore();
      g.__gemReadyStoreError = undefined;
      g.__gemReadyStoreFailedAt = undefined;
      return s;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      g.__gemReadyStoreError = url && !(e as { safe?: boolean }).safe ? P.scrubSecrets(message, url) : message;
      g.__gemReadyStoreFailedAt = Date.now();
      return null;
    }
  })();
  g.__gemReadyStore = p;
  p.then((s) => {
    if (!s && g.__gemReadyStore === p) g.__gemReadyStore = undefined;
  });
  return p;
}

/** Why the database is not in use. In production the raw error is not shown to the browser. */
export function storeReason(): string {
  if (!dbEnabled()) {
    return (process.env.GEM_READY_DB ?? "").toLowerCase() === "off"
      ? "turned off by GEM_READY_DB=off"
      : "off in production until accounts exist; set GEM_READY_DB=on only where you control who can reach the app";
  }
  if (process.env.NODE_ENV === "production") return "the database could not be reached";
  return g.__gemReadyStoreError ?? "could not open";
}
