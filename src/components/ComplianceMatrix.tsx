"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Loader2,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import {
  AuditCheckResult,
  AuditFixAction,
  AuditReport,
  CompanyProfile,
  Language,
  OverallVerdict,
  TenderSpec,
} from "@/lib/types";
import { cleanClauseRef } from "@/lib/auditFormat";
import { fixText } from "@/lib/auditFixes";
import { tr, translateAuditText, translateRuleTitle } from "@/lib/i18n";
import AuditProblemInspector from "./AuditProblemInspector";
import { closingLabel } from "./AuditSummaryBar";

export interface TenderSummaryOption {
  id: string;
  gem_bid_number: string;
  buyer_short: string;
  verdict: OverallVerdict;
  days_left: number;
  bid_end_date: string;
  is_unlocked: boolean;
  from_pdf?: boolean;
}

export { closingLabel };

interface ComplianceMatrixProps {
  tender: TenderSpec;
  report: AuditReport;
  lang: Language;
  expandedRuleId: string | null;
  onToggleExpandRule: (ruleId: string) => void;
  onVerifyPage: (check: AuditCheckResult) => void;
  onQuickFix: (action: AuditFixAction) => void;
  isUnlocked: boolean;
  onUnlockBid: (tier: "bid_299" | "pro_1999") => void;
  /** The seller, to sign a representation draft. */
  company?: CompanyProfile;
  onConfirmAtc?: (ids: string[], confirmed: boolean) => void;
}

/**
 * Unified grouped expandable checklist (Accordion Cards):
 * - BLOCKERS (N): First blocker expanded by default; rest collapsed.
 * - NEEDS REVIEW (N): All collapsed by default; click any row to expand inline.
 * - PASSED (N): Collapsed by default into a slim summary bar when blockers exist.
 */
