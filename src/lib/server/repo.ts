/*
 * GeM-Ready database: schema, migrations and the queries the API uses.
 * SQLite through Node's built-in node:sqlite (no native package to compile).
 * Each record keeps its full JSON in `data`, plus the columns we query or report on.
 * Functions take the database handle, so tests run against an in-memory database.
 */
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { CompanyProfile, TenderSpec, VaultDocument } from "../types";
import type { PaymentOrder } from "../paymentGuard";

export interface WorkspaceState {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  uploadedTenders: TenderSpec[];
  generatedTenderIds: Record<string, boolean>;
  unlockedTenderIds?: Record<string, boolean>;
  proUnlocked?: boolean;
  selectedTenderId?: string;
  orders: PaymentOrder[];
  /** ISO time of the client's last change; the newer copy wins when the app loads. */
  savedAt: string;
}

export interface CatalogData {
  initialCompany: CompanyProfile | null;
  initialVaultDocs: VaultDocument[] | null;
  sampleTenders: TenderSpec[];
  bankRates: { from: string; rate: number; src: { t: string; u: string } }[];
  sources: Record<string, { t: string; u: string }>;
}

export interface AuditRun {
  tenderId: string;
  gemBidNumber: string;
  verdict: string;
  passCount: number;
  failCount: number;
  verifyCount: number;
  runAt: string;
}

/* Each entry upgrades the schema by one version. Never edit a shipped entry; add a new one. */
const MIGRATIONS: string[] = [
  `CREATE TABLE workspaces (
     id TEXT PRIMARY KEY,
     selected_tender_id TEXT,
     generated_tender_ids TEXT NOT NULL DEFAULT '{}',
     saved_at TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE company_profiles (
     workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
     legal_name TEXT NOT NULL,
     pan TEXT,
     gstin TEXT,
     udyam_number TEXT,
     seller_type TEXT,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE vault_documents (
     workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     doc_type TEXT NOT NULL,
     title TEXT,
     issue_date TEXT,
     expiry_date TEXT,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     PRIMARY KEY (workspace_id, id)
   );
   CREATE INDEX vault_documents_expiry ON vault_documents(workspace_id, expiry_date);
   CREATE TABLE tenders (
     workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     gem_bid_number TEXT,
     buyer_name TEXT,
     bid_end_date TEXT,
     file_name TEXT,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     PRIMARY KEY (workspace_id, id)
   );
   CREATE TABLE payment_orders (
     workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     tender_id TEXT,
     contract TEXT,
     buyer_name TEXT,
     buyer_kind TEXT,
     amount_inr REAL,
     delivered_on TEXT,
     crac_on TEXT,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     PRIMARY KEY (workspace_id, id)
   );
   CREATE INDEX payment_orders_crac ON payment_orders(workspace_id, crac_on);
   CREATE TABLE audit_runs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     tender_id TEXT NOT NULL,
     gem_bid_number TEXT,
     verdict TEXT NOT NULL,
     pass_count INTEGER NOT NULL,
     fail_count INTEGER NOT NULL,
     verify_count INTEGER NOT NULL,
     run_at TEXT NOT NULL
   );
   CREATE INDEX audit_runs_ws ON audit_runs(workspace_id, run_at);`,
  `ALTER TABLE workspaces ADD COLUMN unlocked_tender_ids TEXT NOT NULL DEFAULT '{}';
   ALTER TABLE workspaces ADD COLUMN pro_unlocked INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE IF NOT EXISTS bid_unlocks (
     workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     tender_id TEXT NOT NULL,
     tier TEXT NOT NULL,
     amount_inr INTEGER NOT NULL,
     unlocked_at TEXT NOT NULL,
     PRIMARY KEY (workspace_id, tender_id)
   );
   CREATE TABLE IF NOT EXISTS reference_tenders (
     id TEXT PRIMARY KEY,
     position INTEGER NOT NULL,
     gem_bid_number TEXT NOT NULL,
     buyer_name TEXT NOT NULL,
     bid_end_date TEXT NOT NULL,
     pdf_url TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS seed_defaults (
     key TEXT PRIMARY KEY,
     category TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS regulatory_sources (
     key TEXT PRIMARY KEY,
     title TEXT NOT NULL,
     url TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS rbi_bank_rates (
     effective_from TEXT PRIMARY KEY,
     rate_pct REAL NOT NULL,
     source_key TEXT,
     source_title TEXT NOT NULL,
     source_url TEXT NOT NULL
   );`,
  `ALTER TABLE vault_documents ADD COLUMN storage_bucket TEXT;
   ALTER TABLE vault_documents ADD COLUMN storage_path TEXT;
   ALTER TABLE vault_documents ADD COLUMN mime_type TEXT;
   ALTER TABLE vault_documents ADD COLUMN file_size_kb INTEGER;
   ALTER TABLE vault_documents ADD COLUMN extracted_text TEXT;`,
  `CREATE TABLE IF NOT EXISTS user_profiles (
     user_id TEXT PRIMARY KEY,
     email TEXT NOT NULL,
     full_name TEXT,
     avatar_url TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS companies (
     id TEXT PRIMARY KEY,
     legal_name TEXT NOT NULL,
     pan TEXT NOT NULL,
     gstin TEXT NOT NULL,
     udyam_number TEXT,
     seller_type TEXT NOT NULL,
     created_by TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS company_memberships (
     id TEXT PRIMARY KEY,
     company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL,
     role TEXT NOT NULL,
     job_title TEXT,
     custom_permissions TEXT NOT NULL DEFAULT '{}',
     status TEXT NOT NULL DEFAULT 'active',
     invited_by TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     UNIQUE(company_id, user_id)
   );
   CREATE TABLE IF NOT EXISTS company_invitations (
     id TEXT PRIMARY KEY,
     company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
     invitee_email TEXT NOT NULL,
     role TEXT NOT NULL,
     job_title TEXT,
     custom_permissions TEXT NOT NULL DEFAULT '{}',
     token_hash TEXT NOT NULL UNIQUE,
     invited_by TEXT NOT NULL,
     expires_at TEXT NOT NULL,
     accepted_at TEXT,
     revoked_at TEXT,
     created_at TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS security_audit_logs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     company_id TEXT,
     actor_user_id TEXT,
     action TEXT NOT NULL,
     target_type TEXT,
     target_id TEXT,
     metadata TEXT NOT NULL DEFAULT '{}',
     ip_hash TEXT,
     created_at TEXT NOT NULL
   );
   ALTER TABLE workspaces ADD COLUMN company_id TEXT;
   ALTER TABLE workspaces ADD COLUMN created_by TEXT;`,
  `DROP TABLE IF EXISTS company_invitations;`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Brings the schema up to date. Safe to call on every start. Returns the version. */
export function migrate(db: DatabaseSync): number {
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value: string } | undefined;
  let v = row ? Number(row.value) : 0;
  while (v < MIGRATIONS.length) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]);
      v += 1;
      db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(v));
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return v;
}

