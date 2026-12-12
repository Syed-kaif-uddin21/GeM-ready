"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronsUpDown,
  FileText,
  Info,
  Lock,
  PanelRightClose,
  Unlock,
} from "lucide-react";
import { AuditReport, Language, TenderSpec } from "@/lib/types";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { diffDaysISO, formatDisplayDate } from "@/lib/rulesEngine";
import { tr, translateClosingLabel } from "@/lib/i18n";
import type { TenderSummaryOption } from "./ComplianceMatrix";

/** Formats remaining bid days concisely (e.g., "Closes in 31d"). */
export function closingLabel(days: number, short = true, lang: Language = "en"): string {
  return translateClosingLabel(days, lang, short);
}

interface BidSelectorPillProps {
  tender: TenderSpec | null;
  tenderOptions: TenderSummaryOption[];
  onSelectTender: (id: string) => void;
  onNewBid?: () => void;
  report: AuditReport | null;
  lang?: Language;
}

/** Consolidated header Bid Selector placed right beside the GeM-Ready wordmark. */
export function BidSelectorPill({
  tender,
  tenderOptions,
  onSelectTender,
  onNewBid,
  report,
  lang = "en",
}: BidSelectorPillProps) {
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

  if (!tender || !report || tenderOptions.length === 0) {
    return (
      <button
        type="button"
        onClick={onNewBid}
        className="inline-flex items-center gap-2 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3 py-1.5 text-xs font-semibold text-[#5A574F] hover:border-[#1B4332]/60 hover:text-[#111312] transition"
      >
        <span className="h-2 w-2 rounded-full bg-[#C7BDA9] shrink-0" />
        <span>{tr(lang, "no_active_bid")}</span>
      </button>
    );
  }

  const activeBuyerShort =
    tender.buyer_name.match(/\(([A-Za-z.&]{2,8})\)/)?.[1]?.toUpperCase() ??
    tender.buyer_name.split("(")[0].trim();

  const daysUntilBidEnd = diffDaysISO(REFERENCE_TODAY, tender.bid_end_date);
  const verdictDot =
    report.overall_verdict === "NO_GO"
      ? "bg-[#B93829]"
      : report.overall_verdict === "CONDITIONAL"
      ? "bg-[#D97706]"
      : "bg-[#1B4332]";

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <div ref={switcherRef} className="relative min-w-0">
        <button
          type="button"
          onClick={() => {
            setSwitcherOpen((o) => !o);
            setInfoOpen(false);
          }}
          aria-expanded={switcherOpen}
          aria-haspopup="listbox"
          className="inline-flex items-center gap-2 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3 py-1.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332]/60 transition tabular-nums-ui max-w-full"
        >
          <span className={`h-2 w-2 rounded-full shrink-0 ${verdictDot}`} />
          <span className="truncate">
            {activeBuyerShort} · {tender.gem_bid_number}
            <span className="hidden sm:inline text-[#5A574F] font-medium">
              {" "}
              · {closingLabel(daysUntilBidEnd, true, lang)}
            </span>
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 text-[#5A574F] shrink-0" />
        </button>

        {switcherOpen && (
          <div
            role="listbox"
            aria-label="Switch active tender"
            className="absolute left-0 mt-1.5 z-50 w-[300px] sm:w-[360px] rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-1.5 shadow-xl"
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
                            {tr(lang, "unlocked_pill")}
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
                      {opt.buyer_short} · {closingLabel(opt.days_left, true, lang)}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${optBadge}`}
                  >
                    {opt.verdict === "NO_GO"
                      ? tr(lang, "verdict_no_go")
                      : opt.verdict === "CONDITIONAL"
                      ? tr(lang, "verdict_review_short")
                      : tr(lang, "verdict_go")}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Quiet Bid Overview Popover */}
      <div ref={infoRef} className="relative hidden sm:block">
        <button
          type="button"
          onClick={() => {
            setInfoOpen((o) => !o);
            setSwitcherOpen(false);
          }}
          aria-expanded={infoOpen}
          aria-label="Bid details"
          title="Bid title, estimated value, and cert cutoff"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FDFBF7] text-[#5A574F] hover:border-[#1B4332]/50 hover:text-[#111312] transition"
        >
          <Info className="h-3.5 w-3.5" />
        </button>
        {infoOpen && (
          <div className="absolute left-0 mt-1.5 z-50 w-80 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-3.5 shadow-xl space-y-2 text-xs">
            <div className="font-display text-sm font-semibold text-[#111312] leading-snug">
              {tender.title}
            </div>
            <div className="text-[11px] text-[#5A574F]">{tender.buyer_name}</div>
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#EFE8DC] text-[11px] tabular-nums-ui">
              <div>
                <span className="text-[#5A574F] block">{tr(lang, "est_value")}</span>
                <strong className="text-[#111312]">
                  {tender.estimated_value_lakhs > 0
                    ? `₹${tender.estimated_value_lakhs.toFixed(2)}L`
                    : tr(lang, "not_stated")}
                </strong>
              </div>
              <div>
                <span className="text-[#5A574F] block">{tr(lang, "cert_cutoff")}</span>
                <strong className="text-[#111312]">
                  {formatDisplayDate(report.required_cert_valid_until)}
                </strong>
              </div>
            </div>
            <div className="text-[11px] text-[#5A574F] border-t border-[#EFE8DC] pt-1.5">
              {tender.source === "pdf"
                ? `${tender.file_name} (${tender.total_pages} pp)`
                : tr(lang, "sample_tender_pp", { n: tender.total_pages })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface AuditSummaryBarProps {
  tender: TenderSpec;
  report: AuditReport;
  lang?: Language;
  isUnlocked: boolean;
  pdfDrawerOpen: boolean;
  onTogglePdfDrawer: () => void;
}

/**
 * Slim verdict & proportional progress strip directly beneath the global header.
 * Uses a neutral `Source PDF` toggle on the right instead of a competing red CTA.
 */
export default function AuditSummaryBar({
  tender,
  report,
  lang = "en",
  isUnlocked,
  pdfDrawerOpen,
  onTogglePdfDrawer,
}: AuditSummaryBarProps) {
  const verdictMeta =
    report.overall_verdict === "NO_GO"
      ? {
          badge: tr(lang, "verdict_no_go"),
          badgeCls: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
          dot: "bg-[#B93829]",
        }
      : report.overall_verdict === "CONDITIONAL"
      ? {
          badge: tr(lang, "verdict_conditional"),
          badgeCls: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
          dot: "bg-[#D97706]",
        }
      : {
          badge: tr(lang, "verdict_go"),
          badgeCls: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
          dot: "bg-[#1B4332]",
        };

  const countParts: string[] = [];
  if (report.fail_count > 0) {
    countParts.push(
      tr(lang, report.fail_count === 1 ? "blocker_one" : "blocker_many", {
        n: report.fail_count,
      })
    );
  }
  if (report.verify_count > 0) {
    countParts.push(tr(lang, "need_review_count", { n: report.verify_count }));
  }
  if (report.pass_count > 0) {
    countParts.push(tr(lang, "passed_count", { n: report.pass_count }));
  }
  if (countParts.length === 0) {
    countParts.push(tr(lang, "checks_count", { n: report.checks.length }));
  }

  const totalChecks = report.checks.length || 1;
  const failPct = (report.fail_count / totalChecks) * 100;
  const verifyPct = (report.verify_count / totalChecks) * 100;
  const passPct = (report.pass_count / totalChecks) * 100;

  return (
    <div className="sticky top-0 z-30 lg:static mb-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4 rounded-2xl border border-[#E2DACB] bg-[#FDFBF7]/95 backdrop-blur-xs px-3 sm:px-4 py-2 sm:py-2.5 shadow-2xs shrink-0">
      {/* Left: Verdict Pill + Plain Counts */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 sm:flex-initial tabular-nums-ui">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 sm:px-2.5 py-0.5 text-[10px] sm:text-[11px] font-bold tracking-wide shrink-0 ${verdictMeta.badgeCls}`}
        >
          <span className={`h-2 w-2 rounded-full ${verdictMeta.dot}`} />
          {verdictMeta.badge}
        </span>
        <span className="text-[11px] sm:text-xs font-semibold text-[#111312] truncate">
          {countParts.join(" · ")}
        </span>
      </div>

      {/* Center: Thin Segmented Proportional Bar (Red / Amber / Forest Green) */}
      <div
        className="hidden md:flex h-1.5 flex-1 max-w-xs overflow-hidden rounded-full bg-[#EFE8DC]"
        role="progressbar"
        aria-valuenow={report.pass_count}
        aria-valuemin={0}
        aria-valuemax={report.checks.length}
        aria-label={`Audit summary: ${countParts.join(", ")}`}
      >
        {failPct > 0 && (
          <div
            className="bg-[#B93829] transition-all duration-300"
            style={{ width: `${failPct}%` }}
            title={`${report.fail_count} Blockers`}
          />
        )}
        {verifyPct > 0 && (
          <div
            className="bg-[#D97706] transition-all duration-300"
            style={{ width: `${verifyPct}%` }}
            title={`${report.verify_count} Need Review`}
          />
        )}
        {passPct > 0 && (
          <div
            className="bg-[#1B4332] transition-all duration-300"
            style={{ width: `${passPct}%` }}
            title={`${report.pass_count} Passed`}
          />
        )}
      </div>

      {/* Right: Neutral Secondary Button to Toggle Slide-Over Source PDF Drawer */}
      <button
        type="button"
        disabled={!isUnlocked}
        aria-pressed={pdfDrawerOpen}
        onClick={onTogglePdfDrawer}
        title={
          !isUnlocked
            ? "Unlock this bid audit first to inspect source PDF pages"
            : pdfDrawerOpen
            ? "Close Source PDF drawer"
            : "Open full-height Source PDF viewer"
        }
        className={`inline-flex min-h-[32px] sm:min-h-[34px] items-center gap-1.5 rounded-full border px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs tabular-nums-ui font-semibold transition shrink-0 ${
          !isUnlocked
            ? "border-[#E2DACB] bg-[#FAF7F0] text-[#8C877C] cursor-not-allowed"
            : pdfDrawerOpen
            ? "border-[#1B4332] bg-[#EBF5EF] text-[#1B4332]"
            : "border-[#D7CEBC] bg-[#FAF7F0] text-[#2C2E2B] hover:border-[#1B4332]/60 hover:text-[#111312]"
        }`}
      >
        {pdfDrawerOpen ? (
          <>
            <PanelRightClose className="h-3.5 w-3.5" />
            <span>{tr(lang, "close_pdf_btn")}</span>
          </>
        ) : (
          <>
            <FileText className="h-3.5 w-3.5 text-[#5A574F]" />
            <span>{tr(lang, "source_pdf_btn", { n: tender.total_pages })}</span>
          </>
        )}
      </button>
    </div>
  );
}
