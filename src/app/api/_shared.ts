/* Shared helpers for the API routes. Every route answers 503 when the database is off. */
import { dbError, getDb } from "@/lib/server/db";
import { isWorkspaceId } from "@/lib/server/repo";

export const WORKSPACE_HEADER = "x-gem-ready-workspace";
/** Largest request body accepted (records only; PDFs stay in the browser). */
export const MAX_BODY_BYTES = 5 * 1024 * 1024;

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** The database and the caller's workspace id, or an error response. */
export function open(req: Request): { db: NonNullable<ReturnType<typeof getDb>>; ws: string } | Response {
  const db = getDb();
  if (!db) return json({ error: "database_off", detail: dbError() ?? "The database is turned off." }, 503);
  const ws = req.headers.get(WORKSPACE_HEADER);
  if (!isWorkspaceId(ws)) return json({ error: "bad_workspace", detail: `Send a workspace id in ${WORKSPACE_HEADER}.` }, 400);
  return { db, ws };
}

export async function readJson(req: Request): Promise<unknown | Response> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) return json({ error: "too_large" }, 413);
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: "too_large" }, 413);
  try {
    return JSON.parse(text);
  } catch {
    return json({ error: "bad_json" }, 400);
  }
}
