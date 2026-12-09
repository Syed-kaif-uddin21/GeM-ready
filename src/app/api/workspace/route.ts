/*
 * /api/workspace: authenticated, company-scoped workspace state.
 */
import type { WorkspaceState } from "@/lib/server/repo";
import { openAuthed } from "@/lib/server/authContext";
import { recordSecurityLogPg } from "@/lib/server/authRepo";
import { failed, json, readJson } from "../_shared";

export async function GET(req: Request) {
  const ctx = await openAuthed(req);
  if (ctx instanceof Response) return ctx;
  try {
    const state = await ctx.store.load(ctx.ws);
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
  const ctx = await openAuthed(req);
  if (ctx instanceof Response) return ctx;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  if (!valid(body)) return json({ error: "bad_state" }, 400);
  const lists = [body.vaultDocs, body.uploadedTenders, body.orders ?? []];
  if (lists.some((l) => l.some((r) => !r || typeof (r as { id?: unknown }).id !== "string"))) {
    return json({ error: "bad_state", detail: "every record needs a string id" }, 400);
  }

  try {
    await ctx.store.save(ctx.ws, { ...body, orders: body.orders ?? [] });
  } catch (e) {
    return failed("save_failed", e);
  }
  return json({ ok: true, savedAt: body.savedAt });
}

export async function DELETE(req: Request) {
  const ctx = await openAuthed(req);
  if (ctx instanceof Response) return ctx;
  try {
    await ctx.store.remove(ctx.ws);
    await recordSecurityLogPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "workspace.cleared",
      targetType: "workspace",
      targetId: ctx.ws,
      ipHash: ctx.ipHash,
    }).catch(() => {});
  } catch (e) {
    return failed("delete_failed", e);
  }
  return json({ ok: true });
}