export default function ComplianceMatrix({
  tender,
  report,
  lang,
  expandedRuleId,
  onToggleExpandRule,
  onVerifyPage,
  onQuickFix,
  isUnlocked,
  onUnlockBid,
  company,
  onConfirmAtc,
}: ComplianceMatrixProps) {
  const blockers = report.checks.filter((c) => c.status === "FAIL_FATAL");
  const reviews = report.checks.filter((c) => c.status === "VERIFY");
  const passed = report.checks.filter((c) => c.status === "PASS");

  // Passed section starts collapsed whenever blockers exist so blockers dominate attention
  const [passedExpanded, setPassedExpanded] = useState(blockers.length === 0 && reviews.length === 0);
  const [unlockTier, setUnlockTier] = useState<"bid_299" | "pro_1999">("bid_299");
  const [unlocking, setUnlocking] = useState(false);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPassedExpanded(blockers.length === 0 && reviews.length === 0);
  }, [tender.id, blockers.length, reviews.length]);

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    };
  }, []);

  const handlePayToUnlock = () => {
    if (unlocking) return;
    setUnlocking(true);
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = setTimeout(() => {
      setUnlocking(false);
      onUnlockBid(unlockTier);
    }, 650);
  };

  const renderAccordionCard = (check: AuditCheckResult) => {
    const isExpanded = expandedRuleId === check.rule_id;
    const isBlocker = check.status === "FAIL_FATAL";
    const isReview = check.status === "VERIFY";
    const dotColor = isBlocker
      ? "bg-[#B93829]"
      : isReview
      ? "bg-[#D97706]"
      : "bg-[#1B4332]";

    const cardFrame = isExpanded
      ? isBlocker
        ? "border-[#E3B2AE] ring-1 ring-[#B93829]/15 shadow-sm"
        : isReview
        ? "border-[#E8CE9C] ring-1 ring-[#D97706]/15 shadow-sm"
        : "border-[#B7DFC7] ring-1 ring-[#1B4332]/15 shadow-sm"
      : "border-[#E2DACB] hover:border-[#CBBFA8]";

    const cleanedClause = cleanClauseRef(check.clause_ref, check.is_atc_override);
    const collapsedTakeaway = check.takeaway
      ? translateAuditText(check.takeaway, lang)
      : cleanedClause;
    const translatedTitle = translateRuleTitle(check.title, lang);

    return (
      <article
        key={check.rule_id}
        className={`overflow-hidden rounded-2xl border bg-[#FDFBF7] transition-all ${cardFrame}`}
      >
        {/* Unified Accordion Card Header */}
        <div
          className={`flex items-center justify-between gap-2 px-4 py-3 ${
            isExpanded ? "bg-[#FDFBF7]" : "hover:bg-[#FAF7F0]/75"
          }`}
        >
          <button
            type="button"
            disabled={!isUnlocked}
            aria-expanded={isExpanded}
            onClick={() => onToggleExpandRule(check.rule_id)}
            className="flex flex-1 items-start gap-2.5 text-left min-w-0"
          >
            <span className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[13.5px] font-bold leading-snug text-[#111312]">
                  {translatedTitle}
                </span>
                {check.is_atc_override && (
                  <span className="inline-flex items-center gap-0.5 rounded border border-[#F2CACA] bg-[#FDF2F2] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#B93829]">
                    <ShieldAlert className="h-2.5 w-2.5" />
                    ATC
                  </span>
                )}
              </div>
              {!isExpanded && collapsedTakeaway && (
                <div className="mt-0.5 text-xs text-[#5A574F] tabular-nums-ui truncate">
                  {collapsedTakeaway}
                </div>
              )}
              {!isExpanded && check.status !== "PASS" && fixText(check, lang) && (
                <div className="mt-0.5 text-xs leading-snug text-[#2C2E2B] line-clamp-2">
                  <span className="font-semibold">{tr(lang, "what_to_do")}</span> {fixText(check, lang)}
                </div>
              )}
            </div>
          </button>

          {/* Right Header Controls: Verify p.X ↗ when expanded, subtle p.X + chevron when collapsed */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isExpanded ? (
              <button
                type="button"
                disabled={!isUnlocked}
                onClick={(e) => {
                  e.stopPropagation();
                  onVerifyPage(check);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-2.5 py-1 text-[11px] tabular-nums-ui font-semibold text-[#1B4332] hover:border-[#1B4332] hover:bg-[#EBF5EF]/60 transition"
              >
                {tr(lang, "verify_page", { n: check.source_page })}
                <ArrowUpRight className="h-3 w-3" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!isUnlocked}
                onClick={(e) => {
                  e.stopPropagation();
                  onVerifyPage(check);
                }}
                title={`Verify page ${check.source_page} in Source PDF`}
                className="rounded-full border border-[#E2DACB] bg-[#FAF7F0] px-2 py-0.5 text-[11px] tabular-nums-ui font-medium text-[#5A574F] hover:border-[#1B4332]/50 hover:text-[#111312] transition"
              >
                p.{check.source_page}
              </button>
            )}
            <button
              type="button"
              disabled={!isUnlocked}
              onClick={() => onToggleExpandRule(check.rule_id)}
              aria-label={isExpanded ? `Collapse ${check.title}` : `Expand ${check.title}`}
              className="rounded-full p-1 text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312] transition"
            >
              {isExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Inline Expanded Interior */}
        {isExpanded && (
          <AuditProblemInspector
            check={check}
            lang={lang}
            isUnlocked={isUnlocked}
            onQuickFix={onQuickFix}
            tender={tender}
            company={company}
            onConfirmAtc={onConfirmAtc}
          />
        )}
      </article>
    );
  };

  const renderPassedCompactRow = (check: AuditCheckResult) => {
    const isExpanded = expandedRuleId === check.rule_id;
    return (
      <article
        key={check.rule_id}
        className={`overflow-hidden rounded-xl border transition-all ${
          isExpanded
            ? "border-[#B7DFC7] bg-[#FDFBF7] ring-1 ring-[#1B4332]/15"
            : "border-[#E8E1D3] bg-[#FDFBF7]/80 hover:border-[#CBBFA8]"
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <button
            type="button"
            disabled={!isUnlocked}
            aria-expanded={isExpanded}
            onClick={() => onToggleExpandRule(check.rule_id)}
            className="flex flex-1 items-center gap-2.5 text-left min-w-0"
          >
            <span className="h-2 w-2 rounded-full bg-[#1B4332]/80 shrink-0" aria-hidden="true" />
            <span
              className={`text-xs truncate ${
                isExpanded ? "font-bold text-[#111312]" : "font-medium text-[#3D403D]"
              }`}
            >
              {translateRuleTitle(check.title, lang)}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {isExpanded ? (
              <button
                type="button"
                disabled={!isUnlocked}
                onClick={(e) => {
                  e.stopPropagation();
                  onVerifyPage(check);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-2.5 py-0.5 text-[11px] tabular-nums-ui font-semibold text-[#1B4332] hover:border-[#1B4332] transition"
              >
                {tr(lang, "verify_page", { n: check.source_page })}
                <ArrowUpRight className="h-3 w-3" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!isUnlocked}
                onClick={(e) => {
                  e.stopPropagation();
                  onVerifyPage(check);
                }}
                className="text-[11px] tabular-nums-ui text-[#78746A] hover:text-[#1B4332] transition px-1"
              >
                p.{check.source_page}
              </button>
            )}
            <button
              type="button"
              disabled={!isUnlocked}
              onClick={() => onToggleExpandRule(check.rule_id)}
              aria-label={isExpanded ? `Collapse ${check.title}` : `Expand ${check.title}`}
              className="rounded-full p-0.5 text-[#78746A] hover:bg-[#EFE8DC] hover:text-[#111312] transition"
            >
              {isExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {isExpanded && (
          <AuditProblemInspector
            check={check}
            lang={lang}
            isUnlocked={isUnlocked}
            onQuickFix={onQuickFix}
            tender={tender}
            company={company}
            onConfirmAtc={onConfirmAtc}
          />
        )}
      </article>
    );
  };

  return (
    <div className={`relative ${!isUnlocked ? "min-h-[540px] overflow-hidden rounded-2xl" : ""}`}>
      <div
        aria-hidden={!isUnlocked}
        className={`space-y-5 transition ${
          !isUnlocked ? "blur-[6px] select-none pointer-events-none opacity-65" : ""
        }`}
      >
        {/* Group 1: BLOCKERS */}
        {blockers.length > 0 && (
          <section aria-label="Blockers" className="space-y-2">
            <header className="flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#B93829] tabular-nums-ui">
                <span className="h-2 w-2 rounded-full bg-[#B93829]" />
                {tr(lang, "blockers_heading", { n: blockers.length })}
              </span>
              <span className="text-[11px] text-[#5A574F]">
                {tr(lang, "must_resolve_before_bidding")}
              </span>
            </header>
            <div className="space-y-2">{blockers.map((c) => renderAccordionCard(c))}</div>
          </section>
        )}

        {/* Group 2: NEEDS REVIEW */}
        {reviews.length > 0 && (
          <section aria-label="Needs Review" className="space-y-2">
            <header className="flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#B45309] tabular-nums-ui">
                <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                {tr(lang, "needs_review_heading", { n: reviews.length })}
              </span>
              <span className="text-[11px] text-[#5A574F]">
                {tr(lang, "confirm_or_prepare_draft")}
              </span>
            </header>
            <div className="space-y-2">{reviews.map((c) => renderAccordionCard(c))}</div>
          </section>
        )}

        {/* Group 3: PASSED (Quiet summary bar collapsed by default when blockers/review exist) */}
        {passed.length > 0 && (
          <section aria-label="Passed Checks" className="space-y-2">
            <button
              type="button"
              disabled={!isUnlocked}
              aria-expanded={passedExpanded}
              onClick={() => setPassedExpanded((v) => !v)}
              className="flex w-full items-center justify-between rounded-2xl border border-[#E2DACB] bg-[#FDFBF7]/75 px-4 py-2.5 text-left hover:border-[#CBBFA8] hover:bg-[#FDFBF7] transition"
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1B4332] tabular-nums-ui">
                <span className="h-2 w-2 rounded-full bg-[#1B4332]" />
                {tr(lang, passed.length === 1 ? "checks_passed_one" : "checks_passed_many", {
                  n: passed.length,
                })}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#5A574F]">
                {passedExpanded ? tr(lang, "hide") : tr(lang, "show")}
                {passedExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </span>
            </button>

            {passedExpanded && (
              <div className="space-y-1.5">{passed.map((c) => renderPassedCompactRow(c))}</div>
            )}
          </section>
        )}
      </div>

      {/* Centered Paywall Overlay When Bid Is Locked */}
      {!isUnlocked && (
        <div className="absolute inset-0 z-20 flex items-start justify-center bg-[#FAF7F0]/55 backdrop-blur-[2px] px-3 pt-6 pb-20 sm:px-5 overflow-y-auto">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] shadow-2xl">
            <div className="flex items-center justify-between gap-2 bg-[#202422] px-4 py-3 text-[#FAF7F0]">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Lock className="h-3.5 w-3.5 text-[#95D5B2]" />
                <span>{tr(lang, "unlock_title")}</span>
              </div>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] tabular-nums-ui font-medium text-[#D4CBB9]">
                {tender.gem_bid_number}
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#111312]">
                  {tr(lang, "unlock_header")}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#5A574F] tabular-nums-ui">
                  {lang === "kn" ? (
                    <>
                      {tender.total_pages} ಪುಟಗಳಲ್ಲಿ{" "}
                      <strong className="font-semibold text-[#B93829]">
                        {tr(lang, report.fail_count === 1 ? "blocker_one" : "blocker_many", {
                          n: report.fail_count,
                        })}
                      </strong>{" "}
                      ಮತ್ತು{" "}
                      <strong className="font-semibold text-[#B45309]">
                        {tr(lang, "need_review_count", { n: report.verify_count })}
                      </strong>{" "}
                      ಪತ್ತೆಯಾಗಿವೆ. ಪ್ರತಿ ನಿಯಮ ಪರಿಶೀಲಿಸಲು ಮತ್ತು ಪ್ಯಾಕೆಟ್ ರಚಿಸಲು ಒಮ್ಮೆ ಅನ್‌ಲಾಕ್ ಮಾಡಿ.
                    </>
                  ) : lang === "hi" ? (
                    <>
                      {tender.total_pages} पृष्ठों में{" "}
                      <strong className="font-semibold text-[#B93829]">
                        {tr(lang, report.fail_count === 1 ? "blocker_one" : "blocker_many", {
                          n: report.fail_count,
                        })}
                      </strong>{" "}
                      और{" "}
                      <strong className="font-semibold text-[#B45309]">
                        {tr(lang, "need_review_count", { n: report.verify_count })}
                      </strong>{" "}
                      मिले हैं। हर नियम जांचने और पैकेट बनाने के लिए एक बार अनलॉक करें।
                    </>
                  ) : (
                    <>
                      Detected{" "}
                      <strong className="font-semibold text-[#B93829]">
                        {report.fail_count} blocker{report.fail_count === 1 ? "" : "s"}
                      </strong>{" "}
                      and{" "}
                      <strong className="font-semibold text-[#B45309]">
                        {report.verify_count} need review
                      </strong>{" "}
                      across {tender.total_pages} pages. Unlock once to inspect every clause, compare
                      with Vault, and assemble your packet for free.
                    </>
                  )}
                </p>
              </div>

              <ul className="space-y-1 text-xs text-[#2C2E2B]">
                {(["unlock_feature_1", "unlock_feature_2", "unlock_feature_3"] as const).map(
                  (key) => {
                    const line = tr(lang, key);
                    return (
                      <li key={key} className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#1B4332] shrink-0" />
                        <span>{line}</span>
                      </li>
                    );
                  }
                )}
              </ul>

              <div className="grid grid-cols-2 gap-2 tabular-nums-ui">
                <button
                  type="button"
                  onClick={() => setUnlockTier("bid_299")}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    unlockTier === "bid_299"
                      ? "border-[#1B4332] bg-[#EBF5EF] ring-1 ring-[#1B4332]/30"
                      : "border-[#E2DACB] bg-[#FAF7F0] hover:border-[#5A574F]"
                  }`}
                >
                  <div className="text-xs font-semibold text-[#111312]">
                    {tr(lang, "unlock_tier_bid")}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#5A574F]">
                    {tr(lang, "unlock_tier_bid_sub")}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setUnlockTier("pro_1999")}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    unlockTier === "pro_1999"
                      ? "border-[#1B4332] bg-[#EBF5EF] ring-1 ring-[#1B4332]/30"
                      : "border-[#E2DACB] bg-[#FAF7F0] hover:border-[#5A574F]"
                  }`}
                >
                  <div className="text-xs font-semibold text-[#111312]">
                    {tr(lang, "unlock_tier_pro")}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#5A574F]">
                    {tr(lang, "unlock_tier_pro_sub")}
                  </div>
                </button>
              </div>

              <button
                type="button"
                disabled={unlocking}
                onClick={handlePayToUnlock}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shadow-sm disabled:opacity-65"
              >
                {unlocking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#95D5B2]" />
                    {tr(lang, "unlock_paying")}
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5 text-[#95D5B2]" />
                    {tr(lang, "unlock_pay_cta", {
                      amt: unlockTier === "bid_299" ? "₹299" : "₹1,999",
                    })}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
