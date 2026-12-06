/* GET /api/attention: certificates expiring within 30 days and orders not yet marked paid. */
import { failed, json, open } from "../_shared";

export async function GET(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  const today = new URL(req.url).searchParams.get("today") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return json({ error: "bad_date" }, 400);
  try {
    return json(await o.store.attention(o.ws, today));
  } catch (e) {
    return failed("database_error", e);
  }
}
