"use client";

import React from "react";
import { ArrowRight, FileText, ShieldAlert } from "lucide-react";
import { AuditCheckResult, Language } from "@/lib/types";

export const FIX_BUTTON_LABELS: Record<NonNullable<AuditCheckResult["fix_action"]>, string> = {
  renew_iso: "Update ISO in Vault",
  verify_work_order: "Confirm CRAC in Vault",
  open_packet_builder: "Generate in Packet Builder",
  switch_to_oem: "Review Seller Type",
};

interface AuditProblemInspectorProps {
  check: AuditCheckResult | null;
  lang: Language;
  isUnlocked: boolean;
  onQuickFix: (action: NonNullable<AuditCheckResult["fix_action"]>) => void;
  onJumpToPage?: (page: number) => void;
}

export default function AuditProblemInspector({
  check,
  lang,
  isUnlocked,
  onQuickFix,
  onJumpToPage,
}: AuditProblemInspectorProps) {
  if (!check) {
    return (
      <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] px-4 py-5 text-xs text-[#5A574F]">
        Select any compliance item from the table to inspect the clause, Vault comparison, and exact PDF page.
      </div>
    );
  }

  const explanation =
    lang === "kn"
      ? check.explanation_kn
      : lang === "hi"
      ? check.explanation_hi
      : check.explanation_en;

  const statusMeta =
    check.status === "FAIL_FATAL"
      ? {
          label: "BLOCKER",
          text: "text-[#B93829]",
          vaultBox: "border-[#F2CACA] bg-[#FDF2F2]",
          vaultValue: "text-[#B93829]",
          quoteBorder: "border-l-[#B93829]",
        }
      : check.status === "VERIFY"
      ? {
          label: "PENDING",
          text: "text-[#B45309]",
          vaultBox: "border-[#F0D19B] bg-[#FEF6E7]",
          vaultValue: "text-[#B45309]",
          quoteBorder: "border-l-[#D97706]",
        }
      : {
          label: "PASSED",
          text: "text-[#1B4332]",
          vaultBox: "border-[#B7DFC7] bg-[#EBF5EF]",
          vaultValue: "text-[#1B4332]",
          quoteBorder: "border-l-[#1B4332]",
        };

  return (
    <section
      aria-label="Selected finding details"
      className={`rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] px-4 py-3.5 shadow-2xs shrink-0 transition ${
        !isUnlocked ? "blur-[6px] select-none pointer-events-none opacity-65" : ""
      }`}
    >
      {/* Top Breadcrumb & Primary Action CTA */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider tabular-nums-ui">
            <span className={statusMeta.text}>{statusMeta.label}</span>
            <span className="text-[#8C877C]">·</span>
            <span className="text-[#5A574F]">{check.clause_ref}</span>
            <span className="text-[#8C877C]">·</span>
            <span className="text-[#5A574F]">p.{check.source_page}</span>
            {check.is_atc_override && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#F2CACA] bg-[#FDF2F2] px-2 py-0.5 text-[9px] font-bold text-[#B93829]">
                <ShieldAlert className="h-2.5 w-2.5" />
                ATC OVERRIDE
              </span>
            )}
          </div>
          <h2 className="mt-1 font-display text-lg font-semibold leading-snug text-[#111312]">
            {check.title}
          </h2>
        </div>

        {check.fix_action ? (
          <button
            type="button"
            disabled={!isUnlocked}
            onClick={() => onQuickFix(check.fix_action!)}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#1B4332] px-3.5 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shrink-0"
          >
            {FIX_BUTTON_LABELS[check.fix_action]}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          onJumpToPage && (
            <button
              type="button"
              disabled={!isUnlocked}
              onClick={() => onJumpToPage(check.source_page)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1.5 text-xs font-semibold text-[#1B4332] hover:border-[#1B4332] transition shrink-0"
            >
              <FileText className="h-3.5 w-3.5" />
              Page {check.source_page}
            </button>
          )
        )}
      </div>

      {/* Plain-Language Guidance */}
      <p className="mt-1.5 text-xs leading-relaxed text-[#2C2E2B] tabular-nums-ui">
        {explanation}
      </p>

      {/* Side-by-Side Comparison: Bid Requirement vs. Your Vault */}
      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 tabular-nums-ui">
        <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5A574F]">
            Bid Requirement
          </div>
          <div className="mt-0.5 text-xs font-medium text-[#111312] leading-snug">
            {check.deterministic_formula}
          </div>
        </div>
        <div className={`rounded-xl border px-3 py-2 ${statusMeta.vaultBox}`}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5A574F]">
            Your Vault
          </div>
          <div className={`mt-0.5 text-xs font-semibold leading-snug ${statusMeta.vaultValue}`}>
            {check.evaluated_values}
          </div>
        </div>
      </div>

      {/* Verbatim Clause Extract */}
      {check.quote && (
        <div
          className={`mt-2.5 rounded-r-xl border border-[#E2DACB] border-l-[3px] ${statusMeta.quoteBorder} bg-[#F5F0E6] px-3 py-1.5 max-h-[68px] overflow-y-auto custom-scrollbar`}
        >
          <p className="text-[11px] leading-relaxed text-[#1F2421]">
            &ldquo;{check.quote}&rdquo;
          </p>
        </div>
      )}
    </section>
  );
}
