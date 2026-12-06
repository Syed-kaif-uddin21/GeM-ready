/* GET /api/db: is the database on, which schema version, and how many records. */
import { dbEnabled, dbError, dbPath, getDb } from "@/lib/server/db";
import { SCHEMA_VERSION, counts } from "@/lib/server/repo";
import { json } from "../_shared";
import { relative } from "node:path";

export async function GET() {
  const db = getDb();
  if (!db) {
    const reason = dbEnabled()
      ? dbError() ?? "could not open"
      : (process.env.GEM_READY_DB ?? "").toLowerCase() === "off"
        ? "turned off by GEM_READY_DB=off"
        : "off in production until accounts exist; set GEM_READY_DB=on only where you control who can reach the app";
    return json({ enabled: false, reason });
  }
  return json({
    enabled: true,
    engine: "SQLite (node:sqlite)",
    // The file path is shown only in development, so a deployed copy does not reveal its folder layout.
    file: process.env.NODE_ENV === "production" ? undefined : relative(process.cwd(), dbPath()) || dbPath(),
    schemaVersion: SCHEMA_VERSION,
    counts: counts(db),
  });
}
