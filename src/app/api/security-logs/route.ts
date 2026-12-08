/* GET /api/security-logs: Owner/Admin-only immutable audit log feed for company security visibility. */
import { openAuthed } from "@/lib/server/authContext";
import { listSecurityLogsPg } from "@/lib/server/authRepo";
import { failed, json } from "../_shared";

export async function GET(req: Request) {
  const ctx = await openAuthed(req, "security:read_logs");
  if (ctx instanceof Response) return ctx;
  try {
    const logs = await listSecurityLogsPg(ctx.sql, ctx.companyId, 50);
    return json({ logs });
  } catch (e) {
    return failed("logs_load_failed", e);
  }
}
