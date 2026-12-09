/*
 * Single-owner Postgres repository for companies, company workspaces, and audit logs.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import type { CompanyProfile } from "../types";

export interface CompanyMembership {
  companyId: string;
  companyName: string;
  userId: string;
  jobTitle: string | null;
}

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex").slice(0, 16);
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

export async function getUserMembershipsPg(sql: Sql, userId: string): Promise<CompanyMembership[]> {
  const rows = await sql<{
    company_id: string;
    company_name: string;
    user_id: string;
    job_title: string | null;
  }[]>`
    select
      m.company_id::text as company_id,
      c.legal_name as company_name,
      m.user_id::text as user_id,
      m.job_title
    from gem_ready.company_memberships m
    join gem_ready.companies c on c.id = m.company_id
    where m.user_id = ${userId}::uuid and m.status = 'active'
    order by m.created_at`;

  return rows.map((r) => ({
    companyId: r.company_id,
    companyName: r.company_name,
    userId: r.user_id,
    jobTitle: r.job_title,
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
