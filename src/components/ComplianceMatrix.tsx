"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  Loader2,
  Unlock,
} from "lucide-react";
import {
  AuditCheckResult,
  AuditReport,
  OverallVerdict,
  TenderSpec,
} from "@/lib/types";
import { cleanClauseRef } from "@/lib/auditFormat";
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
  activeRuleId: string | null;
  onSelectCheck: (check: AuditCheckResult) => void;
  isUnlocked: boolean;
  canUnlockBids?: boolean;
  onUnlockBid: (tier: "bid_299" | "pro_1999") => void;
  renderMobileExpanded?: (check: AuditCheckResult) => React.ReactNode;
}

export default function ComplianceMatrix({
  tender,
  report,
  activeRuleId,
  onSelectCheck,
  isUnlocked,
  canUnlockBids = true,
  onUnlockBid,
  renderMobileExpanded,
}: ComplianceMatrixProps) {
  const [passedExpanded, setPassedExpanded] = useState(true);
  const [unlockTier, setUnlockTier] = useState<"bid_299" | "pro_1999">("bid_299");
  const [unlocking, setUnlocking] = useState(false);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    };
  }, []);

  // Scroll smoothly when Fix Blockers CTA focuses a rule
  useEffect(() => {
    if (!activeRuleId || !isUnlocked) return;
    rowRefs.current[activeRuleId]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeRuleId, isUnlocked]);

  const handlePayToUnlock = () => {
    if (unlocking || !canUnlockBids) return;
    setUnlocking(true);
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = setTimeout(() => {
      setUnlocking(false);
      onUnlockBid(unlockTier);
    }, 650);
  };

  const blockers = report.checks.filter((c) => c.status === "FAIL_FATAL");
  const reviews = report.checks.filter((c) => c.status === "VERIFY");
  const passed = report.checks.filter((c) => c.status === "PASS");

  const renderIssueRow = (check: AuditCheckResult) => {
    const isSelected = activeRuleId === check.rule_id;
    const isBlocker = check.status === "FAIL_FATAL";
    const cleanedClause = cleanClauseRef(check.clause_ref, check.is_atc_override);
    const subtitleParts = [cleanedClause, check.takeaway].filter(Boolean);

    return (
      <div
        key={check.rule_id}
        ref={(el) => {
          rowRefs.current[check.rule_id] = el;
        }}
      >
        <button
          type="button"
          disabled={!isUnlocked}
          onClick={() => onSelectCheck(check)}
          aria-pressed={isSelected}
          className={`group w-full text-left px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
            isSelected
              ? isBlocker
                ? "bg-[#FDF2F2]/85 shadow-[inset_3px_0_0_#B93829]"
                : "bg-[#FEF6E7]/85 shadow-[inset_3px_0_0_#D97706]"
              : "hover:bg-[#FAF7F0]"
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${
                isBlocker ? "bg-[#B93829]" : "bg-[#D97706]"
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              {/* Line 1: Bold Check Title + single optional ATC badge */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[13px] font-bold leading-snug text-[#111312]">
                  {check.title}
                </span>
                {check.is_atc_override && (
                  <span className="rounded border border-[#F2CACA] bg-[#FDF2F2] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#B93829]">
                    ATC
                  </span>
                )}
              </div>
              {/* Line 2: Concrete human takeaway + clean clause ref (never repeating p.X) */}
              <div className="mt-0.5 text-[11px] text-[#5A574F] tabular-nums-ui truncate">
                {subtitleParts.join(" · ")}
              </div>
            </div>
          </div>

          {/* Single right-aligned page indicator */}
          <span
            className={`mt-0.5 inline-flex items-center gap-0.5 text-xs tabular-nums-ui font-semibold shrink-0 transition ${
              isSelected
                ? isBlocker
                  ? "text-[#B93829]"
                  : "text-[#B45309]"
                : "text-[#5A574F] group-hover:text-[#111312]"
            }`}
          >
            p.{check.source_page}
            <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </button>

        {renderMobileExpanded && isSelected && isUnlocked && (
          <div className="border-t border-[#EFE8DC] bg-[#FAF7F0]/70 px-3 py-2.5 lg:hidden">
            {renderMobileExpanded(check)}
          </div>
        )}
      </div>
    );
  };

  const renderPassedRow = (check: AuditCheckResult) => {
    const isSelected = activeRuleId === check.rule_id;
    return (
      <div
        key={check.rule_id}
        ref={(el) => {
          rowRefs.current[check.rule_id] = el;
        }}
      >
        <button
          type="button"
          disabled={!isUnlocked}
          onClick={() => onSelectCheck(check)}
          aria-pressed={isSelected}
          className={`group w-full text-left px-4 py-2 flex items-center justify-between gap-2 transition-colors ${
            isSelected
              ? "bg-[#EBF5EF]/80 shadow-[inset_3px_0_0_#1B4332]"
              : "hover:bg-[#FAF7F0]"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-2 w-2 rounded-full bg-[#1B4332]/75 shrink-0" aria-hidden="true" />
            <span
              className={`text-xs truncate ${
                isSelected ? "font-semibold text-[#111312]" : "font-medium text-[#454746]"
              }`}
            >
              {check.title}
            </span>
          </div>
          <span
            className={`text-[11px] tabular-nums-ui shrink-0 ${
              isSelected ? "font-semibold text-[#1B4332]" : "text-[#8C877C]"
            }`}
          >
            p.{check.source_page}
          </span>
        </button>

        {renderMobileExpanded && isSelected && isUnlocked && (
          <div className="border-t border-[#EFE8DC] bg-[#FAF7F0]/70 px-3 py-2.5 lg:hidden">
            {renderMobileExpanded(check)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] shadow-2xs">
      <div
        className={`relative flex-1 min-h-0 custom-scrollbar ${
          isUnlocked ? "overflow-y-auto" : "overflow-hidden"
        }`}
      >
        <div
          aria-hidden={!isUnlocked}
          className={`transition ${
            !isUnlocked ? "blur-[6px] select-none pointer-events-none opacity-65" : ""
          }`}
        >
          {/* Section 1: BLOCKERS (Expanded, High Contrast) */}
          {blockers.length > 0 && (
            <section aria-label="Blockers">
              <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#F2CACA] bg-[#FDF2F2]/95 px-4 py-2 backdrop-blur-xs">
                <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#B93829] tabular-nums-ui">
                  <span className="h-2 w-2 rounded-full bg-[#B93829]" />
                  Blockers ({blockers.length})
                </span>
                <span className="text-[10px] font-medium text-[#B93829]/80">
                  Must resolve before bidding
                </span>
              </header>
              <div className="divide-y divide-[#EFE8DC] border-b border-[#E2DACB]">
                {blockers.map((c) => renderIssueRow(c))}
              </div>
            </section>
          )}

          {/* Section 2: NEEDS REVIEW (Expanded, Amber Contrast) */}
          {reviews.length > 0 && (
            <section aria-label="Needs Review">
              <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#F0D19B] bg-[#FEF6E7]/95 px-4 py-2 backdrop-blur-xs">
                <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#B45309] tabular-nums-ui">
                  <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                  Needs Review ({reviews.length})
                </span>
                <span className="text-[10px] font-medium text-[#B45309]/80">
                  Confirm or prepare draft
                </span>
              </header>
              <div className="divide-y divide-[#EFE8DC] border-b border-[#E2DACB]">
                {reviews.map((c) => renderIssueRow(c))}
              </div>
            </section>
          )}

          {/* Section 3: PASSED (Quieter single-line rows with Hide / Show collapse toggle) */}
          {passed.length > 0 && (
            <section aria-label="Passed Checks">
              <header className="flex items-center justify-between border-b border-[#EFE8DC] bg-[#FAF7F0] px-4 py-2">
                <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#1B4332] tabular-nums-ui">
                  <span className="h-2 w-2 rounded-full bg-[#1B4332]" />
                  Passed ({passed.length})
                </span>
                <button
                  type="button"
                  disabled={!isUnlocked}
                  aria-expanded={passedExpanded}
                  onClick={() => setPassedExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312] transition"
                >
                  <span>{passedExpanded ? "Hide" : "Show"}</span>
                  {passedExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </header>
              {passedExpanded && (
                <div className="divide-y divide-[#F3EFE6] bg-[#FDFBF7]/60">
                  {passed.map((c) => renderPassedRow(c))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Centered Paywall Overlay When Bid Is Locked */}
        {!isUnlocked && (
          <div className="absolute inset-0 z-20 flex items-start lg:items-center justify-center bg-[#FAF7F0]/60 backdrop-blur-[2px] px-3 pt-4 pb-20 sm:px-5 lg:py-5 overflow-y-auto">
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] shadow-2xl">
              <div className="flex items-center justify-between gap-2 bg-[#202422] px-4 py-3 text-[#FAF7F0]">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Lock className="h-3.5 w-3.5 text-[#95D5B2]" />
                  <span>Bid Audit Ready · Unlock Required</span>
                </div>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] tabular-nums-ui font-medium text-[#D4CBB9]">
                  {tender.gem_bid_number}
                </span>
              </div>

              <div className="p-4 sm:p-5 space-y-3.5">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#111312]">
                    Unlock Full Audit &amp; Free Packet
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A574F] tabular-nums-ui">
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
                  </p>
                </div>

                <ul className="space-y-1 text-xs text-[#2C2E2B]">
                  {[
                    "Grouped Blocker & Review list + EN / ಕನ್ನಡ / हिंदी guidance",
                    "Exact bid page jumps & plain-English Vault comparison",
                    "Permanent bid unlock + free PDF packet assembly",
                  ].map((line) => (
                    <li key={line} className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#1B4332] shrink-0" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <div className="grid grid-cols-2 gap-2 tabular-nums-ui">
                  <button
                    type="button"
                    disabled={!canUnlockBids}
                    onClick={() => setUnlockTier("bid_299")}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      unlockTier === "bid_299"
                        ? "border-[#1B4332] bg-[#EBF5EF] ring-1 ring-[#1B4332]/30"
                        : "border-[#E2DACB] bg-[#FAF7F0] hover:border-[#5A574F]"
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#111312]">₹299 · This Bid</div>
                    <div className="mt-0.5 text-[10px] text-[#5A574F]">
                      Unlocked forever + Free packet
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!canUnlockBids}
                    onClick={() => setUnlockTier("pro_1999")}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      unlockTier === "pro_1999"
                        ? "border-[#1B4332] bg-[#EBF5EF] ring-1 ring-[#1B4332]/30"
                        : "border-[#E2DACB] bg-[#FAF7F0] hover:border-[#5A574F]"
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#111312]">₹1,999 / mo · Pro</div>
                    <div className="mt-0.5 text-[10px] text-[#5A574F]">
                      All bids &amp; packets unlocked
                    </div>
                  </button>
                </div>

                {canUnlockBids ? (
                  <button
                    type="button"
                    disabled={unlocking}
                    onClick={handlePayToUnlock}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shadow-sm disabled:opacity-65"
                  >
                    {unlocking ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-[#95D5B2]" />
                        Confirming UPI payment...
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5 text-[#95D5B2]" />
                        Pay {unlockTier === "bid_299" ? "₹299" : "₹1,999"} (UPI) &amp; Unlock Bid
                      </>
                    )}
                  </button>
                ) : (
                  <div className="rounded-xl border border-[#F0D19B] bg-[#FEF6E7] px-3 py-2 text-center text-[11px] font-medium text-[#B45309]">
                    Bid unlocks require Company Owner, Admin, or Finance Guard permission.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
