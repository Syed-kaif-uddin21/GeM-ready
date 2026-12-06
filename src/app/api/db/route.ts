/* GET /api/db: is the database on, which engine, which schema version, and how many records. */
import { getStore, storeReason } from "@/lib/server/store";
import { failed, json } from "../_shared";

export async function GET() {
  const store = await getStore();
  if (!store) return json({ enabled: false, reason: storeReason() });
  try {
    return json({
      enabled: true,
      engine: store.engine,
      // Shown only in development, so a deployed copy does not reveal where its data lives.
      location: process.env.NODE_ENV === "production" ? undefined : store.location,
      schemaVersion: store.schemaVersion,
      counts: await store.counts(),
    });
  } catch (e) {
    return failed("database_error", e);
  }
}
