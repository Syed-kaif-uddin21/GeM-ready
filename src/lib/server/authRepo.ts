/*
 * Multi-tenant Postgres repository for companies, memberships (RBAC),
 * cryptographic invitations, scoped workspaces, and immutable security audit logs.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import type { CompanyProfile } from "../types";
import {
  sanitizeCustomPermissions,
  type CompanyRole,
  type CustomPermissions,
  type MembershipSummary,
} from "../rbac.ts";

export interface TeamMemberRow {
  membershipId: string;
  userId: string;
  email: string;
  fullName: string | null;
  role: CompanyRole;
  jobTitle: string | null;
  status: "active" | "suspended";
  customPermissions: CustomPermissions;
  createdAt: string;
}

export interface PendingInviteRow {
  id: string;
  inviteeEmail: string;
  role: CompanyRole;
  jobTitle: string | null;
  customPermissions: CustomPermissions;
  expiresAt: string;
  createdAt: string;
}

export interface SecurityLogRow {
  id: number;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export function hashInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

export function generateInviteToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(24).toString("base64url");
  return { rawToken, tokenHash: hashInviteToken(rawToken) };
}

export async function upsertUserProfilePg(
  sql: Sql,
  input: { userId: string; email: string; fullName?: string | null; avatarUrl?: string | null }
): Promise<void> {
  await sql`
    insert into gem_ready.user_profiles (user_id, email, full_name, avatar_url)
    values (${input.userId}::uuid, ${input.email.toLowerCase()}, ${input.fullName ?? null}, ${input.avatarUrl ?? null})
    on conflict (user_id) do update set
      email = excluded.email,
      full_name = coalesce(excluded.full_name, gem_ready.user_profiles.full_name),
      avatar_url = coalesce(excluded.avatar_url, gem_ready.user_profiles.avatar_url),
      updated_at = now()`;
}

export async function getUserMembershipsPg(sql: Sql, userId: string): Promise<MembershipSummary[]> {
  const rows = await sql<{
    company_id: string;
    company_name: string;
    user_id: string;
    role: CompanyRole;
    status: "active" | "suspended";
    job_title: string | null;
    custom_permissions: CustomPermissions;
  }[]>`
    select
      m.company_id::text as company_id,
      c.legal_name as company_name,
      m.user_id::text as user_id,
      m.role,
      m.status,
      m.job_title,
      m.custom_permissions
    from gem_ready.company_memberships m
    join gem_ready.companies c on c.id = m.company_id
    where m.user_id = ${userId}::uuid and m.status = 'active'
    order by (case m.role when 'owner' then 1 when 'admin' then 2 else 3 end), m.created_at`;

  return rows.map((r) => ({
    companyId: r.company_id,
    companyName: r.company_name,
    userId: r.user_id,
    role: r.role,
    status: r.status,
    jobTitle: r.job_title,
    customPermissions: sanitizeCustomPermissions(r.custom_permissions),
  }));
}

export async function getOrCreateCompanyWorkspacePg(
  sql: Sql,
  companyId: string,
  actorUserId: string
): Promise<string> {
  const [existing] = await sql<{ id: string }[]>`
    select id from gem_ready.workspaces where company_id = ${companyId}::uuid order by created_at limit 1`;
  if (existing) return existing.id;

  const wsId = randomUUID();
  const now = new Date().toISOString();
  const [comp] = await sql<{
    legal_name: string;
    pan: string;
    gstin: string;
    udyam_number: string | null;
    seller_type: "manufacturer" | "reseller";
  }[]>`select legal_name, pan, gstin, udyam_number, seller_type from gem_ready.companies where id = ${companyId}::uuid`;

  await sql.begin(async (tx) => {
    await tx`
      insert into gem_ready.workspaces (id, company_id, created_by, saved_at)
      values (${wsId}, ${companyId}::uuid, ${actorUserId}::uuid, ${now})
      on conflict (id) do nothing`;
    if (comp) {
      const profile: CompanyProfile = {
        id: `comp-${companyId.slice(0, 8)}`,
        legal_name: comp.legal_name,
        pan: comp.pan,
        gstin: comp.gstin,
        udyam_number: comp.udyam_number ?? "",
        seller_type: comp.seller_type,
        nic_codes: [],
        avg_turnover_lakhs: 0,
        years_in_operation: 0,
        preferred_lang: "en",
        signatory_name: "",
        signatory_designation: "Authorised Signatory",
        registered_address: "",
        phone: "",
      };
      await tx`
        insert into gem_ready.company_profiles (workspace_id, legal_name, pan, gstin, udyam_number, seller_type, data)
        values (${wsId}, ${comp.legal_name}, ${comp.pan}, ${comp.gstin}, ${comp.udyam_number}, ${comp.seller_type}, ${tx.json(JSON.parse(JSON.stringify(profile)))})
        on conflict (workspace_id) do nothing`;
    }
  });
  return wsId;
}

export async function createCompanyWithOwnerPg(
  sql: Sql,
  input: {
    userId: string;
    email: string;
    fullName?: string | null;
    legalName: string;
    pan: string;
    gstin: string;
    udyamNumber?: string | null;
    sellerType: "manufacturer" | "reseller";
    nicCodes?: string[];
    signatoryName: string;
    signatoryDesignation?: string;
    registeredAddress?: string;
    phone?: string;
    avgTurnoverLakhs?: number;
    ipHash?: string | null;
  }
): Promise<{ companyId: string; workspaceId: string }> {
  const companyId = randomUUID();
  const workspaceId = randomUUID();
  const now = new Date().toISOString();
  const profile: CompanyProfile = {
    id: `comp-${companyId.slice(0, 8)}`,
    legal_name: input.legalName.trim(),
    pan: input.pan.trim().toUpperCase(),
    gstin: input.gstin.trim().toUpperCase(),
    udyam_number: (input.udyamNumber ?? "").trim().toUpperCase(),
    seller_type: input.sellerType,
    nic_codes: input.nicCodes ?? [],
    avg_turnover_lakhs: Number(input.avgTurnoverLakhs) || 0,
    years_in_operation: 1,
    preferred_lang: "en",
    signatory_name: input.signatoryName.trim(),
    signatory_designation: (input.signatoryDesignation ?? "Managing Director").trim(),
    registered_address: (input.registeredAddress ?? "").trim(),
    phone: (input.phone ?? "").trim(),
    local_content_pct: 65,
  };

  await sql.begin(async (tx) => {
    await tx`
      insert into gem_ready.user_profiles (user_id, email, full_name)
      values (${input.userId}::uuid, ${input.email.toLowerCase()}, ${input.fullName ?? input.signatoryName})
      on conflict (user_id) do update set
        email = excluded.email,
        full_name = coalesce(excluded.full_name, gem_ready.user_profiles.full_name),
        updated_at = now()`;

    await tx`
      insert into gem_ready.companies (id, legal_name, pan, gstin, udyam_number, seller_type, created_by)
      values (${companyId}::uuid, ${profile.legal_name}, ${profile.pan}, ${profile.gstin}, ${profile.udyam_number || null}, ${profile.seller_type}, ${input.userId}::uuid)`;

    await tx`
      insert into gem_ready.company_memberships (company_id, user_id, role, job_title, status, invited_by)
      values (${companyId}::uuid, ${input.userId}::uuid, 'owner', ${profile.signatory_designation}, 'active', ${input.userId}::uuid)`;

    await tx`
      insert into gem_ready.workspaces (id, company_id, created_by, saved_at)
      values (${workspaceId}, ${companyId}::uuid, ${input.userId}::uuid, ${now})`;

    await tx`
      insert into gem_ready.company_profiles (workspace_id, legal_name, pan, gstin, udyam_number, seller_type, data)
      values (${workspaceId}, ${profile.legal_name}, ${profile.pan}, ${profile.gstin}, ${profile.udyam_number || null}, ${profile.seller_type}, ${tx.json(JSON.parse(JSON.stringify(profile)))})`;

    await tx`
      insert into gem_ready.security_audit_logs (company_id, actor_user_id, action, target_type, target_id, metadata, ip_hash)
      values (${companyId}::uuid, ${input.userId}::uuid, 'company.created', 'company', ${companyId}, ${tx.json({ legal_name: profile.legal_name, seller_type: profile.seller_type })}, ${input.ipHash ?? null})`;
  });

  return { companyId, workspaceId };
}

export async function listCompanyTeamPg(
  sql: Sql,
  companyId: string
): Promise<{ members: TeamMemberRow[]; invitations: PendingInviteRow[] }> {
  const members = await sql<{
    id: string;
    user_id: string;
    email: string;
    full_name: string | null;
    role: CompanyRole;
    job_title: string | null;
    status: "active" | "suspended";
    custom_permissions: CustomPermissions;
    created_at: string;
  }[]>`
    select
      m.id::text as id,
      m.user_id::text as user_id,
      coalesce(p.email, 'member@company') as email,
      p.full_name,
      m.role,
      m.job_title,
      m.status,
      m.custom_permissions,
      m.created_at::text as created_at
    from gem_ready.company_memberships m
    left join gem_ready.user_profiles p on p.user_id = m.user_id
    where m.company_id = ${companyId}::uuid
    order by (case m.role when 'owner' then 1 when 'admin' then 2 when 'compliance_officer' then 3 when 'finance_guard' then 4 else 5 end), m.created_at`;

  const invites = await sql<{
    id: string;
    invitee_email: string;
    role: CompanyRole;
    job_title: string | null;
    custom_permissions: CustomPermissions;
    expires_at: string;
    created_at: string;
  }[]>`
    select
      id::text as id,
      invitee_email,
      role,
      job_title,
      custom_permissions,
      expires_at::text as expires_at,
      created_at::text as created_at
    from gem_ready.company_invitations
    where company_id = ${companyId}::uuid
      and accepted_at is null
      and revoked_at is null
      and expires_at > now()
    order by created_at desc`;

  return {
    members: members.map((m) => ({
      membershipId: m.id,
      userId: m.user_id,
      email: m.email,
      fullName: m.full_name,
      role: m.role,
      jobTitle: m.job_title,
      status: m.status,
      customPermissions: sanitizeCustomPermissions(m.custom_permissions),
      createdAt: m.created_at,
    })),
    invitations: invites.map((i) => ({
      id: i.id,
      inviteeEmail: i.invitee_email,
      role: i.role,
      jobTitle: i.job_title,
      customPermissions: sanitizeCustomPermissions(i.custom_permissions),
      expiresAt: i.expires_at,
      createdAt: i.created_at,
    })),
  };
}

export async function createInvitationPg(
  sql: Sql,
  input: {
    companyId: string;
    actorUserId: string;
    inviteeEmail: string;
    role: Exclude<CompanyRole, "owner">;
    jobTitle?: string | null;
    customPermissions?: CustomPermissions;
    ipHash?: string | null;
  }
): Promise<{ invitationId: string; rawToken: string; expiresAt: string }> {
  const emailNorm = input.inviteeEmail.trim().toLowerCase();
  const { rawToken, tokenHash } = generateInviteToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const perms = sanitizeCustomPermissions(input.customPermissions);

  const invitationId = await sql.begin(async (tx) => {
    await tx`
      update gem_ready.company_invitations
      set revoked_at = now()
      where company_id = ${input.companyId}::uuid
        and lower(invitee_email) = ${emailNorm}
        and accepted_at is null
        and revoked_at is null`;

    const [inserted] = await tx<{ id: string }[]>`
      insert into gem_ready.company_invitations
      (company_id, invitee_email, role, job_title, custom_permissions, token_hash, invited_by, expires_at)
      values (${input.companyId}::uuid, ${emailNorm}, ${input.role}, ${input.jobTitle ?? null}, ${tx.json(JSON.parse(JSON.stringify(perms)))}, ${tokenHash}, ${input.actorUserId}::uuid, ${expiresAt}::timestamptz)
      returning id::text as id`;

    await tx`
      insert into gem_ready.security_audit_logs (company_id, actor_user_id, action, target_type, target_id, metadata, ip_hash)
      values (${input.companyId}::uuid, ${input.actorUserId}::uuid, 'team.invite_created', 'invitation', ${inserted.id}, ${tx.json({ invitee_email: emailNorm, role: input.role })}, ${input.ipHash ?? null})`;

    return inserted.id;
  });

  return { invitationId, rawToken, expiresAt };
}

export async function acceptInvitationPg(
  sql: Sql,
  input: {
    rawToken?: string;
    userId: string;
    userEmail: string;
    fullName?: string | null;
    autoMatchByEmail?: boolean;
    ipHash?: string | null;
  }
): Promise<{ companyId: string; role: CompanyRole } | null> {
  const emailNorm = input.userEmail.trim().toLowerCase();
  const tokenHash = input.rawToken ? hashInviteToken(input.rawToken.trim()) : null;

  return sql.begin(async (tx) => {
    const [inv] = tokenHash
      ? await tx<{
          id: string;
          company_id: string;
          invitee_email: string;
          role: CompanyRole;
          job_title: string | null;
          custom_permissions: CustomPermissions;
          invited_by: string | null;
        }[]>`
          select id::text as id, company_id::text as company_id, invitee_email, role, job_title, custom_permissions, invited_by::text as invited_by
          from gem_ready.company_invitations
          where token_hash = ${tokenHash}
            and accepted_at is null
            and revoked_at is null
            and expires_at > now()
          for update`
      : input.autoMatchByEmail
      ? await tx<{
          id: string;
          company_id: string;
          invitee_email: string;
          role: CompanyRole;
          job_title: string | null;
          custom_permissions: CustomPermissions;
          invited_by: string | null;
        }[]>`
          select id::text as id, company_id::text as company_id, invitee_email, role, job_title, custom_permissions, invited_by::text as invited_by
          from gem_ready.company_invitations
          where lower(invitee_email) = ${emailNorm}
            and accepted_at is null
            and revoked_at is null
            and expires_at > now()
          order by created_at desc
          limit 1
          for update`
      : [];

    if (!inv) return null;
    // Strict verified-email binding prevents another user from claiming someone else's token
    if (inv.invitee_email.toLowerCase() !== emailNorm) {
      throw Object.assign(new Error("Invitation email does not match signed-in account"), { code: "EMAIL_MISMATCH" });
    }

    await tx`
      insert into gem_ready.user_profiles (user_id, email, full_name)
      values (${input.userId}::uuid, ${emailNorm}, ${input.fullName ?? null})
      on conflict (user_id) do update set email = excluded.email, updated_at = now()`;

    await tx`
      insert into gem_ready.company_memberships (company_id, user_id, role, job_title, custom_permissions, status, invited_by)
      values (${inv.company_id}::uuid, ${input.userId}::uuid, ${inv.role}, ${inv.job_title}, ${tx.json(JSON.parse(JSON.stringify(sanitizeCustomPermissions(inv.custom_permissions))))}, 'active', ${inv.invited_by}::uuid)
      on conflict (company_id, user_id) do update set
        role = excluded.role,
        job_title = coalesce(excluded.job_title, gem_ready.company_memberships.job_title),
        custom_permissions = excluded.custom_permissions,
        status = 'active',
        updated_at = now()`;

    await tx`
      update gem_ready.company_invitations set accepted_at = now() where id = ${inv.id}::uuid`;

    await tx`
      insert into gem_ready.security_audit_logs (company_id, actor_user_id, action, target_type, target_id, metadata, ip_hash)
      values (${inv.company_id}::uuid, ${input.userId}::uuid, 'team.invite_accepted', 'invitation', ${inv.id}, ${tx.json({ role: inv.role })}, ${input.ipHash ?? null})`;

    return { companyId: inv.company_id, role: inv.role };
  });
}

export async function updateMemberPg(
  sql: Sql,
  input: {
    companyId: string;
    actorUserId: string;
    targetUserId: string;
    role: CompanyRole;
    status: "active" | "suspended";
    jobTitle?: string | null;
    customPermissions: CustomPermissions;
    ipHash?: string | null;
  }
): Promise<void> {
  const perms = sanitizeCustomPermissions(input.customPermissions);
  await sql.begin(async (tx) => {
    await tx`
      update gem_ready.company_memberships
      set role = ${input.role},
          status = ${input.status},
          job_title = ${input.jobTitle ?? null},
          custom_permissions = ${tx.json(JSON.parse(JSON.stringify(perms)))},
          updated_at = now()
      where company_id = ${input.companyId}::uuid and user_id = ${input.targetUserId}::uuid`;

    await tx`
      insert into gem_ready.security_audit_logs (company_id, actor_user_id, action, target_type, target_id, metadata, ip_hash)
      values (${input.companyId}::uuid, ${input.actorUserId}::uuid, 'team.member_updated', 'member', ${input.targetUserId}, ${tx.json({ role: input.role, status: input.status })}, ${input.ipHash ?? null})`;
  });
}

export async function removeMemberPg(
  sql: Sql,
  input: { companyId: string; actorUserId: string; targetUserId: string; ipHash?: string | null }
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      delete from gem_ready.company_memberships
      where company_id = ${input.companyId}::uuid and user_id = ${input.targetUserId}::uuid`;

    await tx`
      insert into gem_ready.security_audit_logs (company_id, actor_user_id, action, target_type, target_id, metadata, ip_hash)
      values (${input.companyId}::uuid, ${input.actorUserId}::uuid, 'team.member_removed', 'member', ${input.targetUserId}, ${tx.json({})}, ${input.ipHash ?? null})`;
  });
}

export async function revokeInvitationPg(
  sql: Sql,
  input: { companyId: string; actorUserId: string; invitationId: string; ipHash?: string | null }
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      update gem_ready.company_invitations
      set revoked_at = now()
      where id = ${input.invitationId}::uuid and company_id = ${input.companyId}::uuid and accepted_at is null`;

    await tx`
      insert into gem_ready.security_audit_logs (company_id, actor_user_id, action, target_type, target_id, metadata, ip_hash)
      values (${input.companyId}::uuid, ${input.actorUserId}::uuid, 'team.invite_revoked', 'invitation', ${input.invitationId}, ${tx.json({})}, ${input.ipHash ?? null})`;
  });
}

export async function recordSecurityLogPg(
  sql: Sql,
  input: {
    companyId: string | null;
    actorUserId: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
    ipHash?: string | null;
  }
): Promise<void> {
  await sql`
    insert into gem_ready.security_audit_logs (company_id, actor_user_id, action, target_type, target_id, metadata, ip_hash)
    values (${input.companyId}::uuid, ${input.actorUserId}::uuid, ${input.action}, ${input.targetType ?? null}, ${input.targetId ?? null}, ${sql.json(JSON.parse(JSON.stringify(input.metadata ?? {})))}, ${input.ipHash ?? null})`;
}

export async function listSecurityLogsPg(sql: Sql, companyId: string, limit = 40): Promise<SecurityLogRow[]> {
  const rows = await sql<{
    id: number;
    actor_user_id: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }[]>`
    select id, actor_user_id::text as actor_user_id, action, target_type, target_id, metadata, created_at::text as created_at
    from gem_ready.security_audit_logs
    where company_id = ${companyId}::uuid
    order by created_at desc, id desc
    limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    actorUserId: r.actor_user_id,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    metadata: r.metadata ?? {},
    createdAt: r.created_at,
  }));
}