/** A workspace id is a random UUID made in the browser. It is not a login. */
export const isWorkspaceId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(id);

const parse = <T,>(s: string): T => JSON.parse(s) as T;

export function loadWorkspace(db: DatabaseSync, ws: string): WorkspaceState | null {
  const w = db.prepare("SELECT * FROM workspaces WHERE id = ?").get(ws) as
    | {
        selected_tender_id: string | null;
        generated_tender_ids: string;
        unlocked_tender_ids?: string;
        pro_unlocked?: number;
        saved_at: string;
      }
    | undefined;
  if (!w) return null;
  const company = db.prepare("SELECT data FROM company_profiles WHERE workspace_id = ?").get(ws) as { data: string } | undefined;
  if (!company) return null;
  const rows = (sql: string) => (db.prepare(sql).all(ws) as { data: string }[]).map((r) => parse<never>(r.data));
  return {
    company: parse<CompanyProfile>(company.data),
    vaultDocs: rows("SELECT data FROM vault_documents WHERE workspace_id = ? ORDER BY rowid"),
    uploadedTenders: rows("SELECT data FROM tenders WHERE workspace_id = ? ORDER BY rowid"),
    orders: rows("SELECT data FROM payment_orders WHERE workspace_id = ? ORDER BY rowid"),
    generatedTenderIds: parse<Record<string, boolean>>(w.generated_tender_ids),
    unlockedTenderIds: w.unlocked_tender_ids ? parse<Record<string, boolean>>(w.unlocked_tender_ids) : {},
    proUnlocked: Boolean(w.pro_unlocked),
    selectedTenderId: w.selected_tender_id ?? undefined,
    savedAt: w.saved_at,
  };
}

/**
 * A value SQLite can store. node:sqlite refuses undefined and booleans, so a profile or order with a
 * missing field (an older save, a half-filled form) is stored with NULL there instead of failing the save.
 */
const v = (x: unknown): SQLInputValue =>
  x == null ? null : typeof x === "string" || typeof x === "number" || typeof x === "bigint" ? x : String(x);

/**
 * Saves the whole workspace in one transaction: records the client no longer has are removed.
 * The client is the source of truth for its own workspace (one seller, one browser, for now).
 */
