/*
 * Shared migrated Postgres pool for Supabase (`DATABASE_URL`), reused across
 * store operations, auth membership checks, team management, and audit logging.
 */
import type { Sql } from "postgres";
import { dbEnabled } from "./db";
import * as P from "./pg";

const g = globalThis as unknown as {
  __gemReadyPgSql?: Promise<Sql | null>;
  __gemReadyPgUrl?: string;
};

export async function getPgSql(): Promise<Sql | null> {
  if (!dbEnabled()) return null;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  const problem = P.checkDatabaseUrl(url);
  if (problem) return null;

  if (g.__gemReadyPgUrl !== url) {
    const prev = g.__gemReadyPgSql;
    g.__gemReadyPgSql = undefined;
    g.__gemReadyPgUrl = url;
    prev?.then((s) => s?.end({ timeout: 2 })).catch(() => {});
  }
  if (g.__gemReadyPgSql) return g.__gemReadyPgSql;

  const p = (async () => {
    const sql = P.connectPg(url);
    try {
      await P.migratePg(sql);
      return sql;
    } catch {
      await sql.end({ timeout: 1 }).catch(() => {});
      return null;
    }
  })();
  g.__gemReadyPgSql = p;
  p.then((s) => {
    if (!s && g.__gemReadyPgSql === p) g.__gemReadyPgSql = undefined;
  });
  return p;
}
