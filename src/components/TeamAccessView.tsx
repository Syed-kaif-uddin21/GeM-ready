"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Users,
  UserPlus,
  Shield,
  Copy,
  Check,
  Trash2,
  Loader2,
  AlertCircle,
  History,
  Ban,
} from "lucide-react";
import {
  ASSIGNABLE_SUBROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  canAssignRole,
  canModifyMember,
  hasPermission,
  type CompanyRole,
  type CustomPermissions,
  type MembershipSummary,
} from "@/lib/rbac";
import { COMPANY_HEADER } from "@/lib/sync";

interface TeamMember {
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

interface PendingInvite {
  id: string;
  inviteeEmail: string;
  role: CompanyRole;
  jobTitle: string | null;
  customPermissions: CustomPermissions;
  expiresAt: string;
}

interface SecurityLog {
  id: number;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  createdAt: string;
}

export default function TeamAccessView({
  membership,
}: {
  membership: MembershipSummary;
}) {
  const canInvite = hasPermission(membership, "team:invite");
  const canManage = hasPermission(membership, "team:manage");
  const canReadLogs = hasPermission(membership, "security:read_logs");

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invitations, setInvitations] = useState<PendingInvite[]>([]);
  const [logs, setLogs] = useState<SecurityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Exclude<CompanyRole, "owner">>("compliance_officer");
  const [inviteJobTitle, setInviteJobTitle] = useState("");
  const [customPerms, setCustomPerms] = useState<CustomPermissions>({});
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const authHeaders = useCallback(
    () => ({
      [COMPANY_HEADER]: membership.companyId,
      "content-type": "application/json",
    }),
    [membership.companyId]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const teamRes = await fetch("/api/team", {
        headers: { [COMPANY_HEADER]: membership.companyId },
        cache: "no-store",
      });
      if (teamRes.ok) {
        const data = await teamRes.json();
        setMembers(data.members ?? []);
        setInvitations(data.invitations ?? []);
      }
      if (canReadLogs) {
        const logsRes = await fetch("/api/security-logs", {
          headers: { [COMPANY_HEADER]: membership.companyId },
          cache: "no-store",
        });
        if (logsRes.ok) {
          const logData = await logsRes.json();
          setLogs(logData.logs ?? []);
        }
      }
    } catch {
      setErrorMsg("Failed to load team roster.");
    } finally {
      setLoading(false);
    }
  }, [membership.companyId, canReadLogs]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setGeneratedLink(null);
    setCreatingInvite(true);
    try {
      const res = await fetch("/api/team/invite", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          email: inviteEmail,
          role: inviteRole,
          jobTitle: inviteJobTitle,
          customPermissions: customPerms,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail ?? "Could not create invitation.");
        return;
      }
      setGeneratedLink(data.inviteUrl);
      setInviteEmail("");
      setInviteJobTitle("");
      setCustomPerms({});
      await loadData();
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleUpdateMember = async (
    target: TeamMember,
    updates: { role?: CompanyRole; status?: "active" | "suspended" }
  ) => {
    setErrorMsg(null);
    const res = await fetch(`/api/team/members/${target.userId}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify({
        role: updates.role ?? target.role,
        status: updates.status ?? target.status,
        customPermissions: target.customPermissions,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.detail ?? "Could not update member.");
      return;
    }
    await loadData();
  };

  const handleRemoveMember = async (target: TeamMember) => {
    if (!window.confirm(`Remove ${target.email} from ${membership.companyName}?`)) return;
    setErrorMsg(null);
    const res = await fetch(`/api/team/members/${target.userId}`, {
      method: "DELETE",
      headers: { [COMPANY_HEADER]: membership.companyId },
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.detail ?? "Could not remove member.");
      return;
    }
    await loadData();
  };

  const handleRevokeInvite = async (invitationId: string) => {
    setErrorMsg(null);
    const res = await fetch(`/api/team/invite?id=${encodeURIComponent(invitationId)}`, {
      method: "DELETE",
      headers: { [COMPANY_HEADER]: membership.companyId },
    });
    if (res.ok) await loadData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1B4332]">
            Company Access &amp; Subroles
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111312]">
            Team &amp; Permissions
          </h1>
          <p className="mt-1 text-xs text-[#5A574F]">
            Company: <strong className="text-[#111312]">{membership.companyName}</strong> · Your role:{" "}
            <strong className="text-[#1B4332]">{ROLE_LABELS[membership.role]}</strong>
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#F2CACA] bg-[#FDF2F2] px-4 py-3 text-xs text-[#B93829]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Subrole Reference Strip */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {ASSIGNABLE_SUBROLES.map((r) => (
          <div key={r} className="editorial-card rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111312]">{ROLE_LABELS[r]}</span>
              <Shield className="h-3.5 w-3.5 text-[#1B4332]" />
            </div>
            <p className="text-[11px] leading-relaxed text-[#5A574F]">{ROLE_DESCRIPTIONS[r]}</p>
          </div>
        ))}
      </section>

      {/* Invite Subuser Panel (Owner & Admin only) */}
      {canInvite && (
        <section className="editorial-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#1B4332]" />
            <h2 className="text-sm font-semibold text-[#111312]">Assign New Subuser</h2>
          </div>

          <form onSubmit={handleInvite} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Member Email *
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="ca.finance@company.in"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Subrole *
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as Exclude<CompanyRole, "owner">)}
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs font-medium"
                >
                  {ASSIGNABLE_SUBROLES.filter((r) => canAssignRole(membership.role, r)).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Title / Department
                </label>
                <input
                  value={inviteJobTitle}
                  onChange={(e) => setInviteJobTitle(e.target.value)}
                  placeholder="Tender Desk / External CA"
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-[#2C2E2B]">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(customPerms.can_unlock_bids)}
                  onChange={(e) =>
                    setCustomPerms((p) => ({ ...p, can_unlock_bids: e.target.checked }))
                  }
                />
                Allow unlocking paid bids (₹299 / Pro)
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={customPerms.can_download_vault_files ?? true}
                  onChange={(e) =>
                    setCustomPerms((p) => ({ ...p, can_download_vault_files: e.target.checked }))
                  }
                />
                Allow downloading Vault scans
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-[#5A574F]">
                Single-use hashed token valid for 7 days. Strictly bound to the invited email address.
              </p>
              <button
                type="submit"
                disabled={creatingInvite}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#1B4332] px-5 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
              >
                {creatingInvite ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
                Create Invite Link
              </button>
            </div>
          </form>

          {generatedLink && (
            <div className="rounded-xl border border-[#B7DFC7] bg-[#EBF5EF] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono-code text-[11px] text-[#1B4332] break-all flex-1">
                {generatedLink}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(generatedLink);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#1B4332] px-3 py-1.5 text-[11px] font-semibold text-[#FAF7F0]"
              >
                {copiedLink ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedLink ? "Copied" : "Copy Link"}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Active Members Roster */}
      <section className="editorial-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#1B4332]" />
            <h2 className="text-sm font-semibold text-[#111312]">
              Company Members ({members.length})
            </h2>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-xs text-[#5A574F] py-3">
            <Loader2 className="h-4 w-4 animate-spin text-[#1B4332]" />
            Loading team roster…
          </div>
        ) : (
          <div className="divide-y divide-[#EFE8DC]">
            {members.map((m) => {
              const editable =
                canManage &&
                canModifyMember(membership.role, membership.userId, m.role, m.userId);
              return (
                <div
                  key={m.membershipId}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#111312]">
                        {m.fullName || m.email}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${
                          m.status === "suspended"
                            ? "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]"
                            : m.role === "owner"
                            ? "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]"
                            : "border-[#D7CEBC] bg-[#FAF7F0] text-[#5A574F]"
                        }`}
                      >
                        {m.status === "suspended" ? "Suspended" : ROLE_LABELS[m.role]}
                      </span>
                      {m.userId === membership.userId && (
                        <span className="text-[10px] font-semibold text-[#1B4332]">(You)</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#5A574F]">
                      {m.email}
                      {m.jobTitle ? ` · ${m.jobTitle}` : ""}
                    </div>
                  </div>

                  {editable && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={m.role}
                        onChange={(e) =>
                          void handleUpdateMember(m, { role: e.target.value as CompanyRole })
                        }
                        className="rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-medium"
                      >
                        {ASSIGNABLE_SUBROLES.filter((r) => canAssignRole(membership.role, r)).map(
                          (r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          )
                        )}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateMember(m, {
                            status: m.status === "active" ? "suspended" : "active",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#5A574F] hover:text-[#111312]"
                      >
                        <Ban className="h-3 w-3" />
                        {m.status === "active" ? "Suspend" : "Restore"}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(m)}
                        aria-label={`Remove ${m.email}`}
                        className="inline-flex items-center justify-center rounded-full border border-[#F2CACA] bg-[#FDF2F2] p-1.5 text-[#B93829]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {invitations.length > 0 && (
          <div className="border-t border-[#E2DACB] pt-4 space-y-2">
            <div className="text-xs font-semibold text-[#111312]">
              Pending Invitations ({invitations.length})
            </div>
            <div className="space-y-2">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#111312]">{inv.inviteeEmail}</span>{" "}
                    <span className="text-[#5A574F]">· {ROLE_LABELS[inv.role]}</span>
                  </div>
                  {canInvite && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeInvite(inv.id)}
                      className="text-[11px] font-semibold text-[#B93829] hover:underline"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Immutable Security Audit Trail (Owner / Admin) */}
      {canReadLogs && logs.length > 0 && (
        <section className="editorial-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#1B4332]" />
            <h2 className="text-sm font-semibold text-[#111312]">Recent Security Audit Events</h2>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-[#EFE8DC] text-[11px] tabular-nums-ui">
            {logs.map((log) => (
              <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                <span className="font-mono-code font-medium text-[#111312]">{log.action}</span>
                <span className="text-[#5A574F]">
                  {new Date(log.createdAt).toLocaleString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
