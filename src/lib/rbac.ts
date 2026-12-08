/*
 * GeM-Ready Company Role-Based Access Control (RBAC).
 * Pure, deterministic permission evaluation shared by Next.js API guards,
 * server components, and client UI gating.
 */

export type CompanyRole =
  | "owner"
  | "admin"
  | "compliance_officer"
  | "finance_guard"
  | "viewer";

export type Permission =
  | "audit:read"
  | "audit:run"
  | "audit:unlock"
  | "vault:read"
  | "vault:download"
  | "vault:write"
  | "vault:delete"
  | "company:edit_profile"
  | "packet:preview"
  | "packet:build"
  | "payment:read"
  | "payment:write"
  | "team:read"
  | "team:invite"
  | "team:manage"
  | "security:read_logs"
  | "company:delete";

export interface CustomPermissions {
  can_unlock_bids?: boolean;
  can_download_vault_files?: boolean;
  can_build_packets?: boolean;
  can_manage_payment_guard?: boolean;
}

export interface MembershipSummary {
  companyId: string;
  companyName: string;
  userId: string;
  role: CompanyRole;
  status: "active" | "suspended";
  jobTitle?: string | null;
  customPermissions?: CustomPermissions | null;
}

export const ROLE_LABELS: Record<CompanyRole, string> = {
  owner: "Owner",
  admin: "Admin",
  compliance_officer: "Compliance Officer",
  finance_guard: "Finance Guard",
  viewer: "Viewer (Read-Only)",
};

export const ROLE_DESCRIPTIONS: Record<CompanyRole, string> = {
  owner: "Full company ownership, billing/unlocks, team roles, Vault, Packet, and Payment Guard.",
  admin: "Manages daily bids, Vault files, packets, and subroles below Owner.",
  compliance_officer: "Runs bid audits, uploads/extracts Vault certificates, and builds technical packets.",
  finance_guard: "Tracks CRAC invoices, MSMED s.16 interest, buyer notices, and read-only audit/Vault.",
  viewer: "Read-only auditor access to bid verdicts, summaries, and Payment Guard status.",
};

/** Strictly ordered hierarchy rank (higher = more privileged). */
export const ROLE_RANK: Record<CompanyRole, number> = {
  owner: 100,
  admin: 80,
  compliance_officer: 50,
  finance_guard: 40,
  viewer: 10,
};

export const ASSIGNABLE_SUBROLES: CompanyRole[] = [
  "admin",
  "compliance_officer",
  "finance_guard",
  "viewer",
];

const ROLE_BASE_PERMISSIONS: Record<CompanyRole, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([
    "audit:read",
    "audit:run",
    "audit:unlock",
    "vault:read",
    "vault:download",
    "vault:write",
    "vault:delete",
    "company:edit_profile",
    "packet:preview",
    "packet:build",
    "payment:read",
    "payment:write",
    "team:read",
    "team:invite",
    "team:manage",
    "security:read_logs",
    "company:delete",
  ]),
  admin: new Set<Permission>([
    "audit:read",
    "audit:run",
    "vault:read",
    "vault:download",
    "vault:write",
    "vault:delete",
    "company:edit_profile",
    "packet:preview",
    "packet:build",
    "payment:read",
    "payment:write",
    "team:read",
    "team:invite",
    "team:manage",
    "security:read_logs",
  ]),
  compliance_officer: new Set<Permission>([
    "audit:read",
    "audit:run",
    "vault:read",
    "vault:download",
    "vault:write",
    "vault:delete",
    "packet:preview",
    "packet:build",
    "team:read",
  ]),
  finance_guard: new Set<Permission>([
    "audit:read",
    "vault:read",
    "vault:download",
    "packet:preview",
    "payment:read",
    "payment:write",
    "team:read",
  ]),
  viewer: new Set<Permission>([
    "audit:read",
    "vault:read",
    "packet:preview",
    "payment:read",
    "team:read",
  ]),
};

export function isValidCompanyRole(role: unknown): role is CompanyRole {
  return (
    typeof role === "string" &&
    (role === "owner" ||
      role === "admin" ||
      role === "compliance_officer" ||
      role === "finance_guard" ||
      role === "viewer")
  );
}

export function sanitizeCustomPermissions(input: unknown): CustomPermissions {
  if (!input || typeof input !== "object") return {};
  const obj = input as Record<string, unknown>;
  const out: CustomPermissions = {};
  if (typeof obj.can_unlock_bids === "boolean") out.can_unlock_bids = obj.can_unlock_bids;
  if (typeof obj.can_download_vault_files === "boolean") out.can_download_vault_files = obj.can_download_vault_files;
  if (typeof obj.can_build_packets === "boolean") out.can_build_packets = obj.can_build_packets;
  if (typeof obj.can_manage_payment_guard === "boolean") out.can_manage_payment_guard = obj.can_manage_payment_guard;
  return out;
}

/**
 * Computes effective permissions for a member from base subrole + owner-configured overrides.
 * Owners always retain all permissions; overrides can never grant `company:delete` or `team:manage`.
 */
export function getEffectivePermissions(
  role: CompanyRole,
  custom?: CustomPermissions | null
): Set<Permission> {
  const perms = new Set<Permission>(ROLE_BASE_PERMISSIONS[role]);
  if (role === "owner" || !custom) return perms;

  if (custom.can_unlock_bids === true) perms.add("audit:unlock");
  if (custom.can_unlock_bids === false && role !== "admin") perms.delete("audit:unlock");

  if (custom.can_download_vault_files === true) perms.add("vault:download");
  if (custom.can_download_vault_files === false) perms.delete("vault:download");

  if (custom.can_build_packets === true && role !== "viewer") perms.add("packet:build");
  if (custom.can_build_packets === false) perms.delete("packet:build");

  if (custom.can_manage_payment_guard === true && role !== "viewer") perms.add("payment:write");
  if (custom.can_manage_payment_guard === false) perms.delete("payment:write");

  return perms;
}

export function hasPermission(
  membership: Pick<MembershipSummary, "role" | "status" | "customPermissions"> | null | undefined,
  permission: Permission
): boolean {
  if (!membership || membership.status !== "active") return false;
  return getEffectivePermissions(membership.role, membership.customPermissions).has(permission);
}

/**
 * Checks whether an actor role may assign, modify, suspend, or remove a target role.
 * - Owners can invite/manage any subrole (`admin`, `compliance_officer`, `finance_guard`, `viewer`),
 *   and may promote an `admin` to `owner` or manage other members (last-owner trigger guards DB).
 * - Admins can ONLY invite/manage roles strictly below `admin` (`compliance_officer`, `finance_guard`, `viewer`).
 * - All lower subroles cannot manage any member.
 */
export function canAssignRole(actorRole: CompanyRole, targetRole: CompanyRole): boolean {
  if (actorRole === "owner") return true;
  if (actorRole === "admin") {
    return ROLE_RANK[targetRole] < ROLE_RANK.admin;
  }
  return false;
}

export function canModifyMember(
  actorRole: CompanyRole,
  actorUserId: string,
  targetRole: CompanyRole,
  targetUserId: string,
  nextRole?: CompanyRole
): boolean {
  if (actorUserId === targetUserId) {
    // Self-demotion or self-escalation through team API is blocked; last-owner also protected in SQL.
    return false;
  }
  if (actorRole === "owner") {
    return nextRole ? canAssignRole(actorRole, nextRole) : true;
  }
  if (actorRole === "admin") {
    if (ROLE_RANK[targetRole] >= ROLE_RANK.admin) return false;
    return nextRole ? canAssignRole(actorRole, nextRole) : true;
  }
  return false;
}
