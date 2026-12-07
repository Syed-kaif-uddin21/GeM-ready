/* POST /api/invitations/accept: validates live verified session email & single-use token to join company. */
import { requireSessionUser, verifySameOrigin } from "@/lib/server/authContext";
import { acceptInvitationPg } from "@/lib/server/authRepo";
import { getPgSql } from "@/lib/server/pgPool";
import { failed, json, readJson } from "../../_shared";

export async function POST(req: Request) {
  const originErr = verifySameOrigin(req);
  if (originErr) return originErr;

  const identity = await requireSessionUser(req, true);
  if (identity instanceof Response) return identity;
  if (!identity.email) return json({ error: "email_required" }, 400);

  const body = (await readJson(req)) as Record<string, unknown> | Response;
  if (body instanceof Response) return body;

  const rawToken = typeof body.token === "string" ? body.token.trim() : undefined;
  const autoMatchByEmail = Boolean(body.autoMatchByEmail);
  if (!rawToken && !autoMatchByEmail) {
    return json({ error: "missing_token" }, 400);
  }

  const sql = await getPgSql();
  if (!sql) return json({ error: "database_off" }, 503);

  try {
    const accepted = await acceptInvitationPg(sql, {
      rawToken,
      userId: identity.userId,
      userEmail: identity.email,
      fullName: identity.fullName,
      autoMatchByEmail,
      ipHash: identity.ipHash,
    });
    if (!accepted) {
      return json({ error: "invite_invalid_or_expired", detail: "This invitation is invalid, revoked, or expired." }, 404);
    }
    return json({ ok: true, ...accepted });
  } catch (e) {
    if ((e as { code?: string }).code === "EMAIL_MISMATCH") {
      return json(
        {
          error: "invite_email_mismatch",
          detail: "This invitation was issued for a different email address. Sign in with the invited email.",
        },
        403
      );
    }
    return failed("invite_accept_failed", e);
  }
}
