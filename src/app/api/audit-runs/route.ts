/* /api/audit-runs: a history of every audit run (GET lists the latest 50, POST records one). */
import type { AuditRun } from "@/lib/server/repo";
import { failed, json, open, readJson } from "../_shared";

export async function GET(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  try {
    return json({ runs: await o.store.listAuditRuns(o.ws) });
  } catch (e) {
    return failed("database_error", e);
  }
}

export async function POST(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  const b = (await readJson(req)) as AuditRun | Response;
  if (b instanceof Response) return b;
  if (!b || typeof b.tenderId !== "string" || typeof b.verdict !== "string") return json({ error: "bad_run" }, 400);
  // The workspace row must exist first (the app saves the workspace before recording runs).
  try {
    await o.store.recordAuditRun(o.ws, {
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
