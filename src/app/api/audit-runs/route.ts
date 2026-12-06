/* /api/audit-runs: a history of every audit run (GET lists the latest 50, POST records one). */
import { listAuditRuns, recordAuditRun, type AuditRun } from "@/lib/server/repo";
import { json, open, readJson } from "../_shared";

export async function GET(req: Request) {
  const o = open(req);
  if (o instanceof Response) return o;
  return json({ runs: listAuditRuns(o.db, o.ws) });
}

export async function POST(req: Request) {
  const o = open(req);
  if (o instanceof Response) return o;
  const b = (await readJson(req)) as AuditRun | Response;
  if (b instanceof Response) return b;
  if (!b || typeof b.tenderId !== "string" || typeof b.verdict !== "string") return json({ error: "bad_run" }, 400);
  // The workspace row must exist first (the app saves the workspace before recording runs).
  try {
    recordAuditRun(o.db, o.ws, {
      tenderId: b.tenderId,
      gemBidNumber: String(b.gemBidNumber ?? ""),
      verdict: b.verdict,
      passCount: Number(b.passCount) || 0,
      failCount: Number(b.failCount) || 0,
      verifyCount: Number(b.verifyCount) || 0,
      runAt: typeof b.runAt === "string" ? b.runAt : new Date().toISOString(),
    });
  } catch {
    return json({ error: "no_workspace" }, 409);
  }
  return json({ ok: true });
}
