/* GET /api/me: returns authenticated user profile, memberships, active RBAC permissions, and pending email invites. */
import { COMPANY_HEADER, requireSessionUser } from "@/lib/server/authContext";
import { getPgSql } from "@/lib/server/pgPool";
import { getUserMembershipsPg, upsertUserProfilePg } from "@/lib/server/authRepo";
import { getEffectivePermissions } from "@/lib/rbac";
import { json } from "../_shared";

export async function GET(req: Request) {
  const identity = await requireSessionUser(req, true);
  if (identity instanceof Response) return identity;

  const sql = await getPgSql();
  if (!sql) {
    return json({ error: "database_off" }, 503);
  }

  if (identity.email) {
    await upsertUserProfilePg(sql, {
      userId: identity.userId,
      email: identity.email,
      fullName: identity.fullName,
      avatarUrl: identity.avatarUrl,
    }).catch(() => {});
  }

  const memberships = await getUserMembershipsPg(sql, identity.userId);
  const requestedCompanyId = req.headers.get(COMPANY_HEADER)?.trim();
  const activeMembership =
    (requestedCompanyId ? memberships.find((m) => m.companyId === requestedCompanyId) : undefined) ??
    memberships[0] ??
    null;

  const pendingInvites = identity.email
    ? await sql<{ id: string; company_name: string; role: string; expires_at: string }[]>`
        select i.id::text as id, c.legal_name as company_name, i.role, i.expires_at::text as expires_at
        from gem_ready.company_invitations i
        join gem_ready.companies c on c.id = i.company_id
        where lower(i.invitee_email) = ${identity.email.toLowerCase()}
          and i.accepted_at is null
          and i.revoked_at is null
          and i.expires_at > now()
        order by i.created_at desc`
    : [];

  return json({
    user: {
      id: identity.userId,
      email: identity.email,
      fullName: identity.fullName,
      emailConfirmed: identity.emailConfirmed,
    },
    memberships,
    activeMembership,
    permissions: activeMembership
      ? Array.from(getEffectivePermissions(activeMembership.role, activeMembership.customPermissions))
      : [],
    pendingInvites,
  });
}
