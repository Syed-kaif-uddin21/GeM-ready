/*
 * /api/workspace: authenticated, company-scoped workspace state.
 * Tenant isolation and field-level RBAC permissions are enforced strictly server-side.
 */
import type { WorkspaceState } from "@/lib/server/repo";
import { openAuthed, requiredWorkspacePutPermissions } from "@/lib/server/authContext";
import { recordSecurityLogPg } from "@/lib/server/authRepo";
import { hasPermission } from "@/lib/rbac";
import { failed, json, readJson } from "../_shared";

export async function GET(req: Request) {
  const ctx = await openAuthed(req, "audit:read");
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
  const ctx = await openAuthed(req, "audit:read");
  if (ctx instanceof Response) return ctx;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  if (!valid(body)) return json({ error: "bad_state" }, 400);
  const lists = [body.vaultDocs, body.uploadedTenders, body.orders ?? []];
  if (lists.some((l) => l.some((r) => !r || typeof (r as { id?: unknown }).id !== "string"))) {
    return json({ error: "bad_state", detail: "every record needs a string id" }, 400);
  }

  try {
    const prev = await ctx.store.load(ctx.ws);
    const needed = requiredWorkspacePutPermissions(prev, body);
    const missing = needed.find((p) => !hasPermission(ctx.membership, p));
    if (missing) {
      await recordSecurityLogPg(ctx.sql, {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "authz.workspace_put_denied",
        targetType: "permission",
        targetId: missing,
        metadata: { role: ctx.membership.role, needed },
        ipHash: ctx.ipHash,
      }).catch(() => {});
      return json({ error: "forbidden", detail: `Missing permission: ${missing}` }, 403);
    }

    await ctx.store.save(ctx.ws, { ...body, orders: body.orders ?? [] });

    if (needed.includes("audit:unlock")) {
      await recordSecurityLogPg(ctx.sql, {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "bid.unlocked",
        targetType: "workspace",
        targetId: ctx.ws,
        metadata: { proUnlocked: Boolean(body.proUnlocked), count: Object.keys(body.unlockedTenderIds ?? {}).length },
        ipHash: ctx.ipHash,
      }).catch(() => {});
    }
    if (needed.includes("packet:build")) {
      await recordSecurityLogPg(ctx.sql, {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "packet.built",
        targetType: "workspace",
        targetId: ctx.ws,
        metadata: { tenders: Object.keys(body.generatedTenderIds ?? {}) },
        ipHash: ctx.ipHash,
      }).catch(() => {});
    }
  } catch (e) {
    return failed("save_failed", e);
  }
  return json({ ok: true, savedAt: body.savedAt });
}

export async function DELETE(req: Request) {
  const ctx = await openAuthed(req, "company:delete");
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
