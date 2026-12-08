"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, ChevronUp, ShieldAlert } from "lucide-react";
import { AuditCheckResult, AuditFixAction, Language } from "@/lib/types";
import { cleanClauseRef } from "@/lib/auditFormat";

export const FIX_BUTTON_LABELS: Record<AuditFixAction, string> = {
  renew_iso: "Upload updated certificate",
  verify_work_order: "Confirm CRAC in Vault",
  open_packet_builder: "Generate declaration draft",
  switch_to_oem: "Edit seller profile in Vault",
  update_identity: "Upload PAN & GST in Vault",
  update_udyam: "Upload Udyam in Vault",
  update_turnover: "Edit turnover in Vault",
  upload_udin: "Upload CA certificate with UDIN",
  upload_work_order: "Upload work order in Vault",
};

interface AuditProblemInspectorProps {
  check: AuditCheckResult | null;
  lang: Language;
  isUnlocked: boolean;
  onQuickFix: (action: AuditFixAction) => void;
  onJumpToPage: (page: number) => void;
  compactMobile?: boolean;
}

export default function AuditProblemInspector({
  check,
  lang,
  isUnlocked,
  onQuickFix,
  onJumpToPage,
  compactMobile = false,
}: AuditProblemInspectorProps) {
  const [logicOpen, setLogicOpen] = useState(false);

  // Keep deterministic logic drawer collapsed whenever user switches to another check
  useEffect(() => {
    setLogicOpen(false);
  }, [check?.rule_id]);

  if (!check) {
    return (
      <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] px-4 py-5 text-xs text-[#5A574F]">
        Select any compliance item on the left to inspect its clause proof, Vault comparison, and PDF page.
      </div>
    );
  }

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
          label: "BLOCKER",
          pill: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
          dot: "bg-[#B93829]",
          vaultValue: "text-[#B93829]",
          quoteBorder: "border-l-[#B93829]",
        }
      : check.status === "VERIFY"
      ? {
          label: "NEEDS REVIEW",
          pill: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
          dot: "bg-[#D97706]",
          vaultValue: "text-[#B45309]",
          quoteBorder: "border-l-[#D97706]",
        }
      : {
          label: "PASSED",
          pill: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
          dot: "bg-[#1B4332]",
          vaultValue: "text-[#1B4332]",
          quoteBorder: "border-l-[#1B4332]",
        };

  const bidRequires =
    check.requirement_summary ?? explanation;
  const vaultSummary =
    check.vault_summary ?? check.evaluated_values.replace(/\s*\|\s*/g, " · ");

  const resolveLabel = check.fix_action
    ? check.rule_id === "RULE_PACKET_SEQUENCE"
      ? "Assemble Bid Packet"
      : FIX_BUTTON_LABELS[check.fix_action]
    : null;

  return (
    <section
      aria-label="Selected finding details"
      className={`rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] shadow-2xs shrink-0 transition ${
        compactMobile ? "p-3.5" : "px-4 py-3.5"
      } ${!isUnlocked ? "blur-[6px] select-none pointer-events-none opacity-65" : ""}`}
    >
      {/* Card Header: Semantic Status Pill (Left) + Single Jump-to-Page Button (Right) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider ${statusMeta.pill}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label}
          </span>
          {check.is_atc_override && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#F2CACA] bg-[#FDF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#B93829]">
              <ShieldAlert className="h-3 w-3" />
              ATC Override
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={!isUnlocked}
          onClick={() => onJumpToPage(check.source_page)}
          className="inline-flex items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-2.5 py-1 text-[11px] tabular-nums-ui font-semibold text-[#1B4332] hover:border-[#1B4332] hover:bg-[#EBF5EF]/60 transition shrink-0"
        >
          Jump to p.{check.source_page}
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>

      {/* Title & Plain Guidance */}
      <h2 className="mt-2 font-display text-[17px] sm:text-lg font-semibold leading-snug text-[#111312]">
        {check.title}
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-[#2C2E2B] tabular-nums-ui">
        {explanation}
      </p>

      {/* Clean 2-Row Human Comparison */}
      <div className="mt-2.5 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] divide-y divide-[#EFE8DC] text-xs tabular-nums-ui">
        <div className="grid grid-cols-[92px_1fr] gap-2 px-3 py-2 items-baseline">
          <span className="text-[11px] font-semibold text-[#5A574F]">Bid requires:</span>
          <span className="text-[#111312] font-medium leading-snug">{bidRequires}</span>
        </div>
        <div className="grid grid-cols-[92px_1fr] gap-2 px-3 py-2 items-baseline">
          <span className="text-[11px] font-semibold text-[#5A574F]">Your Vault:</span>
          <span className={`font-semibold leading-snug ${statusMeta.vaultValue}`}>
            {vaultSummary}
          </span>
        </div>
      </div>

      {/* Verbatim PDF Excerpt ending with single page attribution */}
      {check.quote && (
        <blockquote
          className={`mt-2.5 rounded-r-xl border border-[#EFE8DC] border-l-[3px] ${statusMeta.quoteBorder} bg-[#F7F3EA] px-3 py-2 text-[11px] leading-relaxed text-[#1F2421]`}
        >
          <span>&ldquo;{check.quote}&rdquo;</span>
          <footer className="mt-0.5 text-[10px] font-semibold text-[#5A574F] tabular-nums-ui">
            — {cleanedClause ? `${cleanedClause}, ` : ""}p.{check.source_page}
          </footer>
        </blockquote>
      )}

      {/* Footer: Collapsible Deterministic Rule Logic Drawer + Direct Resolution CTA */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EFE8DC]">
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
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition shrink-0 ${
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

      {/* Collapsed-by-default Deterministic Verification Accordion */}
      {logicOpen && (
        <div className="mt-2 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2 text-[11px] tabular-nums-ui space-y-1 text-[#2C2E2B]">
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
    </section>
  );
}
