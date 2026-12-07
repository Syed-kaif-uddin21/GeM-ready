/* /api/audit-runs: authenticated company audit run history. */
import type { AuditRun } from "@/lib/server/repo";
import { openAuthed } from "@/lib/server/authContext";
import { failed, json, readJson } from "../_shared";

export async function GET(req: Request) {
  const ctx = await openAuthed(req, "audit:read");
  if (ctx instanceof Response) return ctx;
  try {
    return json({ runs: await ctx.store.listAuditRuns(ctx.ws) });
  } catch (e) {
    return failed("database_error", e);
  }
}

export async function POST(req: Request) {
  const ctx = await openAuthed(req, "audit:run");
  if (ctx instanceof Response) return ctx;
  const b = (await readJson(req)) as AuditRun | Response;
  if (b instanceof Response) return b;
  if (!b || typeof b.tenderId !== "string" || typeof b.verdict !== "string") return json({ error: "bad_run" }, 400);
  try {
    await ctx.store.recordAuditRun(ctx.ws, {
      tenderId: b.tenderId,
      gemBidNumber: String(b.gemBidNumber ?? ""),
      verdict: b.verdict,
      passCount: Number(b.passCount) || 0,
      failCount: Number(b.failCount) || 0,
      verifyCount: Number(b.verifyCount) || 0,
      runAt: typeof b.runAt === "string" ? b.runAt : new Date().toISOString(),
    });
  } catch (e) {
    return failed("no_workspace", e, 409);
  }
  return json({ ok: true });
}
