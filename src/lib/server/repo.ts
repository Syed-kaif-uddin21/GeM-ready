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
  selectedTenderId?: string;
  orders: PaymentOrder[];
  /** ISO time of the client's last change; the newer copy wins when the app loads. */
  savedAt: string;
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
    | { selected_tender_id: string | null; generated_tender_ids: string; saved_at: string }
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
      `INSERT INTO workspaces (id, selected_tender_id, generated_tender_ids, saved_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET selected_tender_id = excluded.selected_tender_id,
         generated_tender_ids = excluded.generated_tender_ids, saved_at = excluded.saved_at, updated_at = excluded.updated_at`
    ).run(ws, v(s.selectedTenderId), JSON.stringify(s.generatedTenderIds ?? {}), v(s.savedAt), now, now);

    const c = s.company;
    db.prepare(
      `INSERT INTO company_profiles (workspace_id, legal_name, pan, gstin, udyam_number, seller_type, data, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET legal_name = excluded.legal_name, pan = excluded.pan, gstin = excluded.gstin,
         udyam_number = excluded.udyam_number, seller_type = excluded.seller_type, data = excluded.data, updated_at = excluded.updated_at`
    ).run(ws, v(c.legal_name), v(c.pan), v(c.gstin), v(c.udyam_number), v(c.seller_type), JSON.stringify(c), now);

    for (const t of ["vault_documents", "tenders", "payment_orders"]) db.prepare(`DELETE FROM ${t} WHERE workspace_id = ?`).run(ws);
    const vd = db.prepare(
      "INSERT INTO vault_documents (workspace_id, id, doc_type, title, issue_date, expiry_date, data, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    );
    for (const d of s.vaultDocs) vd.run(ws, v(d.id), v(d.doc_type), v(d.title), v(d.issue_date), v(d.expiry_date), JSON.stringify(d), now);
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
    payment_orders: n("payment_orders"),
    audit_runs: n("audit_runs"),
  };
}
