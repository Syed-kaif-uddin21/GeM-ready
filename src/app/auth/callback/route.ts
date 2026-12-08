/*
 * GET /auth/callback: OAuth (Google) & Email Confirmation PKCE code exchange.
 * Explicitly attaches Supabase SSR session cookies onto redirect responses, syncs user profile
 * (handling Google `name`/`picture` metadata), auto-accepts matching verified-email invites,
 * and routes new Google/email users to /onboarding or / safely.
 */
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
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

function resolveOrigin(request: NextRequest, fallbackOrigin: string): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost && process.env.NODE_ENV === "production") {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return fallbackOrigin;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const { searchParams } = url;
  const origin = resolveOrigin(request, url.origin);
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");
  const oauthErrorDesc = searchParams.get("error_description");
  const next = safeNextPath(searchParams.get("next"));

  if (oauthError) {
    const params = new URLSearchParams({ error: oauthError });
    if (oauthErrorDesc) params.set("error_description", oauthErrorDesc);
    return NextResponse.redirect(`${origin}/login?${params.toString()}`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const pendingCookies: Array<{ name: string; value: string; options: CookieOptions }> = [];
  const redirectWithCookies = (targetUrl: string) => {
    const res = NextResponse.redirect(targetUrl);
    pendingCookies.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
    return res;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            pendingCookies.push({ name, value, options });
          });
        },
      },
    }
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    const params = new URLSearchParams({ error: "auth_failed" });
    if (error.message) params.set("error_description", error.message);
    return redirectWithCookies(`${origin}/login?${params.toString()}`);
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;
  if (!user || !user.email) {
    return redirectWithCookies(`${origin}/login?error=session_missing`);
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fullName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    null;
  const avatarUrl =
    (typeof meta.avatar_url === "string" && meta.avatar_url.trim()) ||
    (typeof meta.picture === "string" && meta.picture.trim()) ||
    null;

  const sql = await getPgSql();
  if (sql) {
    const ipHash = hashIp(request.headers.get("x-forwarded-for")?.split(",")[0]?.trim());
    await upsertUserProfilePg(sql, {
      userId: user.id,
      email: user.email,
      fullName,
      avatarUrl,
    }).catch(() => {});

    let memberships = await getUserMembershipsPg(sql, user.id);

    // If user arrives with a verified email (including Google OAuth) matching a pending invite, bind automatically
    if (memberships.length === 0 && (user.email_confirmed_at || meta.email_verified === true) && !next.startsWith("/invite/")) {
      await acceptInvitationPg(sql, {
        userId: user.id,
        userEmail: user.email,
        fullName,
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
      return redirectWithCookies(`${origin}${next}`);
    }

    if (next.startsWith("/invite/")) {
      return redirectWithCookies(`${origin}${next}`);
    }
    return redirectWithCookies(`${origin}/onboarding`);
  }

  return redirectWithCookies(`${origin}${next}`);
}
