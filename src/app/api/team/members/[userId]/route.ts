/*
 * /api/team/members/[userId]: updates a subuser's role/status/permissions or removes them.
 * Enforces non-escalation hierarchy checks and DB last-owner protection.
 */
import { openAuthed } from "@/lib/server/authContext";
import { removeMemberPg, updateMemberPg } from "@/lib/server/authRepo";
import { canModifyMember, isValidCompanyRole, sanitizeCustomPermissions } from "@/lib/rbac";
import { failed, json, readJson } from "../../../_shared";

export async function PATCH(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const ctx = await openAuthed(req, "team:manage");
  if (ctx instanceof Response) return ctx;
  const { userId: targetUserId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(targetUserId)) return json({ error: "bad_user_id" }, 400);

  const body = (await readJson(req)) as Record<string, unknown> | Response;
  if (body instanceof Response) return body;

  try {
    const [target] = await ctx.sql<{ role: string; status: "active" | "suspended"; job_title: string | null }[]>`
      select role, status, job_title from gem_ready.company_memberships
      where company_id = ${ctx.companyId}::uuid and user_id = ${targetUserId}::uuid`;
    if (!target || !isValidCompanyRole(target.role)) {
      return json({ error: "member_not_found" }, 404);
    }

    const nextRole = body.role ?? target.role;
    if (!isValidCompanyRole(nextRole)) return json({ error: "invalid_role" }, 400);
    const nextStatus = body.status === "suspended" ? "suspended" : "active";
    const nextJobTitle = body.jobTitle !== undefined ? String(body.jobTitle ?? "").trim().slice(0, 80) || null : target.job_title;
    const customPermissions = sanitizeCustomPermissions(body.customPermissions);

    if (!canModifyMember(ctx.membership.role, ctx.userId, target.role, targetUserId, nextRole)) {
      return json({ error: "forbidden_role_hierarchy", detail: "Insufficient rank to modify this member or assign that role." }, 403);
    }

    await updateMemberPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      targetUserId,
      role: nextRole,
      status: nextStatus,
      jobTitle: nextJobTitle,
      customPermissions,
      ipHash: ctx.ipHash,
    });
    return json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("last active company owner")) {
      return json({ error: "last_owner_protected", detail: msg }, 409);
    }
    return failed("member_update_failed", e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const ctx = await openAuthed(req, "team:manage");
  if (ctx instanceof Response) return ctx;
  const { userId: targetUserId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(targetUserId)) return json({ error: "bad_user_id" }, 400);

  try {
    const [target] = await ctx.sql<{ role: string }[]>`
      select role from gem_ready.company_memberships
      where company_id = ${ctx.companyId}::uuid and user_id = ${targetUserId}::uuid`;
    if (!target || !isValidCompanyRole(target.role)) return json({ error: "member_not_found" }, 404);

    if (!canModifyMember(ctx.membership.role, ctx.userId, target.role, targetUserId)) {
      return json({ error: "forbidden_role_hierarchy" }, 403);
    }

    await removeMemberPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      targetUserId,
      ipHash: ctx.ipHash,
    });
    return json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("last active company owner")) {
      return json({ error: "last_owner_protected", detail: msg }, 409);
    }
    return failed("member_remove_failed", e);
  }
}
