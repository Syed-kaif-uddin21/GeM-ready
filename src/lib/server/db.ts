/*
 * Opens the GeM-Ready SQLite database once per server process.
 * On by default in development. In production it stays off unless GEM_READY_DB=on, because there is
 * no login yet: a workspace id is a random UUID, not an account. Turn it on only where you control access.
 * File: GEM_READY_DB_PATH, else ./data/gem-ready.sqlite (git-ignored).
 * Uses Node's built-in SQLite (Node 22.13 or newer). It is loaded inside getDb, so on an older Node the
 * routes answer "database off" and the app keeps working from the browser instead of failing.
 */
import type { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { migrate } from "./repo";

const g = globalThis as unknown as { __gemReadyDb?: DatabaseSync; __gemReadyDbError?: string };

export function dbEnabled(): boolean {
  const flag = (process.env.GEM_READY_DB ?? "").toLowerCase();
  if (flag === "off") return false;
  if (flag === "on") return true;
  return process.env.NODE_ENV !== "production";
}

export function dbPath(): string {
  return process.env.GEM_READY_DB_PATH ?? join(process.cwd(), "data", "gem-ready.sqlite");
}

/** The database, or null when it is off or could not be opened (the app then keeps data in the browser). */
export function getDb(): DatabaseSync | null {
  if (!dbEnabled()) return null;
  if (g.__gemReadyDb) return g.__gemReadyDb;
  try {
    const path = dbPath();
    mkdirSync(dirname(path), { recursive: true });
    const sqlite = process.getBuiltinModule("node:sqlite");
    if (!sqlite) throw new Error("this Node has no built-in SQLite (needs Node 22.13 or newer)");
    const db = new sqlite.DatabaseSync(path);
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA busy_timeout = 3000");
    migrate(db);
    g.__gemReadyDb = db;
    g.__gemReadyDbError = undefined;
    return db;
  } catch (e) {
    g.__gemReadyDbError = e instanceof Error ? e.message : String(e);
    return null;
  }
}

export const dbError = () => g.__gemReadyDbError;
