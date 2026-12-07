/* Shared helpers for the API routes. Every route answers 503 when the database is off or unreachable. */
import { getStore, storeReason, type Store } from "@/lib/server/store";
import { isWorkspaceId } from "@/lib/server/repo";

export const WORKSPACE_HEADER = "x-gem-ready-workspace";
/** Largest request body accepted (records only; PDFs stay in the browser). */
export const MAX_BODY_BYTES = 5 * 1024 * 1024;

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** The database and the caller's workspace id, or an error response. */
export async function open(req: Request): Promise<{ store: Store; ws: string } | Response> {
  const store = await getStore();
  if (!store) return json({ error: "database_off", detail: storeReason() }, 503);
  const ws = req.headers.get(WORKSPACE_HEADER);
  if (!isWorkspaceId(ws)) return json({ error: "bad_workspace", detail: `Send a workspace id in ${WORKSPACE_HEADER}.` }, 400);
  return { store, ws };
}

/** A database error as a JSON answer. The raw message is shown only in development. */
export function failed(error: string, e: unknown, status = 500): Response {
  const detail = process.env.NODE_ENV === "production" ? undefined : e instanceof Error ? e.message : String(e);
  return json({ error, detail }, status);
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
