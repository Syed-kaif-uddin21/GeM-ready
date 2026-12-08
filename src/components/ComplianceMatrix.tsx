"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Lock,
  Loader2,
  SearchX,
  Unlock,
} from "lucide-react";
import {
  AuditCheckResult,
  AuditReport,
  OverallVerdict,
  TenderSpec,
} from "@/lib/types";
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
  searchQuery: string;
  onClearSearch: () => void;
  activeRuleId: string | null;
  onSelectCheck: (check: AuditCheckResult) => void;
  isUnlocked: boolean;
  canUnlockBids?: boolean;
  onUnlockBid: (tier: "bid_299" | "pro_1999") => void;
}

const SEVERITY_ORDER: Record<AuditCheckResult["status"], number> = {
  FAIL_FATAL: 0,
  VERIFY: 1,
  PASS: 2,
};

export default function ComplianceMatrix({
  tender,
  report,
  searchQuery,
  onClearSearch,
  activeRuleId,
  onSelectCheck,
  isUnlocked,
  canUnlockBids = true,
  onUnlockBid,
}: ComplianceMatrixProps) {
  const [filter, setFilter] = useState<"ALL" | "FAIL_FATAL" | "VERIFY" | "PASS">("ALL");
  const [unlockTier, setUnlockTier] = useState<"bid_299" | "pro_1999">("bid_299");
  const [unlocking, setUnlocking] = useState(false);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    };
  }, []);

  const handlePayToUnlock = () => {
    if (unlocking || !canUnlockBids) return;
    setUnlocking(true);
    if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = setTimeout(() => {
      setUnlocking(false);
      onUnlockBid(unlockTier);
    }, 650);
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Strictly sort by severity: Blockers -> Pending -> Passed
  const sortedChecks = [...report.checks].sort(
    (a, b) => SEVERITY_ORDER[a.status] - SEVERITY_ORDER[b.status]
  );

  const queryFiltered = normalizedQuery
    ? sortedChecks.filter(
        (c) =>
          c.title.toLowerCase().includes(normalizedQuery) ||
          c.category.toLowerCase().includes(normalizedQuery) ||
          c.clause_ref.toLowerCase().includes(normalizedQuery) ||
          c.quote.toLowerCase().includes(normalizedQuery) ||
          c.explanation_en.toLowerCase().includes(normalizedQuery) ||
          `p.${c.source_page}`.includes(normalizedQuery) ||
          `page ${c.source_page}`.includes(normalizedQuery)
      )
    : sortedChecks;

  const visibleChecks = queryFiltered.filter((c) =>
    filter === "ALL" ? true : c.status === filter
  );

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] shadow-2xs">
      {/* Compact Filter Pill Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DC] bg-[#FDFBF7] px-3.5 py-2.5 shrink-0 ${
          !isUnlocked ? "blur-[4px] select-none pointer-events-none opacity-65" : ""
        }`}
      >
        <div
          className="inline-flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter compliance checks"
        >
          {[
            { key: "ALL", label: `All ${report.checks.length}`, dot: null },
            {
              key: "FAIL_FATAL",
              label: `Blockers ${report.fail_count}`,
              dot: report.fail_count > 0 ? "bg-[#B93829]" : null,
            },
            {
              key: "VERIFY",
              label: `Pending ${report.verify_count}`,
              dot: report.verify_count > 0 ? "bg-[#D97706]" : null,
            },
            { key: "PASS", label: `Passed ${report.pass_count}`, dot: null },
          ].map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                disabled={!isUnlocked}
                onClick={() => setFilter(tab.key as typeof filter)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs tabular-nums-ui font-semibold transition ${
                  active
                    ? "bg-[#1B4332] text-[#FAF7F0] shadow-2xs"
                    : "border border-[#E2DACB] bg-[#FAF7F0] text-[#5A574F] hover:border-[#1B4332]/40 hover:text-[#111312]"
                }`}
              >
                {tab.dot && (
                  <span className={`h-2 w-2 rounded-full shrink-0 ${tab.dot}`} aria-hidden="true" />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>

        {normalizedQuery && (
          <button
            type="button"
            onClick={onClearSearch}
            className="inline-flex items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-2.5 py-1 text-[11px] font-medium text-[#5A574F] hover:text-[#111312]"
          >
            <SearchX className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      {/* Scrollable Hairline Table (or Paywall Blur Overlay when locked) */}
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
          {visibleChecks.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5A574F]">
              No compliance checks match your current filter.
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead className="sr-only">
                <tr>
                  <th>Status</th>
                  <th>Requirement &amp; Clause</th>
                  <th>Page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8DC]">
                {visibleChecks.map((check) => {
                  const isSelected = activeRuleId === check.rule_id;
                  const dotColor =
                    check.status === "FAIL_FATAL"
                      ? "bg-[#B93829]"
                      : check.status === "VERIFY"
                      ? "bg-[#D97706]"
                      : "bg-[#1B4332]";

                  return (
                    <tr
                      key={check.rule_id}
                      onClick={() => onSelectCheck(check)}
                      tabIndex={isUnlocked ? 0 : -1}
                      onKeyDown={(e) => {
                        if (isUnlocked && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          onSelectCheck(check);
                        }
                      }}
                      aria-selected={isSelected}
                      className={`group cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-[#EBF5EF]/75 shadow-[inset_3px_0_0_#1B4332]"
                          : "hover:bg-[#FAF7F0]"
                      }`}
                    >
                      <td className="w-8 pl-4 pr-1 py-3 align-middle">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full ${dotColor}`}
                          title={
                            check.status === "FAIL_FATAL"
                              ? "Blocker"
                              : check.status === "VERIFY"
                              ? "Pending verification"
                              : "Passed"
                          }
                        />
                      </td>

                      <td className="py-3 pr-2 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[13px] leading-snug ${
                              isSelected
                                ? "font-bold text-[#111312]"
                                : "font-semibold text-[#111312]"
                            }`}
                          >
                            {check.title}
                          </span>
                          {check.is_atc_override && (
                            <span className="rounded bg-[#FDF2F2] border border-[#F2CACA] px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#B93829]">
                              ATC
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5A574F] tabular-nums-ui">
                          {check.category} · {check.clause_ref}
                        </div>
                      </td>

                      <td className="py-3 pl-2 pr-3.5 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] tabular-nums-ui font-medium transition ${
                              isSelected
                                ? "border-[#B7DFC7] bg-[#FDFBF7] text-[#1B4332]"
                                : "border-[#E2DACB] bg-[#FAF7F0] text-[#454746]"
                            }`}
                          >
                            p.{check.source_page}
                          </span>
                          <ChevronRight
                            className={`h-3.5 w-3.5 transition ${
                              isSelected
                                ? "text-[#1B4332] translate-x-0.5"
                                : "text-[#8C877C] group-hover:text-[#111312]"
                            }`}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
                      {report.verify_count} pending
                    </strong>{" "}
                    across {tender.total_pages} pages. Unlock once to inspect every clause, compare
                    with Vault, and assemble your packet for free.
                  </p>
                </div>

                <ul className="space-y-1 text-xs text-[#2C2E2B]">
                  {[
                    "Every requirement table + EN / ಕನ್ನಡ / हिंदी guidance",
                    "Exact bid page jumps & Vault comparison details",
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
