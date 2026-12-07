/*
 * GET /auth/callback: OAuth (Google) & Email Confirmation PKCE code exchange.
 * Syncs user profile, auto-accepts matching verified-email invites if user has
 * zero memberships yet, and redirects safely (preventing Open Redirects).
 */
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPgSql } from "@/lib/server/pgPool";
import {
  acceptInvitationPg,
  getUserMembershipsPg,
  hashIp,
  recordSecurityLogPg,
  upsertUserProfilePg,
} from "@/lib/server/authRepo";

function safeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) return "/";
  return rawNext;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;
  if (!user || !user.email) {
    return NextResponse.redirect(`${origin}/login?error=session_missing`);
  }

  const sql = await getPgSql();
  if (sql) {
    const ipHash = hashIp(request.headers.get("x-forwarded-for")?.split(",")[0]?.trim());
    await upsertUserProfilePg(sql, {
      userId: user.id,
      email: user.email,
      fullName: (user.user_metadata?.full_name as string | undefined) ?? null,
      avatarUrl: (user.user_metadata?.avatar_url as string | undefined) ?? null,
    }).catch(() => {});

    let memberships = await getUserMembershipsPg(sql, user.id);

    // If user arrives cleanly with a verified email matching a pending company invite, bind automatically
    if (memberships.length === 0 && user.email_confirmed_at && !next.startsWith("/invite/")) {
      await acceptInvitationPg(sql, {
        userId: user.id,
        userEmail: user.email,
        fullName: (user.user_metadata?.full_name as string | undefined) ?? null,
        autoMatchByEmail: true,
        ipHash,
      }).catch(() => null);
      memberships = await getUserMembershipsPg(sql, user.id);
    }

    if (memberships.length > 0) {
      await recordSecurityLogPg(sql, {
        companyId: memberships[0].companyId,
        actorUserId: user.id,
        action: "auth.signed_in",
        targetType: "user",
        targetId: user.id,
        metadata: { provider: user.app_metadata?.provider ?? "email" },
        ipHash,
      }).catch(() => {});
      return NextResponse.redirect(`${origin}${next}`);
    }

    if (next.startsWith("/invite/")) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(`${origin}/onboarding`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
