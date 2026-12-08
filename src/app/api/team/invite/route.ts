/*
 * /api/team/invite: Owner/Admin creates or revokes single-use hashed email invitations
 * for subroles strictly allowed by RBAC rank checks (`canAssignRole`).
 */
import { openAuthed } from "@/lib/server/authContext";
import { createInvitationPg, revokeInvitationPg } from "@/lib/server/authRepo";
import { canAssignRole, isValidCompanyRole, sanitizeCustomPermissions } from "@/lib/rbac";
import { failed, json, readJson } from "../../_shared";

export async function POST(req: Request) {
  const ctx = await openAuthed(req, "team:invite");
  if (ctx instanceof Response) return ctx;
  const body = (await readJson(req)) as Record<string, unknown> | Response;
  if (body instanceof Response) return body;

  const email = String(body.email ?? "").trim().toLowerCase();
  const role = body.role;
  const jobTitle = body.jobTitle ? String(body.jobTitle).trim().slice(0, 80) : null;
  const customPermissions = sanitizeCustomPermissions(body.customPermissions);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "invalid_email", detail: "Enter a valid team member email." }, 400);
  }
  if (!isValidCompanyRole(role) || role === "owner") {
    return json({ error: "invalid_role", detail: "Select a valid assignable subrole." }, 400);
  }
  if (!canAssignRole(ctx.membership.role, role)) {
    return json({ error: "forbidden_role_escalation", detail: "You cannot assign a role at or above your own level." }, 403);
  }
  if (email === ctx.email.toLowerCase()) {
    return json({ error: "cannot_invite_self" }, 400);
  }

  try {
    const created = await createInvitationPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      inviteeEmail: email,
      role,
      jobTitle,
      customPermissions,
      ipHash: ctx.ipHash,
    });
    const origin = new URL(req.url).origin;
    const inviteUrl = `${origin}/invite/${encodeURIComponent(created.rawToken)}`;
    return json({ ok: true, invitationId: created.invitationId, inviteUrl, expiresAt: created.expiresAt });
  } catch (e) {
    return failed("invite_create_failed", e);
  }
}

export async function DELETE(req: Request) {
  const ctx = await openAuthed(req, "team:invite");
  if (ctx instanceof Response) return ctx;
  const invitationId = new URL(req.url).searchParams.get("id");
  if (!invitationId || !/^[0-9a-f-]{36}$/i.test(invitationId)) {
    return json({ error: "bad_invitation_id" }, 400);
  }
  try {
    await revokeInvitationPg(ctx.sql, {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      invitationId,
      ipHash: ctx.ipHash,
    });
    return json({ ok: true });
  } catch (e) {
    return failed("invite_revoke_failed", e);
  }
}
