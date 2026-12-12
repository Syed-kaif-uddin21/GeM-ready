import type { DocType, VaultDocument } from "./types";
import { REFERENCE_TODAY } from "./mockData.ts";
import { diffDaysISO, formatDisplayDate } from "./rulesEngine.ts";

export type VaultCardStatus =
  | "blocker"
  | "pending"
  | "expiring"
  | "valid"
  | "neutral";

export interface VaultDocEvaluation {
  status: VaultCardStatus;
  needsAttention: boolean;
  label: string;
  pillCls: string;
  dotCls: string;
  accentLeftCls: string;
  riskMessage: string | null;
  daysLeft: number | null;
}

export interface VaultRuleLink {
  ruleId: string;
  label: string;
}

const DOC_RULE_MAP: Record<DocType, VaultRuleLink[]> = {
  udyam: [
    { ruleId: "RULE_UDYAM_NIC", label: "Udyam NIC Eligibility" },
    { ruleId: "RULE_ATC_OEM_EMD", label: "OEM-Only EMD Exemption" },
  ],
  pan: [{ ruleId: "RULE_IDENTITY_PAN_GST", label: "PAN & GSTIN Match" }],
  gst: [{ ruleId: "RULE_IDENTITY_PAN_GST", label: "PAN & GSTIN Match" }],
  ca_turnover: [
    { ruleId: "RULE_TURNOVER_MATH", label: "3-FY Average Turnover" },
    { ruleId: "RULE_CA_UDIN", label: "CA UDIN Verification" },
  ],
  iso: [
    {
      ruleId: "RULE_ISO_EXPIRY_WINDOW",
      label: "ISO 9001:2015 Offer-Window Validity",
    },
  ],
  bis: [{ ruleId: "RULE_ISO_EXPIRY_WINDOW", label: "Technical Quality Proof" }],
  work_order: [
    { ruleId: "RULE_PAST_WORK_ORDER", label: "Similar Work Order & CRAC Proof" },
  ],
};

export function getVaultDocUsedFor(docType: DocType): VaultRuleLink[] {
  return DOC_RULE_MAP[docType] ?? [];
}

/**
 * Computes a single canonical status per Vault document, checking expiry against
 * both today's date and the active bid's certificate cutoff deadline.
 */
export function evaluateVaultDoc(
  doc: VaultDocument,
  certCutoffDate?: string | null,
  bidNumber?: string
): VaultDocEvaluation {
  const daysLeft = doc.expiry_date
    ? diffDaysISO(REFERENCE_TODAY, doc.expiry_date)
    : null;
  const cutoffMargin =
    certCutoffDate && doc.expiry_date
      ? diffDaysISO(certCutoffDate, doc.expiry_date)
      : null;

  if (daysLeft !== null && daysLeft <= 0) {
    return {
      status: "blocker",
      needsAttention: true,
      label: `Expired (${Math.abs(daysLeft)}d ago)`,
      pillCls: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
      dotCls: "bg-[#B93829]",
      accentLeftCls: "border-l-[3px] border-l-[#B93829]",
      riskMessage: `Expired on ${formatDisplayDate(doc.expiry_date!)}. Upload renewed certificate before bidding.`,
      daysLeft,
    };
  }

  if (cutoffMargin !== null && cutoffMargin < 0 && certCutoffDate) {
    const gapDays = Math.abs(cutoffMargin);
    return {
      status: "blocker",
      needsAttention: true,
      label: "Lapses before bid cutoff",
      pillCls: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
      dotCls: "bg-[#B93829]",
      accentLeftCls: "border-l-[3px] border-l-[#B93829]",
      riskMessage: `Expires ${formatDisplayDate(doc.expiry_date!)} — ${gapDays} days before ${
        bidNumber ? `${bidNumber} ` : ""
      }cert cutoff (${formatDisplayDate(certCutoffDate)}).`,
      daysLeft,
    };
  }

  if (!doc.verified_by_user) {
    return {
      status: "pending",
      needsAttention: true,
      label: "Pending verification",
      pillCls: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
      dotCls: "bg-[#D97706]",
      accentLeftCls: "border-l-[3px] border-l-[#D97706]",
      riskMessage:
        doc.doc_type === "work_order"
          ? "Confirm you hold the CRAC (or performance certificate) for this order before using it as past-performance proof."
          : "Check the details read from this file and confirm them.",
      daysLeft,
    };
  }

  if (daysLeft !== null && daysLeft <= 90) {
    return {
      status: "expiring",
      needsAttention: true,
      label: `Expiring in ${daysLeft}d`,
      pillCls: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
      dotCls: "bg-[#D97706]",
      accentLeftCls: "border-l-[3px] border-l-[#D97706]",
      riskMessage: `Expires within 90 days (${formatDisplayDate(doc.expiry_date!)}). Plan renewal early.`,
      daysLeft,
    };
  }

  if (daysLeft !== null) {
    return {
      status: "valid",
      needsAttention: false,
      label: `Valid · ${daysLeft}d left`,
      pillCls: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
      dotCls: "bg-[#1B4332]",
      accentLeftCls: "",
      riskMessage: null,
      daysLeft,
    };
  }

  return {
    status: "neutral",
    needsAttention: false,
    label: "No expiry · Active",
    pillCls: "border-[#D7CEBC] bg-[#EFE8DC] text-[#334155]",
    dotCls: "bg-[#5A574F]",
    accentLeftCls: "",
    riskMessage: null,
    daysLeft: null,
  };
}

export interface VaultHealthSummary {
  total: number;
  validCount: number;
  expiringOrCutoffCount: number;
  pendingCount: number;
  attentionCount: number;
  worstStatus: "blocker" | "warning" | "healthy";
  pageStatusText: string;
}

export function summarizeVaultHealth(
  docs: VaultDocument[],
  certCutoffDate?: string | null,
  bidNumber?: string
): VaultHealthSummary {
  const evals = docs.map((d) => evaluateVaultDoc(d, certCutoffDate, bidNumber));
  const blockerCount = evals.filter((e) => e.status === "blocker").length;
  const expiringCount = evals.filter((e) => e.status === "expiring").length;
  const pendingCount = evals.filter((e) => e.status === "pending").length;
  const validCount = evals.filter(
    (e) => e.status === "valid" || e.status === "neutral"
  ).length;
  const expiringOrCutoffCount = blockerCount + expiringCount;
  const attentionCount = evals.filter((e) => e.needsAttention).length;

  let worstStatus: VaultHealthSummary["worstStatus"] = "healthy";
  let pageStatusText = certCutoffDate
    ? "All documents verified and clear for bid submission"
    : "All documents verified and clear";

  const attentionLabel =
    attentionCount === 1
      ? "1 document needs attention"
      : `${attentionCount} documents need attention`;

  if (blockerCount > 0) {
    worstStatus = "blocker";
    pageStatusText = certCutoffDate
      ? `${attentionLabel} · ${blockerCount} bid cutoff risk`
      : `${attentionLabel} · ${blockerCount} expired`;
  } else if (expiringCount > 0 || pendingCount > 0) {
    worstStatus = "warning";
    pageStatusText = attentionLabel;
  }

  return {
    total: docs.length,
    validCount,
    expiringOrCutoffCount,
    pendingCount,
    attentionCount,
    worstStatus,
    pageStatusText,
  };
}
