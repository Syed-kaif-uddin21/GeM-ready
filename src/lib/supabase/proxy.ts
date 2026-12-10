/*
 * Edge/Proxy session verification using Supabase JWKS signature validation (`getClaims()`).
 * Redirects unauthenticated page requests to /login and rejects unauthenticated protected API requests with 401.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { PREVIEW_MODE } from "@/lib/previewMode";

const PUBLIC_PAGE_PREFIXES = ["/login", "/auth"];
const PUBLIC_API_PREFIXES = ["/api/catalog"];

function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  return res;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  // Local design preview (next dev only, see src/lib/previewMode.ts): pages open without a session.
  // API routes still check the session themselves, so nothing reaches the database.
  if (PREVIEW_MODE) {
    return applySecurityHeaders(supabaseResponse);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return applySecurityHeaders(supabaseResponse);
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
        if (headers) {
          Object.entries(headers).forEach(([k, v]) => supabaseResponse.headers.set(k, v));
        }
      },
    },
  });

  // Always call getClaims() immediately so tokens are cryptographically verified & refreshed.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const isPublicPage = PUBLIC_PAGE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const isPublicApi = PUBLIC_API_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!user && !isPublicPage && !isPublicApi) {
    if (isApi) {
      return applySecurityHeaders(
        NextResponse.json(
          { error: "unauthorized", detail: "Authentication required." },
          { status: 401, headers: { "cache-control": "no-store" } }
        )
      );
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    if (pathname !== "/") {
      redirectUrl.searchParams.set("next", pathname);
    }
    return applySecurityHeaders(NextResponse.redirect(redirectUrl));
  }

  if (user && pathname === "/login") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    redirectUrl.search = "";
    return applySecurityHeaders(NextResponse.redirect(redirectUrl));
  }

  return applySecurityHeaders(supabaseResponse);
}
