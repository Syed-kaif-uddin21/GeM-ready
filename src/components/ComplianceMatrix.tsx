"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  ArrowUpRight,
  ShieldAlert,
  ArrowRight,
  PackageCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  HelpCircle,
  ChevronsUpDown,
  Check,
  SearchX,
  Lock,
  Loader2,
  Unlock,
} from "lucide-react";
import {
  AuditCheckResult,
  AuditReport,
  CompanyProfile,
  Language,
  OverallVerdict,
  TenderSpec,
} from "@/lib/types";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { diffDaysISO, formatDisplayDate } from "@/lib/rulesEngine";
import { representationDeadline, representationDraft } from "@/lib/atcReview";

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

/** "Closes in 9d", "Closed 3d ago" or "closing date not found". */
export function closingLabel(days: number, short = false): string {
  if (!Number.isFinite(days)) return "closing date not found";
  if (days < 0) return short ? `Closed ${-days}d ago` : `Bid closed ${-days} days ago`;
  if (days === 0) return short ? "Closes today" : "Bid closes today";
  return short ? `Closes in ${days}d` : `Bid closes in ${days} days`;
}

interface ComplianceMatrixProps {
  tender: TenderSpec;
  tenderOptions: TenderSummaryOption[];
  onSelectTender: (id: string) => void;
  report: AuditReport;
  lang: Language;
  searchQuery: string;
  onClearSearch: () => void;
  activeRuleId: string | null;
  onJumpToClause: (check: AuditCheckResult) => void;
  onQuickFix: (action: NonNullable<AuditCheckResult["fix_action"]>) => void;
  onOpenPacketBuilder: () => void;
  isUnlocked: boolean;
  onUnlockBid: (tier: "bid_299" | "pro_1999") => void;
  /** The seller, to sign a representation draft. */
  company?: CompanyProfile;
}

const SEVERITY_ORDER: Record<AuditCheckResult["status"], number> = {
  FAIL_FATAL: 0,
  VERIFY: 1,
  PASS: 2,
};

