"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  ExternalLink,
  ShieldAlert,
  Cpu,
  ArrowRight,
  PackageCheck,
  Languages,
  Filter,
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
  const [filter, setFilter] = useState<"ALL" | "FAIL_FATAL" | "VERIFY" | "PASS">("ALL");
  const [showFormulaFor, setShowFormulaFor] = useState<string | null>(null);

  const filteredChecks = report.checks.filter((c) =>
    filter === "ALL" ? true : c.status === filter
  );

  const getExplanation = (c: AuditCheckResult) => {
    if (lang === "kn") return c.explanation_kn;
    if (lang === "hi") return c.explanation_hi;
    return c.explanation_en;
  };

  const verdictCopy = {
    NO_GO: {
      badge: "NO-GO • FATAL BLOCKER",
      en: `${report.fail_count} fatal eligibility blocker(s) found. Resolve before submitting on GeM.`,
      kn: `${report.fail_count} ಗಂಭೀರ ಅರ್ಹತಾ ತಡೆ ಕಂಡುಬಂದಿದೆ. ಬಿಡ್ ಸಲ್ಲಿಸುವ ಮೊದಲು ಸರಿಪಡಿಸಿ.`,
      hi: `${report.fail_count} गंभीर पात्रता बाधा मिली है। GeM पर सबमिट करने से पहले इसे ठीक करें।`,
      wrapper: "border-rose-200 bg-rose-50/95 text-rose-950",
      pill: "bg-rose-600 text-white",
    },
    CONDITIONAL: {
      badge: "CONDITIONAL • ACTION NEEDED",
      en: `Zero fatal blockers! Complete ${report.verify_count} verification/declaration step(s) to make it GO.`,
      kn: `ಯಾವುದೇ ಗಂಭೀರ ತಡೆಯಿಲ್ಲ! ${report.verify_count} ಪರಿಶೀಲನೆ/ಘೋಷಣೆ ಹಂತ ಪೂರ್ಣಗೊಳಿಸಿ.`,
      hi: `कोई गंभीर बाधा नहीं! GO स्थिति के लिए ${report.verify_count} सत्यापन/घोषणा चरण पूरे करें।`,
      wrapper: "border-amber-200 bg-amber-50/95 text-amber-950",
      pill: "bg-amber-600 text-white",
    },
    GO: {
      badge: "GO • BID READY",
      en: `All ${report.pass_count} deterministic checks passed. Packet is ready for GeM upload.`,
      kn: `ಎಲ್ಲಾ ${report.pass_count} ನಿಯಮಗಳು ಪಾಸ್ ಆಗಿವೆ. ಬಿಡ್ ಪ್ಯಾಕೆಟ್ ಅಪ್‌ಲೋಡ್‌ಗೆ ಸಿದ್ಧವಾಗಿದೆ.`,
      hi: `सभी ${report.pass_count} नियम पास हो गए हैं। पैकेट GeM अपलोड के लिए तैयार है।`,
      wrapper: "border-emerald-200 bg-emerald-50/95 text-emerald-950",
      pill: "bg-emerald-600 text-white",
    },
  }[report.overall_verdict];

  const fixButtonLabel: Record<NonNullable<AuditCheckResult["fix_action"]>, string> = {
    renew_iso: "Upload Renewed ISO in Vault",
    verify_work_order: "Confirm CRAC in Vault",
    open_packet_builder: "Auto-Generate in Packet Builder",
    switch_to_oem: "Review Seller Type in Vault",
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Top Tender Summary + Vernacular Switcher */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-mono-code font-semibold text-amber-300">
                {tender.gem_bid_number}
              </span>
              <span className="text-xs text-slate-500">
                {tender.buyer_name} • {tender.buyer_location}
              </span>
            </div>
            <h2 className="mt-1 text-sm font-bold text-slate-900 leading-snug">
              {tender.title}
            </h2>
          </div>

          {/* Language Toggle: EN | ಕನ್ನಡ | हिंदी */}
          <div
            className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs shrink-0"
            role="group"
            aria-label="Language toggle"
          >
            <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-400" />
            {(["en", "kn", "hi"] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                  lang === code
                    ? "bg-slate-900 text-white shadow-2xs"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {LANG_LABELS[code]}
              </button>
            ))}
          </div>
        </div>

        {/* Key Bid Math Pills */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
          <span>
            Est. Value:{" "}
            <strong className="text-slate-900">
              ₹{tender.estimated_value_lakhs.toFixed(2)}L
            </strong>
          </span>
          <span>
            Bid End:{" "}
            <strong className="text-slate-900">
              {formatDisplayDate(tender.bid_end_date)}
            </strong>
          </span>
          <span>
            Offer Validity:{" "}
            <strong className="text-slate-900">
              {tender.bid_validity_days} days
            </strong>
          </span>
          <span>
            Cert Cutoff:{" "}
            <strong className="font-mono-code text-rose-700">
              {formatDisplayDate(report.required_cert_valid_until)}
            </strong>
          </span>
        </div>
      </div>

      {/* Go / No-Go Verdict Banner */}
      <div className={`border-b px-4 py-3 ${verdictCopy.wrapper}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${verdictCopy.pill}`}
            >
              {verdictCopy.badge}
            </span>
            <span className="text-xs font-medium">
              {lang === "kn"
                ? verdictCopy.kn
                : lang === "hi"
                ? verdictCopy.hi
                : verdictCopy.en}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenPacketBuilder}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition shrink-0"
          >
            <PackageCheck className="h-3.5 w-3.5 text-amber-400" />
            Assemble Packet (₹699)
          </button>
        </div>

        {/* Filter Chips */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 opacity-60 mr-0.5" />
          {[
            { key: "ALL", label: `All (${report.checks.length})` },
            { key: "FAIL_FATAL", label: `Fatal (${report.fail_count})` },
            { key: "VERIFY", label: `Verify (${report.verify_count})` },
            { key: "PASS", label: `Passed (${report.pass_count})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key as any)}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                filter === tab.key
                  ? "bg-slate-900 text-white"
                  : "bg-white/80 text-slate-700 border border-slate-300/70 hover:bg-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Compliance Check Cards */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scrollbar bg-slate-50/50">
        {filteredChecks.map((check) => {
          const isSelected = activeRuleId === check.rule_id;
          const isFormulaOpen = showFormulaFor === check.rule_id;

          const statusStyles =
            check.status === "PASS"
              ? {
                  border: isSelected
                    ? "border-emerald-500 ring-2 ring-emerald-200"
                    : "border-slate-200 hover:border-emerald-300",
                  badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
                  icon: <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />,
                  label: "PASS",
                }
              : check.status === "FAIL_FATAL"
              ? {
                  border: isSelected
                    ? "border-rose-500 ring-2 ring-rose-200"
                    : "border-rose-200 bg-rose-50/30 hover:border-rose-400",
                  badge: "bg-rose-100 text-rose-800 border-rose-200",
                  icon: <XCircle className="h-4 w-4 text-rose-600 shrink-0" />,
                  label: "FAIL (FATAL)",
                }
              : {
                  border: isSelected
                    ? "border-amber-500 ring-2 ring-amber-200"
                    : "border-amber-200 bg-amber-50/30 hover:border-amber-400",
                  badge: "bg-amber-100 text-amber-800 border-amber-200",
                  icon: <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />,
                  label: "VERIFY",
                };

          return (
            <div
              key={check.rule_id}
              className={`rounded-xl border bg-white p-3.5 transition ${statusStyles.border}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <div className="mt-0.5">{statusStyles.icon}</div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${statusStyles.badge}`}
                      >
                        {statusStyles.label}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {check.category}
                      </span>
                      {check.is_atc_override && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-900 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          <ShieldAlert className="h-3 w-3" />
                          ATC OVERRIDE
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">
                      {check.title}
                    </h3>
                  </div>
                </div>

                {/* Clickable Page Jump Button */}
                <button
                  type="button"
                  onClick={() => onJumpToClause(check)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition shrink-0 ${
                    check.is_atc_override
                      ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                      : "bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200"
                  }`}
                >
                  Page {check.source_page}
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>

              {/* Vernacular Plain-Language Action / Summary */}
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {getExplanation(check)}
              </p>

              {/* Verbatim Quote Preview */}
              <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 border border-slate-100">
                <span className="font-semibold text-slate-700">
                  {check.clause_ref}:
                </span>{" "}
                <span className="italic">&ldquo;{check.quote}&rdquo;</span>
              </div>

              {/* Footer Row: Deterministic Rule Trace + Quick Fix CTA */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setShowFormulaFor(isFormulaOpen ? null : check.rule_id)
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 transition"
                >
                  <Cpu className="h-3 w-3 text-indigo-500" />
                  {isFormulaOpen ? "Hide Python Rule" : "Inspect Python Rule"}
                </button>

                {check.fix_action && (
                  <button
                    type="button"
                    onClick={() => onQuickFix(check.fix_action!)}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition"
                  >
                    {fixButtonLabel[check.fix_action]}
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>

              {isFormulaOpen && (
                <div className="mt-2 rounded-lg bg-slate-950 p-2.5 text-[11px] font-mono-code text-slate-200 space-y-1">
                  <div className="text-emerald-400">
                    rule: {check.deterministic_formula}
                  </div>
                  <div className="text-amber-300">
                    eval: {check.evaluated_values}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
