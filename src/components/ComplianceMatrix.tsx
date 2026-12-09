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
  ChevronsUpDown,
  Check,
  SearchX,
  Lock,
  Loader2,
  Unlock,
  X,
  RotateCcw,
  UserCheck,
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
import { nextStep } from "@/lib/nextStep";
import {
  ReviewRound,
  SellerCheck,
  STATUS_WORD,
  changesBetween,
  changesSince,
  loopState,
} from "@/lib/reviewLoop";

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
  /** openPdf false: point the source view at the clause without opening the phone PDF drawer. */
  onJumpToClause: (check: AuditCheckResult, opts?: { openPdf?: boolean }) => void;
  onQuickFix: (action: NonNullable<AuditCheckResult["fix_action"]>) => void;
  onOpenPacketBuilder: () => void;
  isUnlocked: boolean;
  onUnlockBid: (tier: "bid_299" | "pro_1999") => void;
  /** The seller, to sign a representation draft. */
  company?: CompanyProfile;
  /** Re-check rounds for this bid, oldest first (upload → review → fix → re-check). */
  rounds?: ReviewRound[];
  onRecheck?: () => void;
  /** Pending items the seller has marked as checked, with their note. */
  sellerChecks?: Record<string, SellerCheck>;
  onSellerCheck?: (ruleId: string, note: string | null) => void;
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
  rounds = [],
  onRecheck,
  sellerChecks = {},
  onSellerCheck,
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
  // The side panel: one check at a time, opened from its row in the results table.
  const [openRuleId, setOpenRuleId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  useEffect(() => {
    setDraftOpen(false);
    setCopied(false);
    setOpenRuleId(null);
  }, [tender.id]);
  useEffect(() => {
    setNoteDraft("");
  }, [openRuleId]);
  useEffect(() => {
    if (!openRuleId) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenRuleId(null);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [openRuleId]);
  const [filter, setFilter] = useState<"ALL" | "FAIL_FATAL" | "VERIFY" | "PASS">(
    "ALL"
  );
  const [passedExpanded, setPassedExpanded] = useState(false);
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

  // "Resolve blockers" opens the first blocker in the side panel: what to do, then the clause.
  const handleResolvePrimaryBlocker = () => {
    if (!firstBlocker) return;
    setFilter("ALL");
    setOpenRuleId(firstBlocker.rule_id);
    onJumpToClause(firstBlocker, { openPdf: false });
  };

  // Upload → review → fix → re-check, until nothing is left.
  const loop = loopState(report, sellerChecks);
  const lastRound = rounds[rounds.length - 1];
  const notRechecked = changesSince(lastRound, report);
  const lastChanges = changesBetween(rounds[rounds.length - 2], lastRound, report);
  const openChecks = sortedChecks.filter((c) => c.status !== "PASS");
  const openedCheck = openRuleId ? report.checks.find((c) => c.rule_id === openRuleId) ?? null : null;
  const nextIssue = openedCheck
    ? openChecks[(openChecks.findIndex((c) => c.rule_id === openedCheck.rule_id) + 1) % Math.max(openChecks.length, 1)]
    : undefined;

  const statusMeta = (check: AuditCheckResult) =>
    check.status === "PASS"
      ? {
          badge: "bg-[#EBF5EF] text-[#1B4332] border-[#B7DFC7]",
          box: "border-[#B7DFC7] bg-[#EBF5EF]",
          quoteBorder: "border-l-[#1B4332]",
          row: "hover:bg-[#F3F7F2]",
          label: "PASS",
          icon: <CheckCircle2 className="h-3.5 w-3.5 text-[#1B4332]" />,
        }
      : check.status === "FAIL_FATAL"
      ? {
          badge: "bg-[#FDF2F2] text-[#B93829] border-[#F2CACA]",
          box: "border-[#F2CACA] bg-[#FDF2F2]",
          quoteBorder: "border-l-[#B93829]",
          row: "hover:bg-[#FBF1EF]",
          label: "BLOCKER",
          icon: <XCircle className="h-3.5 w-3.5 text-[#B93829]" />,
        }
      : {
          badge: "bg-[#FEF6E7] text-[#B45309] border-[#F0D19B]",
          box: "border-[#F0D19B] bg-[#FEF6E7]",
          quoteBorder: "border-l-[#D97706]",
          row: "hover:bg-[#FDF6EA]",
          label: "PENDING",
          icon: <AlertCircle className="h-3.5 w-3.5 text-[#B45309]" />,
        };

  const isSellerChecked = (check: AuditCheckResult) =>
    check.status === "VERIFY" && Boolean(sellerChecks[check.rule_id]?.note.trim());

  const openCheck = (check: AuditCheckResult) => {
    setOpenRuleId(check.rule_id);
    // The side panel comes first; on a phone the PDF opens only from its "View" button.
    onJumpToClause(check, { openPdf: false });
  };

  // Buyer clauses that may break GeM's banned list, or that differ from the bid details: each one,
  // and one representation (on the first check that has items) for the seller to send themselves.
  const atcBlock = (check: AuditCheckResult) => (
    <>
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
    </>
  );

  /** One row of the results table. Clicking it opens the side panel and turns the PDF to the clause. */
  const renderRow = (check: AuditCheckResult) => {
    const m = statusMeta(check);
    const isOpen = openRuleId === check.rule_id;
    return (
      <tr
        key={check.rule_id}
        tabIndex={0}
        aria-label={`${m.label}: ${check.title}. Open what to do.`}
        onClick={() => openCheck(check)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openCheck(check);
          }
        }}
        className={`cursor-pointer border-b border-[#EFE8DC] align-top transition focus:outline-none focus-visible:bg-[#EFE8DC] ${m.row} ${
          isOpen || activeRuleId === check.rule_id ? "bg-[#EFE8DC]/70" : ""
        }`}
      >
        <td className="py-2.5 pl-3 pr-2 whitespace-nowrap">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${m.badge}`}
          >
            {m.icon}
            {m.label}
          </span>
          {isSellerChecked(check) && (
            <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-[#1B4332]">
              <UserCheck className="h-3 w-3" />
              Checked by you
            </div>
          )}
        </td>
        <td className="py-2.5 pr-2">
          <div className="text-[13px] font-semibold leading-snug text-[#111312]">{check.title}</div>
          <div className="mt-0.5 text-[11px] text-[#5A574F]">
            {check.category}
            {check.is_atc_override ? " · ATC" : ""}
          </div>
        </td>
        <td className="hidden sm:table-cell py-2.5 pr-2 text-[12px] leading-snug text-[#2C2E2B]">
          <span className="line-clamp-2">{nextStep(check)}</span>
        </td>
        <td className="py-2.5 pr-3 text-right text-[11px] tabular-nums-ui font-semibold text-[#1B4332] whitespace-nowrap">
          p.{check.source_page}
        </td>
      </tr>
    );
  };

  /** The side panel: what to do first, the clause second, then why and how it was checked. */
  const renderDetail = (check: AuditCheckResult) => {
    const m = statusMeta(check);
    const mine = sellerChecks[check.rule_id];
    return (
      <div className="space-y-4">
        <section className={`rounded-xl border px-3.5 py-3 ${m.box}`}>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
            What to do
          </div>
          <p className="mt-1 font-display text-[17px] font-semibold leading-snug text-[#111312]">
            {nextStep(check)}
          </p>
          {check.fix_action && (
            <button
              type="button"
              onClick={() => onQuickFix(check.fix_action!)}
              className="mt-2.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#1B4332] px-3.5 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
            >
              {fixButtonLabel[check.fix_action]}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </section>

        <section>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] tabular-nums-ui">
              The clause · p.{check.source_page} ({check.clause_ref})
            </div>
            <button
              type="button"
              onClick={() => onJumpToClause(check)}
              className="inline-flex shrink-0 items-center gap-1 text-xs tabular-nums-ui font-semibold text-[#1B4332] hover:underline"
            >
              View p.{check.source_page}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div
            className={`mt-1.5 rounded-r-xl border border-[#E2DACB] border-l-[3px] ${m.quoteBorder} bg-[#F5F0E6] px-3 py-2`}
          >
            <p className="text-xs leading-relaxed text-[#1F2421]">&ldquo;{check.quote}&rdquo;</p>
          </div>
        </section>

        <section>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">Why</div>
          <p className="mt-1 text-[13px] leading-relaxed text-[#2C2E2B] tabular-nums-ui">
            {getExplanation(check)}
          </p>
        </section>

        <section className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 text-xs tabular-nums-ui space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
            How it was checked
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="font-semibold text-[#5A574F]">Condition:</span>
            <span className="text-[#111312]">{check.deterministic_formula}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="font-semibold text-[#5A574F]">Evaluated:</span>
            <span className="font-medium text-[#1B4332]">{check.evaluated_values}</span>
          </div>
        </section>

        {atcBlock(check)}

        {check.status === "VERIFY" && onSellerCheck && (
          <section className="rounded-xl border border-[#D7CEBC] bg-[#FDFBF7] p-3 space-y-2">
            {mine?.note.trim() ? (
              <>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
                  <UserCheck className="h-3.5 w-3.5" />
                  Checked by you
                </div>
                <p className="text-xs text-[#2C2E2B]">&ldquo;{mine.note}&rdquo;</p>
                <p className="text-[11px] text-[#5A574F]">
                  It stays pending in the audit: this is your call, not a pass.
                </p>
                <button
                  type="button"
                  onClick={() => onSellerCheck(check.rule_id, null)}
                  className="text-xs font-semibold text-[#5A574F] hover:text-[#111312] underline"
                >
                  Undo
                </button>
              </>
            ) : (
              <>
                <label htmlFor="seller-check-note" className="block text-xs font-semibold text-[#111312]">
                  Settled it? Mark it as checked
                </label>
                <p className="text-[11px] text-[#5A574F]">
                  Say how, for example &ldquo;Buyer replied on GeM: the relaxation applies&rdquo;. It stays pending in
                  the audit.
                </p>
                <textarea
                  id="seller-check-note"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  rows={2}
                  className="w-full rounded-lg border border-[#D7CEBC] bg-[#FAF7F0] p-2 text-xs text-[#111312] focus:border-[#1B4332] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!noteDraft.trim()}
                  onClick={() => onSellerCheck(check.rule_id, noteDraft.trim())}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#1B4332] px-3 py-1 text-xs font-semibold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FAF7F0] transition disabled:opacity-40 disabled:pointer-events-none"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Mark as checked
                </button>
              </>
            )}
          </section>
        )}
      </div>
    );
  };

  const activeBuyerShort =
    tender.buyer_name.match(/\(([A-Za-z.&]{2,8})\)/)?.[1]?.toUpperCase() ??
    tender.buyer_name.split("(")[0].trim();

  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#E2DACB] bg-[#FAF7F0]">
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
          {/* Review loop: where the seller is, and what the last re-check changed */}
          <div className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ol className="flex flex-wrap items-center gap-1 text-[11px] font-semibold" aria-label="Review loop">
                {[
                  { label: "Upload", done: true, now: false },
                  { label: "Review", done: rounds.length > 0, now: rounds.length === 0 },
                  { label: "Fix", done: loop.stage === "ready", now: loop.stage !== "ready" && notRechecked.length === 0 },
                  { label: "Re-check", done: loop.stage === "ready" && notRechecked.length === 0, now: notRechecked.length > 0 },
                ].map((st, i) => (
                  <li key={st.label} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight className="h-3 w-3 text-[#B9B0A0]" aria-hidden="true" />}
                    <span
                      aria-current={st.now ? "step" : undefined}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                        st.now
                          ? "bg-[#1B4332] text-[#FAF7F0]"
                          : st.done
                          ? "bg-[#EBF5EF] text-[#1B4332]"
                          : "bg-[#EFE8DC] text-[#5A574F]"
                      }`}
                    >
                      {st.done && !st.now && <Check className="h-3 w-3" />}
                      {st.label}
                    </span>
                  </li>
                ))}
              </ol>
              {onRecheck && (
                <button
                  type="button"
                  onClick={onRecheck}
                  disabled={notRechecked.length === 0}
                  title={notRechecked.length === 0 ? `Nothing has changed since round ${lastRound?.n ?? 1}` : undefined}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#1B4332] px-3 py-1 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:bg-[#EFE8DC] disabled:text-[#8C877C]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Re-check{notRechecked.length > 0 ? ` (${notRechecked.length} change${notRechecked.length === 1 ? "" : "s"})` : ""}
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed text-[#2C2E2B] tabular-nums-ui">
              <span className="font-semibold text-[#111312]">Round {lastRound?.n ?? 1}.</span>{" "}
              {loop.stage === "fix_blockers"
                ? `${loop.blockers} blocker${loop.blockers === 1 ? "" : "s"} to fix${
                    loop.openPending ? ` and ${loop.openPending} pending` : ""
                  }. Open a row to see what to do, fix it, then re-check.`
                : loop.stage === "settle_pending"
                ? `No blockers. ${loop.openPending} pending item${loop.openPending === 1 ? "" : "s"} to settle: do what each row says, then mark it as checked.`
                : `All clear${
                    loop.sellerChecked ? ` (${loop.sellerChecked} pending item${loop.sellerChecked === 1 ? " is" : "s are"} your own call)` : ""
                  }. Assemble the packet, review it, sign with your own DSC and upload it on GeM yourself.`}
            </p>
            {notRechecked.length > 0 ? (
              <p className="text-[11px] text-[#B45309]">
                Changed since round {lastRound?.n ?? 1}, not re-checked yet:{" "}
                {notRechecked.map((c) => `${c.title} (${STATUS_WORD[c.from]} → ${STATUS_WORD[c.to]})`).join("; ")}
              </p>
            ) : lastChanges.length > 0 ? (
              <p className="text-[11px] text-[#1B4332]">
                Round {lastRound!.n} vs round {lastRound!.n - 1}:{" "}
                {lastChanges.map((c) => `${c.title} (${STATUS_WORD[c.from]} → ${STATUS_WORD[c.to]})`).join("; ")}
              </p>
            ) : null}
          </div>

          {/* Results table: one row per check, worst first. A row opens the side panel. */}
          {(primaryChecks.length > 0 || collapsedPassedChecks.length > 0) && (
            <div className="overflow-hidden rounded-2xl border border-[#E2DACB] bg-[#FDFBF7]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2DACB] bg-[#F5F0E6] text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                    <th scope="col" className="py-2 pl-3 pr-2 font-semibold">Status</th>
                    <th scope="col" className="py-2 pr-2 font-semibold">Check</th>
                    <th scope="col" className="hidden sm:table-cell py-2 pr-2 font-semibold">What to do</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Page</th>
                  </tr>
                </thead>
                <tbody>
                  {primaryChecks.map((check) => renderRow(check))}
                  {collapsedPassedChecks.length > 0 && (
                    <tr className="border-b border-[#EFE8DC]">
                      <td colSpan={4} className="p-0">
                        <button
                          type="button"
                          onClick={() => setPassedExpanded((v) => !v)}
                          aria-expanded={passedExpanded}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-[#FAF7F0] transition"
                        >
                          <span className="flex items-center gap-2 text-xs font-semibold text-[#111312] tabular-nums-ui">
                            <CheckCircle2 className="h-4 w-4 text-[#1B4332] shrink-0" />
                            Passed checks ({collapsedPassedChecks.length})
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5A574F]">
                            {passedExpanded ? "Hide" : "Show"}
                            {passedExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </span>
                        </button>
                      </td>
                    </tr>
                  )}
                  {passedExpanded && collapsedPassedChecks.map((check) => renderRow(check))}
                </tbody>
              </table>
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

      {/* Side panel for one check: what to do first, the clause second. On a phone it is pinned to the
          screen, above the bottom bar and below the PDF drawer that its "View" button opens. */}
      {openedCheck && isUnlocked && (
        <>
          <div
            className="fixed inset-0 z-[44] bg-[#111312]/20 lg:absolute lg:z-30"
            onClick={() => setOpenRuleId(null)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`What to do: ${openedCheck.title}`}
            className="fixed inset-y-0 right-0 z-[45] flex w-full sm:w-[92%] max-w-[560px] flex-col border-l border-[#D7CEBC] bg-[#FDFBF7] shadow-2xl lg:absolute lg:z-40"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#E2DACB] px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${statusMeta(openedCheck).badge}`}
                  >
                    {statusMeta(openedCheck).icon}
                    {statusMeta(openedCheck).label}
                  </span>
                  <span className="text-[11px] font-medium text-[#5A574F]">{openedCheck.category}</span>
                  {openedCheck.is_atc_override && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#F2CACA] bg-[#FDF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#B93829]">
                      <ShieldAlert className="h-3 w-3" />
                      ATC
                    </span>
                  )}
                </div>
                <h2 className="mt-1 font-display text-[18px] font-semibold leading-snug text-[#111312]">
                  {openedCheck.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpenRuleId(null)}
                aria-label="Close"
                className="rounded-full p-1.5 text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4">{renderDetail(openedCheck)}</div>
            <div className="flex items-center justify-between gap-2 border-t border-[#E2DACB] px-4 py-2.5">
              <span className="text-[11px] text-[#5A574F] tabular-nums-ui">
                {openChecks.length} item{openChecks.length === 1 ? "" : "s"} left to fix or settle
              </span>
              {nextIssue && nextIssue.rule_id !== openedCheck.rule_id && (
                <button
                  type="button"
                  onClick={() => openCheck(nextIssue)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-xs font-semibold text-[#1B4332] hover:border-[#1B4332] transition"
                >
                  Next item
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </aside>
        </>
      )}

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