export function saveWorkspace(db: DatabaseSync, ws: string, s: WorkspaceState): void {
  const now = new Date().toISOString();
  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO workspaces (id, selected_tender_id, generated_tender_ids, unlocked_tender_ids, pro_unlocked, saved_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET selected_tender_id = excluded.selected_tender_id,
         generated_tender_ids = excluded.generated_tender_ids, unlocked_tender_ids = excluded.unlocked_tender_ids,
         pro_unlocked = excluded.pro_unlocked, saved_at = excluded.saved_at, updated_at = excluded.updated_at`
    ).run(
      ws,
      v(s.selectedTenderId),
      JSON.stringify(s.generatedTenderIds ?? {}),
      JSON.stringify(s.unlockedTenderIds ?? {}),
      s.proUnlocked ? 1 : 0,
      v(s.savedAt),
      now,
      now
    );

    const c = s.company;
    db.prepare(
      `INSERT INTO company_profiles (workspace_id, legal_name, pan, gstin, udyam_number, seller_type, data, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET legal_name = excluded.legal_name, pan = excluded.pan, gstin = excluded.gstin,
         udyam_number = excluded.udyam_number, seller_type = excluded.seller_type, data = excluded.data, updated_at = excluded.updated_at`
    ).run(ws, v(c.legal_name), v(c.pan), v(c.gstin), v(c.udyam_number), v(c.seller_type), JSON.stringify(c), now);

    for (const t of ["vault_documents", "tenders", "payment_orders", "bid_unlocks"]) db.prepare(`DELETE FROM ${t} WHERE workspace_id = ?`).run(ws);
    const bu = db.prepare(
      "INSERT INTO bid_unlocks (workspace_id, tender_id, tier, amount_inr, unlocked_at) VALUES (?, ?, ?, ?, ?)"
    );
    for (const [tid, unlocked] of Object.entries(s.unlockedTenderIds ?? {})) {
      if (unlocked) bu.run(ws, tid, "bid_299", 299, now);
    }
    if (s.proUnlocked) bu.run(ws, "__pro__", "pro_1999", 1999, now);
    const vd = db.prepare(
      `INSERT INTO vault_documents
       (workspace_id, id, doc_type, title, issue_date, expiry_date, storage_bucket, storage_path, mime_type, file_size_kb, extracted_text, data, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const d of s.vaultDocs) {
      vd.run(
        ws,
        v(d.id),
        v(d.doc_type),
        v(d.title),
        v(d.issue_date),
        v(d.expiry_date),
        v(d.storage_bucket),
        v(d.storage_path),
        v(d.mime),
        v(d.file_size_kb),
        v(d.extracted_text),
        JSON.stringify(d),
        now
      );
    }
    const td = db.prepare(
      "INSERT INTO tenders (workspace_id, id, gem_bid_number, buyer_name, bid_end_date, file_name, data, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    );
    for (const t of s.uploadedTenders) td.run(ws, v(t.id), v(t.gem_bid_number), v(t.buyer_name), v(t.bid_end_date), v(t.file_name), JSON.stringify(t), now);
    const od = db.prepare(
      `INSERT INTO payment_orders (workspace_id, id, tender_id, contract, buyer_name, buyer_kind, amount_inr, delivered_on, crac_on, data, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const o of s.orders ?? []) {
      od.run(ws, v(o.id), v(o.tenderId), v(o.contract), v(o.buyerName), v(o.buyer), v(o.amountInr), v(o.deliveredOn), v(o.cracOn), JSON.stringify(o), now);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function deleteWorkspace(db: DatabaseSync, ws: string): void {
  db.exec("PRAGMA foreign_keys = ON");
  db.prepare("DELETE FROM workspaces WHERE id = ?").run(ws);
}

export function recordAuditRun(db: DatabaseSync, ws: string, r: AuditRun): void {
  db.prepare(
    `INSERT INTO audit_runs (workspace_id, tender_id, gem_bid_number, verdict, pass_count, fail_count, verify_count, run_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(ws, v(r.tenderId), v(r.gemBidNumber), v(r.verdict), v(r.passCount), v(r.failCount), v(r.verifyCount), v(r.runAt));
}

export function listAuditRuns(db: DatabaseSync, ws: string, limit = 50): AuditRun[] {
  return (
    db
      .prepare(
        "SELECT tender_id, gem_bid_number, verdict, pass_count, fail_count, verify_count, run_at FROM audit_runs WHERE workspace_id = ? ORDER BY run_at DESC, id DESC LIMIT ?"
      )
      .all(ws, limit) as {
      tender_id: string;
      gem_bid_number: string;
      verdict: string;
      pass_count: number;
      fail_count: number;
      verify_count: number;
      run_at: string;
    }[]
  ).map((r) => ({
    tenderId: r.tender_id,
    gemBidNumber: r.gem_bid_number,
    verdict: r.verdict,
    passCount: r.pass_count,
    failCount: r.fail_count,
    verifyCount: r.verify_count,
    runAt: r.run_at,
  }));
}

/** What needs attention, straight from SQL: certificates expiring soon and orders still waiting for payment. */
export function attention(db: DatabaseSync, ws: string, todayISO: string, withinDays = 30) {
  const expiring = db
    .prepare(
      `SELECT id, doc_type, title, expiry_date FROM vault_documents
       WHERE workspace_id = ? AND expiry_date IS NOT NULL AND expiry_date <= date(?, '+' || ? || ' days')
       ORDER BY expiry_date`
    )
    .all(ws, todayISO, withinDays) as { id: string; doc_type: string; title: string; expiry_date: string }[];
  const unpaid = db
    .prepare(
      `SELECT id, contract, buyer_name, amount_inr, crac_on, CAST(julianday(?) - julianday(crac_on) AS INTEGER) AS days_since_crac
       FROM payment_orders WHERE workspace_id = ? AND COALESCE(json_extract(data, '$.paidOn'), '') = '' ORDER BY crac_on, rowid`
    )
    .all(todayISO, ws) as { id: string; contract: string; buyer_name: string; amount_inr: number; crac_on: string; days_since_crac: number }[];
  return { expiring, unpaid };
}

export function counts(db: DatabaseSync) {
  const n = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
  return {
    workspaces: n("workspaces"),
    vault_documents: n("vault_documents"),
    tenders: n("tenders"),
    bid_unlocks: n("bid_unlocks"),
    payment_orders: n("payment_orders"),
    audit_runs: n("audit_runs"),
  };
}

export function loadCatalog(db: DatabaseSync): CatalogData | null {
  const refTenders = (
    db.prepare("SELECT data FROM reference_tenders ORDER BY position").all() as { data: string }[]
  ).map((r) => parse<TenderSpec>(r.data));
  const defaults = db.prepare("SELECT key, data FROM seed_defaults").all() as { key: string; data: string }[];
  const srcRows = db.prepare("SELECT key, title, url FROM regulatory_sources").all() as {
    key: string;
    title: string;
    url: string;
  }[];
  const rateRows = db
    .prepare("SELECT effective_from, rate_pct, source_title, source_url FROM rbi_bank_rates ORDER BY effective_from")
    .all() as { effective_from: string; rate_pct: number; source_title: string; source_url: string }[];

  if (!refTenders.length && !defaults.length) return null;
  const defMap = Object.fromEntries(defaults.map((d) => [d.key, parse<unknown>(d.data)]));
  return {
    initialCompany: (defMap.initial_company as CompanyProfile | undefined) ?? null,
    initialVaultDocs: (defMap.initial_vault_docs as VaultDocument[] | undefined) ?? null,
    sampleTenders: refTenders,
    bankRates: rateRows.map((r) => ({
      from: r.effective_from,
      rate: r.rate_pct,
      src: { t: r.source_title, u: r.source_url },
    })),
    sources: Object.fromEntries(srcRows.map((s) => [s.key, { t: s.title, u: s.url }])),
  };
}

export function listVaultDocs(db: DatabaseSync, ws: string): VaultDocument[] {
  return (db.prepare("SELECT data FROM vault_documents WHERE workspace_id = ? ORDER BY rowid").all(ws) as { data: string }[]).map((r) =>
    parse<VaultDocument>(r.data)
  );
}

export function deleteVaultDoc(db: DatabaseSync, ws: string, docId: string): VaultDocument | null {
  const row = db.prepare("SELECT data FROM vault_documents WHERE workspace_id = ? AND id = ?").get(ws, docId) as { data: string } | undefined;
  db.prepare("DELETE FROM vault_documents WHERE workspace_id = ? AND id = ?").run(ws, docId);
  return row ? parse<VaultDocument>(row.data) : null;
}

export function seedVaultDocs(db: DatabaseSync, ws: string, fallbackCompany: CompanyProfile, sampleDocs: VaultDocument[]): VaultDocument[] {
  const now = new Date().toISOString();
  const cat = loadCatalog(db);
  const docs = cat?.initialVaultDocs?.length ? cat.initialVaultDocs : sampleDocs;
  const company = cat?.initialCompany ?? fallbackCompany;
  const existing = loadWorkspace(db, ws);
  saveWorkspace(db, ws, {
    company: existing?.company ?? company,
    vaultDocs: docs,
    uploadedTenders: existing?.uploadedTenders ?? [],
    generatedTenderIds: existing?.generatedTenderIds ?? {},
    unlockedTenderIds: existing?.unlockedTenderIds ?? {},
    proUnlocked: existing?.proUnlocked ?? false,
    selectedTenderId: existing?.selectedTenderId,
    orders: existing?.orders ?? [],
    savedAt: now,
  });
  return listVaultDocs(db, ws);
}