export default function ComplianceMatrix({
  tender,
  tenderOptions,
  onSelectTender,
  report,
  lang,
  searchQuery,
  onClearSearch,
  activeRuleId,
  onJumpToClause,
  onQuickFix,
  onOpenPacketBuilder,
  isUnlocked,
  onUnlockBid,
  company,
}: ComplianceMatrixProps) {
  const [draftOpen, setDraftOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const atcFlags = tender.atc_review?.flags ?? [];
  const atcConflicts = tender.atc_review?.conflicts ?? [];
  const representationText = tender.atc_review && (atcFlags.length || atcConflicts.length)
    ? representationDraft({
        review: tender.atc_review,
        bidNumber: tender.gem_bid_number,
        title: tender.title,
        sellerName: company?.legal_name,
        signatory: company?.signatory_name,
        designation: company?.signatory_designation,
      })
    : "";
  useEffect(() => {
    setDraftOpen(false);
    setCopied(false);
  }, [tender.id]);
  const [filter, setFilter] = useState<"ALL" | "FAIL_FATAL" | "VERIFY" | "PASS">(
    "ALL"
  );
  const [passedExpanded, setPassedExpanded] = useState(false);
  const [expandedWhy, setExpandedWhy] = useState<Record<string, boolean>>({});
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [unlockTier, setUnlockTier] = useState<"bid_299" | "pro_1999">("bid_299");
  const [unlocking, setUnlocking] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  useEffect(() => {
    if (!switcherOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSwitcherOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [switcherOpen]);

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

  const shouldCollapsePassed = filter === "ALL" && !normalizedQuery;
  const primaryChecks = shouldCollapsePassed
    ? visibleChecks.filter((c) => c.status !== "PASS")
    : visibleChecks;
  const collapsedPassedChecks = shouldCollapsePassed
    ? visibleChecks.filter((c) => c.status === "PASS")
    : [];

  const daysUntilBidEnd = diffDaysISO(REFERENCE_TODAY, tender.bid_end_date);
  const deadlineTone =
    !Number.isFinite(daysUntilBidEnd) || daysUntilBidEnd <= 14
      ? {
          pill: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
          dot: "bg-[#B93829]",
        }
      : daysUntilBidEnd <= 30
      ? {
          pill: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
          dot: "bg-[#D97706]",
        }
      : {
          pill: "border-[#D7CEBC] bg-[#EFE8DC]/70 text-[#2C2E2B]",
          dot: "bg-[#5A574F]",
        };

  const totalChecks = report.checks.length || 1;
  const passPct = (report.pass_count / totalChecks) * 100;
  const verifyPct = (report.verify_count / totalChecks) * 100;
  const failPct = (report.fail_count / totalChecks) * 100;

  const getExplanation = (c: AuditCheckResult) => {
    if (lang === "kn") return c.explanation_kn;
    if (lang === "hi") return c.explanation_hi;
    return c.explanation_en;
  };

  const verdictMeta = {
    NO_GO: {
      badge: "NO-GO",
      label: `${report.fail_count} blocker${report.fail_count > 1 ? "s" : ""} remaining`,
      cls: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
      dot: "bg-[#B93829]",
    },
    CONDITIONAL: {
      badge: "CONDITIONAL",
      label: `${report.verify_count} pending item${report.verify_count > 1 ? "s" : ""}`,
      cls: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
      dot: "bg-[#D97706]",
    },
    GO: {
      badge: "GO",
      label: "All checks cleared",
      cls: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
      dot: "bg-[#1B4332]",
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

  const firstBlocker = sortedChecks.find((c) => c.status === "FAIL_FATAL");

  const handleResolvePrimaryBlocker = () => {
    if (!firstBlocker) return;
    setFilter("ALL");
    onJumpToClause(firstBlocker);
    if (firstBlocker.fix_action) {
      onQuickFix(firstBlocker.fix_action);
    } else {
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const renderCheckCard = (check: AuditCheckResult) => {
    const isSelected = activeRuleId === check.rule_id;
    const isWhyOpen = Boolean(expandedWhy[check.rule_id]);

    const statusStyles =
      check.status === "PASS"
        ? {
            card: isSelected
              ? "border-[#1B4332] ring-2 ring-[#1B4332]/15"
              : "border-[#E2DACB] hover:border-[#1B4332]/40",
            badge: "bg-[#EBF5EF] text-[#1B4332] border-[#B7DFC7]",
            quoteBorder: "border-l-[#1B4332]",
            label: "PASS",
            icon: <CheckCircle2 className="h-3.5 w-3.5 text-[#1B4332]" />,
          }
        : check.status === "FAIL_FATAL"
        ? {
            card: isSelected
              ? "border-[#B93829] ring-2 ring-[#B93829]/15"
              : "border-[#EAC6C6] hover:border-[#B93829]/55",
            badge: "bg-[#FDF2F2] text-[#B93829] border-[#F2CACA]",
            quoteBorder: "border-l-[#B93829]",
            label: "BLOCKER",
            icon: <XCircle className="h-3.5 w-3.5 text-[#B93829]" />,
          }
        : {
            card: isSelected
              ? "border-[#D97706] ring-2 ring-[#D97706]/15"
              : "border-[#E8D5B0] hover:border-[#D97706]/55",
            badge: "bg-[#FEF6E7] text-[#B45309] border-[#F0D19B]",
            quoteBorder: "border-l-[#D97706]",
            label: "PENDING",
            icon: <AlertCircle className="h-3.5 w-3.5 text-[#B45309]" />,
          };

    return (
      <article
        key={check.rule_id}
        onClick={() => onJumpToClause(check)}
        className={`cursor-pointer rounded-2xl border bg-[#FDFBF7] p-4 transition ${statusStyles.card}`}
      >
        {/* Uniform Left Grid: Status row + Quiet Source Link */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${statusStyles.badge}`}
            >
              {statusStyles.icon}
              {statusStyles.label}
            </span>
            <span className="text-[11px] font-medium text-[#5A574F]">
              {check.category}
            </span>
            {check.is_atc_override && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#F2CACA] bg-[#FDF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#B93829]">
                <ShieldAlert className="h-3 w-3" />
                ATC Override
              </span>
            )}
            <span className="rounded-full border border-[#E2DACB] bg-[#EFE8DC]/75 px-2 py-0.5 text-[10px] tabular-nums-ui font-medium text-[#334155]">
              Source: p.{check.source_page}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onJumpToClause(check);
            }}
            className="inline-flex items-center gap-1 text-xs tabular-nums-ui font-semibold text-[#1B4332] hover:underline shrink-0 whitespace-nowrap"
          >
            View p.{check.source_page} · {check.clause_ref}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Title (flush left with badges & copy) */}
        <h2 className="mt-2 font-display text-[17px] font-semibold leading-snug text-[#111312]">
          {check.title}
        </h2>

        {/* Plain-Language Guidance */}
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#2C2E2B] tabular-nums-ui">
          {getExplanation(check)}
        </p>

        {/* High-Contrast Upright Clause Quote */}
        <div
          className={`mt-2.5 rounded-r-xl border border-[#E2DACB] border-l-[3px] ${statusStyles.quoteBorder} bg-[#F5F0E6] px-3 py-2`}
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] tabular-nums-ui mb-0.5">
            Source · p.{check.source_page} ({check.clause_ref})
          </div>
          <p className="text-xs leading-relaxed text-[#1F2421]">
            &ldquo;{check.quote}&rdquo;
          </p>
        </div>

        {/* Card Actions Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE8DC]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpandedWhy((prev) => ({
                ...prev,
                [check.rule_id]: !prev[check.rule_id],
              }));
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 text-xs font-medium text-[#5A574F] hover:text-[#111312] transition"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#1B4332]" />
            {isWhyOpen ? "Hide details" : "Why this result?"}
          </button>

          {check.fix_action && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickFix(check.fix_action!);
              }}
              className="inline-flex min-h-[38px] sm:min-h-[34px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-semibold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FAF7F0] hover:border-[#1B4332] transition"
            >
              {fixButtonLabel[check.fix_action]}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Inline Plain-Language Evaluation Breakdown */}
        {isWhyOpen && (
          <div className="mt-2.5 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 text-xs tabular-nums-ui space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              <span className="font-semibold text-[#5A574F]">Condition:</span>
              <span className="text-[#111312]">
                {check.deterministic_formula}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="font-semibold text-[#5A574F]">Evaluated:</span>
              <span className="font-medium text-[#1B4332]">
                {check.evaluated_values}
              </span>
            </div>
          </div>
        )}

        {/* Buyer clauses that may break GeM's banned list, or that differ from the bid details: each one,
            and one representation (on the first card that has items) for the seller to send themselves */}
        {tender.atc_review &&
          ((check.rule_id === "RULE_ATC_BANNED_CLAUSES" && atcFlags.length > 0) ||
            (check.rule_id === "RULE_ATC_FIELD_CONFLICTS" && atcConflicts.length > 0)) && (
          <div className="mt-2.5 space-y-2" onClick={(e) => e.stopPropagation()}>
            {check.rule_id === "RULE_ATC_FIELD_CONFLICTS" && (
              <ul className="space-y-1.5">
                {atcConflicts.map((c) => (
                  <li key={c.kind} className="rounded-xl border border-[#E8D5B0] bg-[#FEF9EF] px-3 py-2 text-xs leading-relaxed">
                    <div className="font-semibold text-[#111312]">{c.label}</div>
                    <div className="mt-0.5 text-[#2C2E2B]">
                      Bid details, p.{c.bidField.page}: {c.bidField.label}: <span className="font-semibold">{c.bidField.value}</span>
                    </div>
                    <div className="mt-0.5 text-[#2C2E2B]">
                      Buyer&apos;s ATC, p.{c.atc.page}: &ldquo;{c.atc.quote}&rdquo;
                    </div>
                    <div className="mt-0.5 text-[#5A574F]">{c.note}</div>
                  </li>
                ))}
              </ul>
            )}
            {check.rule_id === "RULE_ATC_FIELD_CONFLICTS" && atcFlags.length > 0 ? (
              <p className="text-xs text-[#5A574F]">The draft representation on the banned-list card covers these too.</p>
            ) : (
            <>
            {check.rule_id === "RULE_ATC_BANNED_CLAUSES" && (
            <ul className="space-y-1.5">
              {atcFlags.map((f) => (
                <li key={f.kind} className="rounded-xl border border-[#E8D5B0] bg-[#FEF9EF] px-3 py-2 text-xs leading-relaxed">
                  <div className="font-semibold text-[#111312]">{f.label}</div>
                  <div className="mt-0.5 text-[#2C2E2B]">
                    Buyer, p.{f.page}: &ldquo;{f.quote}&rdquo;
                  </div>
                  <div className="mt-0.5 text-[#5A574F]">
                    GeM&apos;s Disclaimer item {f.rule.n}, p.{f.rule.page}: &ldquo;{f.rule.text}&rdquo;
                  </div>
                </li>
              ))}
            </ul>
            )}
            {(() => {
              const rep = tender.atc_review.representation;
              const deadline = representationDeadline(tender.bid_date, rep?.days);
              const left = deadline ? diffDaysISO(REFERENCE_TODAY, deadline) : NaN;
              const bidLeft = diffDaysISO(REFERENCE_TODAY, tender.bid_end_date);
              const text = !rep
                ? "This bid does not say how to raise a representation. Check the bid on GeM."
                : deadline
                ? left < 0
                  ? `The window for representations closed on ${formatDisplayDate(deadline)} (${rep.days} days from the bid date).`
                  : `Representation window: open until ${formatDisplayDate(deadline)}, ${left === 0 ? "today is the last day" : `${left} day${left === 1 ? "" : "s"} left`}.`
                : Number.isFinite(bidLeft) && bidLeft < 0
                ? "The bid has closed, so a representation can no longer change it."
                : "This bid gives no time limit for representations. Raise one early, well before the bid end date.";
              return (
                <p className={`text-xs font-medium ${left >= 0 ? "text-[#1B4332]" : "text-[#5A574F]"}`}>
                  {text} <span className="font-normal text-[#5A574F]">(p.{rep?.page ?? tender.atc_review.disclaimerPage})</span>
                </p>
              );
            })()}
            <button
              type="button"
              onClick={() => setDraftOpen((v) => !v)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-semibold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FAF7F0] hover:border-[#1B4332] transition"
            >
              {draftOpen ? "Hide the draft representation" : "Draft a representation to the buyer"}
            </button>
            {draftOpen && (
              <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 space-y-2">
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#1F2421]">{representationText}</pre>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(representationText).then(
                        () => setCopied(true),
                        () => setCopied(false)
                      );
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#1B4332] px-3 py-1 text-xs font-semibold text-[#FAF7F0]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : null}
                    {copied ? "Copied" : "Copy text"}
                  </button>
                  <span className="text-[11px] text-[#5A574F]">
                    Read and edit it, then paste it into the bid&apos;s Representation window on GeM yourself. GeM-Ready never sends it.
                  </span>
                </div>
              </div>
            )}
            </>
            )}
          </div>
        )}
      </article>
    );
  };

  const activeBuyerShort =
    tender.buyer_name.match(/\(([A-Za-z.&]{2,8})\)/)?.[1]?.toUpperCase() ??
    tender.buyer_name.split("(")[0].trim();

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#E2DACB] bg-[#FAF7F0]">
      {/* Bid Header: Combobox Switcher + Compact Title + Deadline Strip + Readiness Progress */}
      <div className="border-b border-[#E2DACB] bg-[#FDFBF7] px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Integrated Bid Switcher Combobox */}
          <div ref={switcherRef} className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((o) => !o)}
              aria-expanded={switcherOpen}
              aria-haspopup="listbox"
              className="inline-flex items-center gap-2 rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332]/60 transition tabular-nums-ui"
            >
              <span>
                {tender.gem_bid_number} · {activeBuyerShort}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${verdictMeta.cls}`}
              >
                {verdictMeta.badge}
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 text-[#5A574F]" />
            </button>

            {switcherOpen && (
              <div
                role="listbox"
                aria-label="Switch active tender"
                className="absolute left-0 mt-1.5 z-30 w-[300px] sm:w-[340px] rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-1.5 shadow-xl"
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
                          {selected && (
                            <Check className="h-3.5 w-3.5 text-[#1B4332] shrink-0" />
                          )}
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
                          {opt.from_pdf ? "From your PDF · " : "Demo sample · "}
                          {opt.buyer_short} · {closingLabel(opt.days_left, true)}
                          {opt.bid_end_date ? ` (${formatDisplayDate(opt.bid_end_date)})` : ""}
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

          {/* Deadline Countdown Strip */}
          <div className="flex flex-wrap items-center gap-2 tabular-nums-ui">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${deadlineTone.pill}`}
            >
              <Clock className="h-3 w-3 shrink-0" />
              {closingLabel(daysUntilBidEnd)}
              {tender.bid_end_date ? ` (${formatDisplayDate(tender.bid_end_date)})` : ""}
            </span>
          </div>
        </div>

        {/* 1-2 Line Concise Bid Title */}
        <div>
          <h1 className="font-display text-lg sm:text-[21px] font-semibold leading-snug text-[#111312] line-clamp-2">
            {tender.title}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5A574F] tabular-nums-ui">
            <span>{tender.buyer_name}</span>
            <span>·</span>
            <span>
              Est. Value:{" "}
              <strong className="font-semibold text-[#111312]">
                {tender.estimated_value_lakhs > 0
                  ? `₹${tender.estimated_value_lakhs.toFixed(2)}L`
                  : "not stated in bid"}
              </strong>
            </span>
            <span>·</span>
            <span>
              Cert Cutoff:{" "}
              <strong className="font-semibold text-[#111312]">
                {formatDisplayDate(report.required_cert_valid_until)}
              </strong>
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-[#5A574F]">
            {tender.source === "pdf" ? (
              <>
                Requirements read from{" "}
                <strong className="font-semibold text-[#111312]">{tender.file_name}</strong> (
                {tender.total_pages} pages).{" "}
                {tender.unknown_fields && tender.unknown_fields.length > 0
                  ? `${tender.unknown_fields.length} value${tender.unknown_fields.length > 1 ? "s" : ""} could not be read and ${tender.unknown_fields.length > 1 ? "are" : "is"} marked Verify.`
                  : "Every value links to the page it came from."}
                {tender.extraction_notes?.map((n) => ` ${n}`)}
              </>
            ) : (
              "Demo sample tender, made up for this prototype. Use New Bid to audit a real bid PDF."
            )}
          </p>
        </div>

        {/* Overall Readiness Signal & Progress Bar */}
        <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums-ui">
            <span className="font-semibold text-[#111312]">
              {report.pass_count} of {report.checks.length} passed ·{" "}
              <span
                className={
                  report.fail_count > 0 ? "text-[#B93829]" : "text-[#5A574F]"
                }
              >
                {report.fail_count} blocker
                {report.fail_count === 1 ? "" : "s"}
              </span>{" "}
              ·{" "}
              <span
                className={
                  report.verify_count > 0 ? "text-[#B45309]" : "text-[#5A574F]"
                }
              >
                {report.verify_count} pending
              </span>
            </span>

            <span className="text-[11px] font-medium text-[#5A574F]">
              {Math.round(passPct)}% ready
            </span>
          </div>

          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-[#E5DDD0]"
            role="progressbar"
            aria-valuenow={Math.round(passPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Audit readiness progress"
          >
            <div
              className="bg-[#1B4332] transition-all duration-300"
              style={{ width: `${passPct}%` }}
            />
            <div
              className="bg-[#D97706] transition-all duration-300"
              style={{ width: `${verifyPct}%` }}
            />
            <div
              className="bg-[#B93829] transition-all duration-300"
              style={{ width: `${failPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Scrollable Checklist Area with Sticky Filter Toolbar (or Paywall Blur Overlay when locked) */}
      <div
        ref={scrollContainerRef}
        className={`relative flex-1 min-h-0 custom-scrollbar ${
          isUnlocked ? "overflow-y-auto" : "overflow-hidden"
        }`}
      >
        {/* Sticky Filter Toolbar */}
        <div
          className={`sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DACB] bg-[#FAF7F0]/95 px-4 py-2.5 backdrop-blur-xs ${
            !isUnlocked ? "blur-[4px] select-none pointer-events-none opacity-65" : ""
          }`}
        >
          <div
            className="sand-neo-well inline-flex flex-wrap items-center gap-1 rounded-2xl p-1"
            role="group"
            aria-label="Filter compliance checks"
          >
            {[
              {
                key: "ALL",
                label: `All (${report.checks.length})`,
                hasRedDot: false,
              },
              {
                key: "FAIL_FATAL",
                label: `Blockers (${report.fail_count})`,
                hasRedDot: report.fail_count > 0,
              },
              {
                key: "VERIFY",
                label: `Pending (${report.verify_count})`,
                hasRedDot: false,
              },
              {
                key: "PASS",
                label: `Passed (${report.pass_count})`,
                hasRedDot: false,
              },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                disabled={!isUnlocked}
                onClick={() => setFilter(tab.key as typeof filter)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs tabular-nums-ui font-semibold transition ${
                  filter === tab.key
                    ? "sand-neo-pill-active"
                    : "text-[#5A574F] hover:text-[#111312]"
                }`}
              >
                {tab.hasRedDot && (
                  <span
                    className="h-2 w-2 rounded-full bg-[#B93829] shrink-0"
                    aria-hidden="true"
                  />
                )}
                {tab.label}
              </button>
            ))}
          </div>

          {normalizedQuery && (
            <button
              type="button"
              onClick={onClearSearch}
              className="inline-flex items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-2.5 py-1 text-[11px] font-medium text-[#5A574F] hover:text-[#111312]"
            >
              <SearchX className="h-3 w-3" />
              Clear &ldquo;{searchQuery}&rdquo;
            </button>
          )}
        </div>

        {/* Severity-Sorted Cards + Collapsed Passed Accordion */}
        <div
          aria-hidden={!isUnlocked}
          className={`p-3 sm:p-4 space-y-3 transition ${
            !isUnlocked
              ? "blur-[6px] select-none pointer-events-none opacity-65"
              : ""
          }`}
        >
          {primaryChecks.map((check) => renderCheckCard(check))}

          {collapsedPassedChecks.length > 0 && (
            <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] overflow-hidden">
              <button
                type="button"
                onClick={() => setPassedExpanded((v) => !v)}
                aria-expanded={passedExpanded}
                className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#FAF7F0] transition"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#1B4332] shrink-0" />
                  <span className="text-xs font-semibold text-[#111312] tabular-nums-ui">
                    Passed checks ({collapsedPassedChecks.length})
                  </span>
                  <span className="text-[11px] text-[#5A574F] hidden sm:inline">
                    — verified against Master Vault
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5A574F]">
                  {passedExpanded ? "Collapse" : "Show"}
                  {passedExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </span>
              </button>

              {passedExpanded && (
                <div className="border-t border-[#E2DACB] bg-[#FAF7F0]/60 p-3 space-y-2.5">
                  {collapsedPassedChecks.map((check) => renderCheckCard(check))}
                </div>
              )}
            </div>
          )}

          {primaryChecks.length === 0 && collapsedPassedChecks.length === 0 && (
            <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-6 text-center text-xs text-[#5A574F]">
              No compliance checks match your current filter.
            </div>
          )}
        </div>

        {/* Centered Paywall Overlay When Bid Is Locked */}
        {!isUnlocked && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#FAF7F0]/55 backdrop-blur-[2px] p-3 sm:p-5 overflow-y-auto">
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

              <div className="p-4 sm:p-5 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#111312]">
                    Unlock Full Audit &amp; Free Packet
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A574F] tabular-nums-ui">
                    Detected{" "}
                    <strong className="font-semibold text-[#B93829]">
                      {report.fail_count} blocker
                      {report.fail_count === 1 ? "" : "s"}
                    </strong>{" "}
                    and{" "}
                    <strong className="font-semibold text-[#B45309]">
                      {report.verify_count} pending
                    </strong>{" "}
                    across {tender.total_pages} pages. Unlock this bid once to
                    inspect every clause, fix Vault documents, and assemble your
                    packet for free.
                  </p>
                </div>

                <ul className="space-y-1.5 text-xs text-[#2C2E2B]">
                  {[
                    "Full rule findings & EN / ಕನ್ನಡ / हिंदी guidance",
                    "Linked source page jumps & ATC override highlights",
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
                    onClick={() => setUnlockTier("bid_299")}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      unlockTier === "bid_299"
                        ? "border-[#1B4332] bg-[#EBF5EF] ring-1 ring-[#1B4332]/30"
                        : "border-[#E2DACB] bg-[#FAF7F0] hover:border-[#5A574F]"
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#111312]">
                      ₹299 · This Bid
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#5A574F]">
                      Unlocked forever + Free packet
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
                      ₹1,999 / mo · Pro
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#5A574F]">
                      All bids &amp; packets unlocked
                    </div>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={unlocking}
                  onClick={handlePayToUnlock}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shadow-sm disabled:opacity-65"
                >
                  {unlocking ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#95D5B2]" />
                      Confirming UPI payment...
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5 text-[#95D5B2]" />
                      Pay {unlockTier === "bid_299" ? "₹299" : "₹1,999"} (UPI)
                      &amp; Unlock Bid
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Action Bar */}
      <div className="border-t border-[#E2DACB] bg-[#FDFBF7] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs tabular-nums-ui font-semibold text-[#111312]">
            {!isUnlocked ? (
              <>
                <Lock className="h-3.5 w-3.5 text-[#5A574F] shrink-0" />
                <span>
                  Audit locked · {report.fail_count} blocker
                  {report.fail_count === 1 ? "" : "s"} detected
                </span>
              </>
            ) : (
              <>
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${verdictMeta.dot}`}
                />
                <span>{verdictMeta.label}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isUnlocked ? (
              <>
                <button
                  type="button"
                  disabled
                  title="Unlock bid audit first"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#EFE8DC] px-3.5 py-1.5 text-xs font-semibold text-[#8C877C] cursor-not-allowed"
                >
                  <PackageCheck className="h-3.5 w-3.5" />
                  Assemble Packet
                </button>
                <button
                  type="button"
                  disabled={unlocking}
                  onClick={handlePayToUnlock}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shadow-2xs disabled:opacity-65"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Unlock Audit · {unlockTier === "bid_299" ? "₹299" : "₹1,999"}
                </button>
              </>
            ) : report.fail_count > 0 ? (
              <>
                <button
                  type="button"
                  onClick={handleResolvePrimaryBlocker}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#B93829] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#9B2C2C] transition shadow-2xs"
                >
                  Resolve {report.fail_count} blocker
                  {report.fail_count > 1 ? "s" : ""}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled
                  title="Resolve blockers before assembling packet"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#EFE8DC] px-3.5 py-1.5 text-xs font-semibold text-[#8C877C] cursor-not-allowed"
                >
                  <PackageCheck className="h-3.5 w-3.5" />
                  Assemble Packet
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenPacketBuilder}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shadow-2xs"
              >
                <PackageCheck className="h-3.5 w-3.5" />
                Assemble Free Packet
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
