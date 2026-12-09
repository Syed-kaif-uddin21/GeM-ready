/* GET /api/me: returns authenticated user profile and owned company workspaces. */
import { COMPANY_HEADER, requireSessionUser } from "@/lib/server/authContext";
import { getPgSql } from "@/lib/server/pgPool";
import { getUserMembershipsPg, upsertUserProfilePg } from "@/lib/server/authRepo";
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

  return json({
    user: {
      id: identity.userId,
      email: identity.email,
      fullName: identity.fullName,
      emailConfirmed: identity.emailConfirmed,
    },
    memberships,
    activeMembership,
  });
}
