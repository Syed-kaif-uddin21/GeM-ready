/* GET /api/attention: authenticated expiring certs and unpaid CRAC orders for company. */
import { openAuthed } from "@/lib/server/authContext";
import { failed, json } from "../_shared";

export async function GET(req: Request) {
  const ctx = await openAuthed(req, "audit:read");
  if (ctx instanceof Response) return ctx;
  const today = new URL(req.url).searchParams.get("today") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return json({ error: "bad_date" }, 400);
  try {
    return json(await ctx.store.attention(ctx.ws, today));
  } catch (e) {
    return failed("database_error", e);
  }
}
