/* GET /api/attention: certificates expiring within 30 days and orders not yet marked paid. */
import { attention } from "@/lib/server/repo";
import { json, open } from "../_shared";

export async function GET(req: Request) {
  const o = open(req);
  if (o instanceof Response) return o;
  const today = new URL(req.url).searchParams.get("today") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return json({ error: "bad_date" }, 400);
  return json(attention(o.db, o.ws, today));
}
