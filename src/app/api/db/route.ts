/* GET /api/db: authenticated database health check (never exposes table counts to anonymous callers). */
import { requireSessionUser } from "@/lib/server/authContext";
import { getStore, storeReason } from "@/lib/server/store";
import { failed, json } from "../_shared";

export async function GET(req: Request) {
  const identity = await requireSessionUser(req);
  if (identity instanceof Response) return identity;

  const store = await getStore();
  if (!store) return json({ enabled: false, reason: storeReason() });
  try {
    return json({
      enabled: true,
      engine: store.engine,
      location: process.env.NODE_ENV === "production" ? undefined : store.location,
      schemaVersion: store.schemaVersion,
    });
  } catch (e) {
    return failed("database_error", e);
  }
}
