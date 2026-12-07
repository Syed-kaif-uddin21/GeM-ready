/*
 * /api/workspace: the seller's whole workspace (profile, Vault records, bids read, payment orders).
 * GET loads it, PUT saves it, DELETE removes it. PDFs and certificate files stay in the browser.
 */
import type { WorkspaceState } from "@/lib/server/repo";
import { failed, json, open, readJson } from "../_shared";

export async function GET(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  try {
    const state = await o.store.load(o.ws);
    return state ? json(state) : json({ error: "not_found" }, 404);
  } catch (e) {
    return failed("load_failed", e);
  }
}

function valid(b: unknown): b is WorkspaceState {
  const s = b as WorkspaceState;
  return (
    !!s &&
    typeof s === "object" &&
    !!s.company &&
    typeof s.company.legal_name === "string" &&
    Array.isArray(s.vaultDocs) &&
    Array.isArray(s.uploadedTenders) &&
    Array.isArray(s.orders ?? []) &&
    typeof s.savedAt === "string"
  );
}

export async function PUT(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  if (!valid(body)) return json({ error: "bad_state" }, 400);
  // Records without an id cannot be told apart, so they are refused rather than half-saved.
  const lists = [body.vaultDocs, body.uploadedTenders, body.orders ?? []];
  if (lists.some((l) => l.some((r) => !r || typeof (r as { id?: unknown }).id !== "string"))) return json({ error: "bad_state", detail: "every record needs a string id" }, 400);
  try {
    await o.store.save(o.ws, { ...body, orders: body.orders ?? [] });
  } catch (e) {
    return failed("save_failed", e);
  }
  return json({ ok: true, savedAt: body.savedAt });
}

export async function DELETE(req: Request) {
  const o = await open(req);
  if (o instanceof Response) return o;
  try {
    await o.store.remove(o.ws);
  } catch (e) {
    return failed("delete_failed", e);
  }
  return json({ ok: true });
}
