"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  ArrowUpRight,
  ShieldAlert,
  Cpu,
  ArrowRight,
  PackageCheck,
  Languages,
} from "lucide-react";
import { AuditCheckResult, AuditReport, Language, TenderSpec } from "@/lib/types";
import { formatDisplayDate } from "@/lib/rulesEngine";

interface ComplianceMatrixProps {
  tender: TenderSpec;
  report: AuditReport;
  lang: Language;
  onLangChange: (lang: Language) => void;
  activeRuleId: string | null;
  onJumpToClause: (check: AuditCheckResult) => void;
  onQuickFix: (action: NonNullable<AuditCheckResult["fix_action"]>) => void;
  onOpenPacketBuilder: () => void;
}

const LANG_LABELS: Record<Language, string> = {
  en: "EN",
  kn: "ಕನ್ನಡ",
  hi: "हिंदी",
};

export default function ComplianceMatrix({
  tender,
  report,
  lang,
  onLangChange,
  activeRuleId,
  onJumpToClause,
  onQuickFix,
  onOpenPacketBuilder,
}: ComplianceMatrixProps) {
  const [filter, setFilter] = useState<"ALL" | "FAIL_FATAL" | "VERIFY" | "PASS">(
    "ALL"
  );
  const [showFormulaFor, setShowFormulaFor] = useState<string | null>(null);

  const filteredChecks = report.checks.filter((c) =>
    filter === "ALL" ? true : c.status === filter
  );

  const hasAtcOverride = report.checks.some((c) => c.is_atc_override);

  const getExplanation = (c: AuditCheckResult) => {
    if (lang === "kn") return c.explanation_kn;
    if (lang === "hi") return c.explanation_hi;
    return c.explanation_en;
  };

  const verdictCopy = {
    NO_GO: {
      badge: "NO-GO · Blocker",
      headline: `NO-GO — ${report.fail_count} Blocker${report.fail_count > 1 ? "s" : ""}`,
      en: `${report.fail_count} eligibility blocker(s) found. Resolve before submission.`,
      kn: `${report.fail_count} ಅರ್ಹತಾ ತಡೆ ಕಂಡುಬಂದಿದೆ. ಸಲ್ಲಿಸುವ ಮೊದಲು ಸರಿಪಡಿಸಿ.`,
      hi: `${report.fail_count} पात्रता बाधा मिली है। जमा करने से पहले इसे ठीक करें।`,
      badgeCls: "bg-[#FDF2F2] text-[#9B2C2C] border-[#F2CACA]",
      accentCls: "text-[#9B2C2C]",
    },
    CONDITIONAL: {
      badge: "CONDITIONAL · Action Required",
      headline: `CONDITIONAL — ${report.verify_count} Pending`,
      en: `No blockers. Complete ${report.verify_count} pending item(s) to clear for submission.`,
      kn: `ಯಾವುದೇ ತಡೆಯಿಲ್ಲ. ಸಲ್ಲಿಕೆಗೆ ಮೊದಲು ಬಾಕಿಯಿರುವ ${report.verify_count} ಹಂತ(ಗಳನ್ನು) ಪೂರ್ಣಗೊಳಿಸಿ.`,
      hi: `कोई बाधा नहीं। जमा करने से पहले ${report.verify_count} लंबित चरण पूरे करें।`,
      badgeCls: "bg-[#FEF8EC] text-[#92400E] border-[#F0D9A8]",
      accentCls: "text-[#92400E]",
    },
    GO: {
      badge: "GO · Eligible",
      headline: "GO — Ready for Packet Assembly",
      en: `All ${report.pass_count} checks passed. Packet is ready for assembly.`,
      kn: `ಎಲ್ಲಾ ${report.pass_count} ಪರಿಶೀಲನೆಗಳು ಪಾಸ್ ಆಗಿವೆ. ಪ್ಯಾಕೆಟ್ ಸಿದ್ಧಪಡಿಸಲು ಅನುಮತಿಸಲಾಗಿದೆ.`,
      hi: `सभी ${report.pass_count} जांच पास हो गई हैं। पैकेट तैयार करने के लिए स्वीकृत।`,
      badgeCls: "bg-[#EBF5EF] text-[#1B4332] border-[#B7DFC7]",
      accentCls: "text-[#1B4332]",
    },
  }[report.overall_verdict];

  const fixButtonLabel: Record<
    NonNullable<AuditCheckResult["fix_action"]>,
    string
  > = {
    renew_iso: "Update ISO in Vault",
    verify_work_order: "Confirm CRAC in Vault",
    open_packet_builder: "Generate in Packet Builder",
    switch_to_oem: "Review Seller Type",
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#E2DACB] bg-[#FAF7F0]">
      {/* Editorial Tender Summary + Single Language Switcher */}
      <div className="border-b border-[#E2DACB] bg-[#FDFBF7] px-4 sm:px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#E2DACB] bg-[#EFE8DC] px-2.5 py-0.5 text-[11px] font-mono-code font-semibold text-[#111312]">
                {tender.gem_bid_number}
              </span>
              {hasAtcOverride && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#F2CACA] bg-[#FDF2F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#9B2C2C]">
                  ATC Override
                </span>
              )}
            </div>
            <h1 className="mt-2 font-display text-xl sm:text-[24px] font-semibold leading-tight text-[#111312]">
              {tender.title}
            </h1>
            <p className="mt-1 text-xs text-[#5A574F]">
              {tender.buyer_name} · {tender.buyer_location}
            </p>
          </div>

          {/* Restrained Soft-Neomorphic Language Switcher: EN | ಕನ್ನಡ | हिंदी */}
          <div
            className="sand-neo-well inline-flex items-center rounded-full p-1 shrink-0"
            role="group"
            aria-label="Language toggle"
          >
            <Languages className="ml-2 mr-1 h-3.5 w-3.5 text-[#5A574F]" />
            {(["en", "kn", "hi"] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  lang === code
                    ? "sand-neo-pill-active"
                    : "text-[#5A574F] hover:text-[#111312]"
                }`}
              >
                {LANG_LABELS[code]}
              </button>
            ))}
          </div>
        </div>

        {/* Key Bid Terms */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5A574F]">
          <span>
            Est. Value:{" "}
            <strong className="font-semibold text-[#111312]">
              ₹{tender.estimated_value_lakhs.toFixed(2)}L
            </strong>
          </span>
          <span>
            Bid End:{" "}
            <strong className="font-semibold text-[#111312]">
              {formatDisplayDate(tender.bid_end_date)}
            </strong>
          </span>
          <span>
            Validity:{" "}
            <strong className="font-semibold text-[#111312]">
              {tender.bid_validity_days} days
            </strong>
          </span>
          <span>
            Cert Cutoff:{" "}
            <strong className="font-mono-code font-semibold text-[#9B2C2C]">
              {formatDisplayDate(report.required_cert_valid_until)}
            </strong>
          </span>
        </div>
      </div>

      {/* Verdict Summary + Filter Strip */}
      <div className="border-b border-[#E2DACB] bg-[#FAF7F0] px-4 sm:px-5 py-3.5 space-y-3">
        <div className="editorial-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${verdictCopy.badgeCls}`}
                >
                  {verdictCopy.badge}
                </span>
              </div>
              <div className="mt-1.5 font-display text-lg sm:text-xl font-semibold text-[#111312]">
                {verdictCopy.headline}
              </div>
              <p className="mt-0.5 text-xs text-[#5A574F]">
                {lang === "kn"
                  ? verdictCopy.kn
                  : lang === "hi"
                  ? verdictCopy.hi
                  : verdictCopy.en}
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenPacketBuilder}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#111312] px-4 py-2 text-xs font-semibold text-[#FAF7F0] shadow-xs hover:bg-[#1B4332] transition shrink-0"
            >
              <PackageCheck className="h-3.5 w-3.5 text-[#95D5B2]" />
              Assemble Packet · ₹699
            </button>
          </div>

          {/* Soft-Neomorphic Filter Bar */}
          <div
            className="mt-3 sand-neo-well inline-flex flex-wrap items-center gap-1 rounded-2xl p-1"
            role="group"
            aria-label="Filter compliance checks"
          >
            {[
              { key: "ALL", label: `All (${report.checks.length})` },
              { key: "FAIL_FATAL", label: `Blockers (${report.fail_count})` },
              { key: "VERIFY", label: `Pending (${report.verify_count})` },
              { key: "PASS", label: `Passed (${report.pass_count})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key as typeof filter)}
                className={`rounded-xl px-3 py-1 text-xs font-semibold transition ${
                  filter === tab.key
                    ? "sand-neo-pill-active"
                    : "text-[#5A574F] hover:text-[#111312]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compliance Check Cards */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 custom-scrollbar">
        {filteredChecks.map((check) => {
          const isSelected = activeRuleId === check.rule_id;
          const isFormulaOpen = showFormulaFor === check.rule_id;

          const statusStyles =
            check.status === "PASS"
              ? {
                  card: isSelected
                    ? "border-[#1B4332] ring-2 ring-[#1B4332]/15"
                    : "border-[#E2DACB] hover:border-[#1B4332]/40",
                  badge: "bg-[#EBF5EF] text-[#1B4332] border-[#B7DFC7]",
                  icon: (
                    <CheckCircle2 className="h-4 w-4 text-[#1B4332] shrink-0" />
                  ),
                  label: "PASS",
                }
              : check.status === "FAIL_FATAL"
              ? {
                  card: isSelected
                    ? "border-[#9B2C2C] ring-2 ring-[#9B2C2C]/15"
                    : "border-[#EAC6C6] hover:border-[#9B2C2C]/50",
                  badge: "bg-[#FDF2F2] text-[#9B2C2C] border-[#F2CACA]",
                  icon: (
                    <XCircle className="h-4 w-4 text-[#9B2C2C] shrink-0" />
                  ),
                  label: "BLOCKER",
                }
              : {
                  card: isSelected
                    ? "border-[#92400E] ring-2 ring-[#92400E]/15"
                    : "border-[#E8D5B0] hover:border-[#92400E]/50",
                  badge: "bg-[#FEF8EC] text-[#92400E] border-[#F0D9A8]",
                  icon: (
                    <AlertCircle className="h-4 w-4 text-[#92400E] shrink-0" />
                  ),
                  label: "PENDING",
                };

          return (
            <article
              key={check.rule_id}
              className={`rounded-2xl border bg-[#FDFBF7] p-4 transition ${statusStyles.card}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="mt-0.5">{statusStyles.icon}</div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${statusStyles.badge}`}
                      >
                        {statusStyles.label}
                      </span>
                      <span className="text-[11px] font-medium text-[#5A574F]">
                        {check.category}
                      </span>
                      {check.is_atc_override && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#F2CACA] bg-[#FDF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#9B2C2C]">
                          <ShieldAlert className="h-3 w-3" />
                          ATC Override
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 font-display text-[17px] font-semibold leading-snug text-[#111312]">
                      {check.title}
                    </h2>
                  </div>
                </div>

                {/* Forest Green Page Jump Pill */}
                <button
                  type="button"
                  onClick={() => onJumpToClause(check)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#1B4332] px-3 py-1 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shrink-0"
                >
                  Page {check.source_page}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Plain-Language Explanation */}
              <p className="mt-2.5 text-[13px] leading-relaxed text-[#2C2E2B]">
                {getExplanation(check)}
              </p>

              {/* Verbatim Quote Block */}
              <div className="mt-2.5 rounded-xl border border-[#E2DACB] bg-[#EFE8DC]/60 px-3 py-2 text-[11px] text-[#5A574F]">
                <span className="font-semibold text-[#111312]">
                  {check.clause_ref}:
                </span>{" "}
                <span className="italic">&ldquo;{check.quote}&rdquo;</span>
              </div>

              {/* Footer Row */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE8DC]">
                <button
                  type="button"
                  onClick={() =>
                    setShowFormulaFor(isFormulaOpen ? null : check.rule_id)
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[#5A574F] hover:text-[#111312] transition"
                >
                  <Cpu className="h-3.5 w-3.5 text-[#1B4332]" />
                  {isFormulaOpen ? "Hide Rule Logic" : "View Rule Logic"}
                </button>

                {check.fix_action && (
                  <button
                    type="button"
                    onClick={() => onQuickFix(check.fix_action!)}
                    className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-semibold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FAF7F0] hover:border-[#1B4332] transition"
                  >
                    {fixButtonLabel[check.fix_action]}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isFormulaOpen && (
                <div className="mt-2.5 rounded-xl bg-[#111312] p-3 text-[11px] font-mono-code text-[#FAF7F0] space-y-1">
                  <div className="text-[#95D5B2]">
                    rule: {check.deterministic_formula}
                  </div>
                  <div className="text-[#FDE68A]">
                    eval: {check.evaluated_values}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
