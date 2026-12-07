/*
 * Server-side authentication, multi-tenant company resolution, RBAC authorization,
 * and security payload guards for Next.js API routes.
 */
import type { Sql } from "postgres";
import { createClient } from "@/lib/supabase/server";
import { getPgSql } from "./pgPool";
import { getStore, storeReason, type Store } from "./store";
import {
  getOrCreateCompanyWorkspacePg,
  getUserMembershipsPg,
  hashIp,
  recordSecurityLogPg,
} from "./authRepo";
import { hasPermission, type MembershipSummary, type Permission } from "../rbac";
import type { WorkspaceState } from "./repo";

export const COMPANY_HEADER = "x-gem-ready-company";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  accessToken: string | null;
  membership: MembershipSummary;
  memberships: MembershipSummary[];
  companyId: string;
  ws: string;
  sql: Sql;
  store: Store;
  ipHash: string | null;
}

export interface SessionIdentity {
  userId: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  emailConfirmed: boolean;
  accessToken: string | null;
  ipHash: string | null;
}

export function clientIpHash(req: Request): string | null {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  return hashIp(fwd);
}

/** Validates same-origin CSRF boundary on mutating requests when Origin header is present. */
export function verifySameOrigin(req: Request): Response | null {
  const origin = req.headers.get("origin");
  if (!origin) return null;
  try {
    const o = new URL(origin);
    const reqUrl = new URL(req.url);
    const hostHeader = req.headers.get("host");
    if (hostHeader && o.host !== hostHeader && o.host !== reqUrl.host) {
      return Response.json({ error: "forbidden_origin" }, { status: 403 });
    }
  } catch {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }
  return null;
}

/** Reads verified JWT claims (never trusting getSession without getClaims/getUser). */
export async function requireSessionUser(req: Request, verifyLiveUser = false): Promise<SessionIdentity | Response> {
  const supabase = await createClient();
  const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims();
  const claims = claimsData?.claims as
    | { sub?: string; email?: string; user_metadata?: Record<string, unknown>; email_verified?: boolean }
    | undefined;

  if (claimsErr || !claims?.sub) {
    return Response.json({ error: "unauthorized", detail: "Sign in required." }, { status: 401 });
  }

  let email = String(claims.email ?? "");
  let fullName = typeof claims.user_metadata?.full_name === "string" ? claims.user_metadata.full_name : null;
  let avatarUrl = typeof claims.user_metadata?.avatar_url === "string" ? claims.user_metadata.avatar_url : null;
  let emailConfirmed = Boolean(claims.email_verified ?? true);

  if (verifyLiveUser) {
    const { data: userRes, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userRes?.user) {
      return Response.json({ error: "unauthorized", detail: "Session invalid or revoked." }, { status: 401 });
    }
    email = userRes.user.email ?? email;
    emailConfirmed = Boolean(userRes.user.email_confirmed_at);
    fullName = (userRes.user.user_metadata?.full_name as string | undefined) ?? fullName;
    avatarUrl = (userRes.user.user_metadata?.avatar_url as string | undefined) ?? avatarUrl;
  }

  // After JWT verification above, getSession() supplies the bearer token for private Storage RLS forwarding if needed.
  const { data: sessData } = await supabase.auth.getSession();

  return {
    userId: claims.sub,
    email,
    fullName,
    avatarUrl,
    emailConfirmed,
    accessToken: sessData?.session?.access_token ?? null,
    ipHash: clientIpHash(req),
  };
}

/**
 * Authenticates the caller, verifies active membership in their selected company,
 * enforces the required RBAC permission, and resolves the server-owned workspace UUID.
 */
export async function openAuthed(
  req: Request,
  requiredPermission?: Permission
): Promise<AuthenticatedContext | Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    const originErr = verifySameOrigin(req);
    if (originErr) return originErr;
  }

  const identity = await requireSessionUser(req);
  if (identity instanceof Response) return identity;

  const [sql, store] = await Promise.all([getPgSql(), getStore()]);
  if (!sql || !store) {
    return Response.json({ error: "database_off", detail: storeReason() }, { status: 503 });
  }

  const memberships = await getUserMembershipsPg(sql, identity.userId);
  if (memberships.length === 0) {
    return Response.json(
      { error: "no_company", detail: "Create a company profile or accept an invite first." },
      { status: 403 }
    );
  }

  // Caller may hint which company they want among their verified memberships; never an unverified company.
  const requestedCompanyId = req.headers.get(COMPANY_HEADER)?.trim();
  const membership =
    (requestedCompanyId ? memberships.find((m) => m.companyId === requestedCompanyId) : undefined) ??
    memberships[0];

  if (requiredPermission && !hasPermission(membership, requiredPermission)) {
    await recordSecurityLogPg(sql, {
      companyId: membership.companyId,
      actorUserId: identity.userId,
      action: "authz.denied",
      targetType: "permission",
      targetId: requiredPermission,
      metadata: { role: membership.role, path: new URL(req.url).pathname, method: req.method },
      ipHash: identity.ipHash,
    }).catch(() => {});
    return Response.json(
      { error: "forbidden", detail: `Missing permission: ${requiredPermission}` },
      { status: 403 }
    );
  }

  const ws = await getOrCreateCompanyWorkspacePg(sql, membership.companyId, identity.userId);
  return {
    userId: identity.userId,
    email: identity.email,
    accessToken: identity.accessToken,
    membership,
    memberships,
    companyId: membership.companyId,
    ws,
    sql,
    store,
    ipHash: identity.ipHash,
  };
}

/**
 * Inspects which workspace slices a PUT /api/workspace call modifies and enforces the
 * exact subrole permissions needed for each mutated slice, preventing field tampering.
 */
export function requiredWorkspacePutPermissions(
  prev: WorkspaceState | null,
  next: WorkspaceState
): Permission[] {
  const perms = new Set<Permission>();
  const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  if (!prev) {
    perms.add("company:edit_profile");
    return [...perms];
  }
  if (!sameJson(prev.company, next.company)) perms.add("company:edit_profile");
  if (!sameJson(prev.vaultDocs, next.vaultDocs)) perms.add("vault:write");
  if (!sameJson(prev.uploadedTenders, next.uploadedTenders)) perms.add("audit:run");
  if (!sameJson(prev.orders ?? [], next.orders ?? [])) perms.add("payment:write");

  const unlockedChanged =
    !sameJson(prev.unlockedTenderIds ?? {}, next.unlockedTenderIds ?? {}) ||
    Boolean(prev.proUnlocked) !== Boolean(next.proUnlocked);
  if (unlockedChanged) perms.add("audit:unlock");

  if (!sameJson(prev.generatedTenderIds ?? {}, next.generatedTenderIds ?? {})) {
    perms.add("packet:build");
  }

  if (perms.size === 0) perms.add("audit:read");
  return [...perms];
}

/** Validates actual binary file signature (magic bytes) to prevent MIME-spoofed uploads. */
export function verifyAllowedFileMagic(bytes: Uint8Array, mime: string): boolean {
  if (bytes.byteLength < 4) return false;
  // %PDF
  if (mime === "application/pdf") {
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  }
  // PNG: 89 50 4E 47
  if (mime === "image/png") {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  // JPEG: FF D8 FF
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  // WEBP: RIFF....WEBP
  if (mime === "image/webp" && bytes.byteLength >= 12) {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}
