"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronsUpDown,
  Clock,
  Info,
  Lock,
  PackageCheck,
  Unlock,
} from "lucide-react";
import { AuditReport, TenderSpec } from "@/lib/types";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { diffDaysISO, formatDisplayDate } from "@/lib/rulesEngine";
import type { TenderSummaryOption } from "./ComplianceMatrix";

/** Formats remaining bid days succinctly for the top summary strip. */
export function closingLabel(days: number, short = false): string {
  if (!Number.isFinite(days)) return "closing date not found";
  if (days < 0) return short ? `Closed ${-days}d ago` : `Closed ${-days}d ago`;
  if (days === 0) return "Closes today";
  return short ? `Closes in ${days}d` : `Closes in ${days} days`;
}

interface AuditSummaryBarProps {
  tender: TenderSpec;
  tenderOptions: TenderSummaryOption[];
  onSelectTender: (id: string) => void;
  report: AuditReport;
  isUnlocked: boolean;
  canUnlockBids: boolean;
  onUnlockClick: () => void;
  onResolvePrimaryBlocker: () => void;
  onOpenPacketBuilder: () => void;
}

export default function AuditSummaryBar({
  tender,
  tenderOptions,
  onSelectTender,
  report,
  isUnlocked,
  canUnlockBids,
  onUnlockClick,
  onResolvePrimaryBlocker,
  onOpenPacketBuilder,
}: AuditSummaryBarProps) {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const infoRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!switcherOpen && !infoOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
      if (infoRef.current && !infoRef.current.contains(e.target as Node)) {
        setInfoOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSwitcherOpen(false);
        setInfoOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [switcherOpen, infoOpen]);

  const activeBuyerShort =
    tender.buyer_name.match(/\(([A-Za-z.&]{2,8})\)/)?.[1]?.toUpperCase() ??
    tender.buyer_name.split("(")[0].trim();

  const daysUntilBidEnd = diffDaysISO(REFERENCE_TODAY, tender.bid_end_date);
  const deadlineTone =
    !Number.isFinite(daysUntilBidEnd) || daysUntilBidEnd <= 14
      ? "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]"
      : daysUntilBidEnd <= 30
      ? "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]"
      : "border-[#D7CEBC] bg-[#FAF7F0] text-[#2C2E2B]";

  const verdictDot =
    report.overall_verdict === "NO_GO"
      ? "bg-[#B93829]"
      : report.overall_verdict === "CONDITIONAL"
      ? "bg-[#D97706]"
      : "bg-[#1B4332]";

  const verdictShort =
    report.overall_verdict === "NO_GO"
      ? "NO-GO"
      : report.overall_verdict === "CONDITIONAL"
      ? "PENDING"
      : "GO";

  const totalChecks = report.checks.length || 1;
  const passPct = (report.pass_count / totalChecks) * 100;
  const verifyPct = (report.verify_count / totalChecks) * 100;
  const failPct = (report.fail_count / totalChecks) * 100;

  return (
    <div className="mb-3 rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] px-3.5 sm:px-4 py-2.5 shadow-2xs shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Bid Switcher Pill + Closing Pill + Quiet Metadata Popover */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div ref={switcherRef} className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((o) => !o)}
              aria-expanded={switcherOpen}
              aria-haspopup="listbox"
              className="inline-flex items-center gap-2 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332]/60 transition tabular-nums-ui max-w-full"
            >
              <span className={`h-2 w-2 rounded-full shrink-0 ${verdictDot}`} />
              <span className="truncate">
                {tender.gem_bid_number} · {activeBuyerShort} · {verdictShort}
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 text-[#5A574F] shrink-0" />
            </button>

            {switcherOpen && (
              <div
                role="listbox"
                aria-label="Switch active tender"
                className="absolute left-0 mt-1.5 z-40 w-[300px] sm:w-[350px] rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-1.5 shadow-xl"
              >
                {tenderOptions.map((opt) => {
                  const selected = opt.id === tender.id;
                  const optBadge =
                    opt.verdict === "GO"
                      ? "bg-[#EBF5EF] text-[#1B4332] border-[#B7DFC7]"
                      : opt.verdict === "NO_GO"
                      ? "bg-[#FDF2F2] text-[#B93829] border-[#F2CACA]"
                      : "bg-[#FEF6E7] text-[#B45309] border-[#F0D19B]";
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onSelectTender(opt.id);
                        setSwitcherOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition ${
                        selected
                          ? "bg-[#EFE8DC] text-[#111312]"
                          : "hover:bg-[#FAF7F0] text-[#2C2E2B]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold text-[#111312] tabular-nums-ui">
                          {selected && <Check className="h-3.5 w-3.5 text-[#1B4332] shrink-0" />}
                          <span className="truncate">{opt.gem_bid_number}</span>
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                              opt.is_unlocked
                                ? "bg-[#EBF5EF] text-[#1B4332]"
                                : "bg-[#EFE8DC] text-[#5A574F]"
                            }`}
                          >
                            {opt.is_unlocked ? (
                              <>
                                <Unlock className="h-2.5 w-2.5" />
                                Unlocked
                              </>
                            ) : (
                              <>
                                <Lock className="h-2.5 w-2.5" />
                                ₹299
                              </>
                            )}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5A574F] tabular-nums-ui truncate">
                          {opt.from_pdf ? "PDF upload · " : "Sample · "}
                          {opt.buyer_short} · {closingLabel(opt.days_left, true)}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${optBadge}`}
                      >
                        {opt.verdict === "NO_GO"
                          ? "NO-GO"
                          : opt.verdict === "CONDITIONAL"
                          ? "PENDING"
                          : "GO"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <span
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums-ui ${deadlineTone}`}
          >
            <Clock className="h-3 w-3 shrink-0" />
            {closingLabel(daysUntilBidEnd)}
          </span>

          {/* Quiet Info Popover for full Tender Title / Est Value / Cert Cutoff */}
          <div ref={infoRef} className="relative">
            <button
              type="button"
              onClick={() => setInfoOpen((o) => !o)}
              aria-expanded={infoOpen}
              aria-label="Bid details"
              title="View full bid title, estimated value, and cert cutoff"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E2DACB] bg-[#FAF7F0] text-[#5A574F] hover:border-[#1B4332]/50 hover:text-[#111312] transition"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            {infoOpen && (
              <div className="absolute left-0 mt-1.5 z-40 w-80 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-3.5 shadow-xl space-y-2 text-xs">
                <div className="font-display text-sm font-semibold text-[#111312] leading-snug">
                  {tender.title}
                </div>
                <div className="text-[11px] text-[#5A574F]">{tender.buyer_name}</div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#EFE8DC] text-[11px] tabular-nums-ui">
                  <div>
                    <span className="text-[#5A574F] block">Est. Value</span>
                    <strong className="text-[#111312]">
                      {tender.estimated_value_lakhs > 0
                        ? `₹${tender.estimated_value_lakhs.toFixed(2)}L`
                        : "Not stated"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#5A574F] block">Cert Cutoff</span>
                    <strong className="text-[#111312]">
                      {formatDisplayDate(report.required_cert_valid_until)}
                    </strong>
                  </div>
                </div>
                <div className="text-[11px] text-[#5A574F] border-t border-[#EFE8DC] pt-1.5">
                  {tender.source === "pdf"
                    ? `${tender.file_name} (${tender.total_pages} pp)`
                    : `Sample tender · ${tender.total_pages} pp`}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center: Compact Readiness Bar */}
        <div className="hidden md:flex flex-1 max-w-md flex-col gap-1 px-2">
          <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums-ui">
            <span className="font-semibold text-[#111312]">
              {report.pass_count} of {report.checks.length} passed ·{" "}
              <span className={report.fail_count > 0 ? "text-[#B93829]" : "text-[#5A574F]"}>
                {report.fail_count} blocker{report.fail_count === 1 ? "" : "s"}
              </span>{" "}
              ·{" "}
              <span className={report.verify_count > 0 ? "text-[#B45309]" : "text-[#5A574F]"}>
                {report.verify_count} pending
              </span>
            </span>
            <span className="font-semibold text-[#5A574F]">{Math.round(passPct)}% ready</span>
          </div>
          <div
            className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#E5DDD0]"
            role="progressbar"
            aria-valuenow={Math.round(passPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Audit readiness progress"
          >
            <div className="bg-[#1B4332] transition-all duration-300" style={{ width: `${passPct}%` }} />
            <div className="bg-[#D97706] transition-all duration-300" style={{ width: `${verifyPct}%` }} />
            <div className="bg-[#B93829] transition-all duration-300" style={{ width: `${failPct}%` }} />
          </div>
        </div>

        {/* Right: Single Primary Action Pill */}
        <div className="hidden lg:flex items-center shrink-0">
          {!isUnlocked ? (
            <button
              type="button"
              disabled={!canUnlockBids}
              title={!canUnlockBids ? "Ask your Company Owner or Admin to unlock" : undefined}
              onClick={onUnlockClick}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5 text-[#95D5B2]" />
              Unlock Audit · ₹299
            </button>
          ) : report.fail_count > 0 ? (
            <button
              type="button"
              onClick={onResolvePrimaryBlocker}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#B93829] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#9B2C2C] transition"
            >
              Resolve {report.fail_count} blocker{report.fail_count > 1 ? "s" : ""}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenPacketBuilder}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
            >
              <PackageCheck className="h-3.5 w-3.5" />
              Assemble Free Packet
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
