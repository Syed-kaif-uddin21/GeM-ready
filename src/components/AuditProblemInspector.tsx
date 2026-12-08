"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { AuditCheckResult, AuditFixAction, Language } from "@/lib/types";
import { cleanClauseRef } from "@/lib/auditFormat";

export const FIX_BUTTON_LABELS: Record<AuditFixAction, string> = {
  renew_iso: "Upload updated certificate",
  verify_work_order: "Confirm in Vault",
  open_packet_builder: "Draft Annexures",
  switch_to_oem: "Edit seller profile in Vault",
  update_identity: "Upload PAN & GST in Vault",
  update_udyam: "Upload Udyam in Vault",
  update_turnover: "Edit turnover in Vault",
  upload_udin: "Upload CA certificate with UDIN",
  upload_work_order: "Upload work order in Vault",
};

interface AuditProblemInspectorProps {
  check: AuditCheckResult;
  lang: Language;
  isUnlocked: boolean;
  onQuickFix: (action: AuditFixAction) => void;
}

/**
 * Clean inline interior rendered inside an expanded accordion check card:
 * 1-line guidance, 2-row human comparison (with mismatch contrast chips),
 * verbatim PDF excerpt, collapsed-by-default rule logic drawer, and single primary CTA.
 */
export default function AuditProblemInspector({
  check,
  lang,
  isUnlocked,
  onQuickFix,
}: AuditProblemInspectorProps) {
  const [logicOpen, setLogicOpen] = useState(false);

  useEffect(() => {
    setLogicOpen(false);
  }, [check.rule_id]);

  const explanation =
    lang === "kn"
      ? check.explanation_kn
      : lang === "hi"
      ? check.explanation_hi
      : check.explanation_en;

  const cleanedClause = cleanClauseRef(check.clause_ref, check.is_atc_override);

  const statusMeta =
    check.status === "FAIL_FATAL"
      ? {
          vaultValue: "text-[#B93829]",
          quoteBorder: "border-l-[#B93829]",
        }
      : check.status === "VERIFY"
      ? {
          vaultValue: "text-[#B45309]",
          quoteBorder: "border-l-[#D97706]",
        }
      : {
          vaultValue: "text-[#1B4332]",
          quoteBorder: "border-l-[#1B4332]",
        };

  const bidRequires = check.requirement_summary ?? explanation;
  const vaultSummary = check.vault_summary ?? check.evaluated_values.replace(/\s*\|\s*/g, " · ");

  const resolveLabel = check.fix_action
    ? check.rule_id === "RULE_PACKET_SEQUENCE"
      ? "Assemble Bid Packet"
      : FIX_BUTTON_LABELS[check.fix_action]
    : null;

  return (
    <div className="px-4 pb-4 pt-1 space-y-3 border-t border-[#EFE8DC]/80 bg-[#FDFBF7]">
      {/* 1-Line Plain Guidance in Active Language */}
      <p className="text-xs leading-relaxed text-[#2C2E2B] tabular-nums-ui pt-2">
        {explanation}
      </p>

      {/* Clean 2-Row Human Comparison with Explicit Mismatch Highlighting */}
      <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] divide-y divide-[#EFE8DC] text-xs tabular-nums-ui">
        <div className="grid grid-cols-[88px_1fr] gap-2 px-3 py-2 items-baseline">
          <span className="text-[11px] font-semibold text-[#5A574F]">Bid requires:</span>
          <span className="text-[#111312] font-medium leading-snug">{bidRequires}</span>
        </div>
        <div className="grid grid-cols-[88px_1fr] gap-2 px-3 py-2 items-center">
          <span className="text-[11px] font-semibold text-[#5A574F]">Your Vault:</span>
          {check.mismatch_pair ? (
            <div className="flex flex-wrap items-center gap-1.5 leading-snug">
              <span className="inline-flex items-center gap-1 rounded-md border border-[#D7CEBC] bg-[#FDFBF7] px-2 py-0.5 text-[11px] font-medium text-[#2C2E2B]">
                <span className="text-[#5A574F]">{check.mismatch_pair.leftLabel}</span>
                <code className="font-mono font-semibold text-[#111312]">
                  {check.mismatch_pair.leftValue}
                </code>
              </span>
              <span className="font-bold text-[#B93829]" aria-hidden="true">
                {check.mismatch_pair.operator}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#F2CACA] bg-[#FDF2F2] px-2 py-0.5 text-[11px] font-medium text-[#9B2C2C]">
                <span>{check.mismatch_pair.rightLabel}</span>
                <code className="font-mono font-bold text-[#B93829]">
                  {check.mismatch_pair.rightValue}
                </code>
              </span>
            </div>
          ) : (
            <span className={`font-semibold leading-snug ${statusMeta.vaultValue}`}>
              {vaultSummary}
            </span>
          )}
        </div>
      </div>

      {/* Verbatim PDF Excerpt ending with single source tag */}
      {check.quote && (
        <blockquote
          className={`rounded-r-xl border border-[#EFE8DC] border-l-[3px] ${statusMeta.quoteBorder} bg-[#F7F3EA] px-3 py-2 text-[11px] leading-relaxed text-[#1F2421]`}
        >
          <span>&ldquo;{check.quote}&rdquo;</span>
          <footer className="mt-0.5 text-[10px] font-semibold text-[#5A574F] tabular-nums-ui">
            — {cleanedClause ? `${cleanedClause}, ` : ""}p.{check.source_page}
          </footer>
        </blockquote>
      )}

      {/* Balanced Card Footer: View rule logic (left) + Single Primary Action (right) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          disabled={!isUnlocked}
          aria-expanded={logicOpen}
          onClick={() => setLogicOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5A574F] hover:text-[#111312] transition"
        >
          <span>View rule logic</span>
          {logicOpen ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {check.status !== "PASS" && check.fix_action && resolveLabel && (
          <button
            type="button"
            disabled={!isUnlocked}
            onClick={() => onQuickFix(check.fix_action!)}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition shrink-0 shadow-2xs ${
              check.status === "FAIL_FATAL"
                ? "bg-[#B93829] text-white hover:bg-[#9B2C2C]"
                : "bg-[#1B4332] text-[#FAF7F0] hover:bg-[#2D6A4F]"
            }`}
          >
            {resolveLabel}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Collapsible Deterministic Verification Drawer (collapsed by default) */}
      {logicOpen && (
        <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2 text-[11px] tabular-nums-ui space-y-1 text-[#2C2E2B]">
          <div>
            <span className="font-semibold text-[#5A574F]">Deterministic rule: </span>
            <code className="font-mono text-[10.5px] text-[#111312]">
              {check.deterministic_formula}
            </code>
          </div>
          <div>
            <span className="font-semibold text-[#5A574F]">Evaluated fields: </span>
            <span className="text-[#1B4332]">{check.evaluated_values}</span>
          </div>
        </div>
      )}
    </div>
  );
}
