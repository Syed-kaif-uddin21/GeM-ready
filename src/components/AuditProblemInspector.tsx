"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronUp } from "lucide-react";
import {
  AuditCheckResult,
  AuditFixAction,
  CompanyProfile,
  Language,
  TenderSpec,
} from "@/lib/types";
import { cleanClauseRef } from "@/lib/auditFormat";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { diffDaysISO, formatDisplayDate } from "@/lib/rulesEngine";
import { representationDeadline, representationDraft } from "@/lib/atcReview";

export const FIX_BUTTON_LABELS: Record<AuditFixAction, string> = {
  renew_iso: "Upload updated certificate",
  verify_work_order: "Confirm in Vault",
  open_packet_builder: "Draft Annexures",
  switch_to_oem: "Edit seller profile in Vault",
  update_identity: "Upload PAN & GST in Vault",
  update_udyam: "Upload Udyam in Vault",
  update_turnover: "Edit turnover in Vault",
  upload_udin: "Upload CA certificate with UDIN",
  upload_work_order: "Upload work order in Vault",
};

interface AuditProblemInspectorProps {
  check: AuditCheckResult;
  lang: Language;
  isUnlocked: boolean;
  onQuickFix: (action: AuditFixAction) => void;
  tender?: TenderSpec;
  company?: CompanyProfile;
}

/**
 * Clean inline interior rendered inside an expanded accordion check card:
 * 1-line guidance, 2-row human comparison (with mismatch contrast chips),
 * verbatim PDF excerpt, ATC conflict/banned-list flags & representation draft,
 * collapsed-by-default rule logic drawer, and single primary CTA.
 */
export default function AuditProblemInspector({
  check,
  lang,
  isUnlocked,
  onQuickFix,
  tender,
  company,
}: AuditProblemInspectorProps) {
  const [logicOpen, setLogicOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLogicOpen(false);
    setDraftOpen(false);
    setCopied(false);
  }, [check.rule_id, tender?.id]);

  const atcReview = tender?.atc_review;
  const atcFlags = atcReview?.flags ?? [];
  const atcConflicts = atcReview?.conflicts ?? [];
  const showAtcDetails =
    Boolean(atcReview) &&
    ((check.rule_id === "RULE_ATC_BANNED_CLAUSES" && atcFlags.length > 0) ||
      (check.rule_id === "RULE_ATC_FIELD_CONFLICTS" && atcConflicts.length > 0));
  const representationText =
    tender && atcReview && (atcFlags.length > 0 || atcConflicts.length > 0)
      ? representationDraft({
          review: atcReview,
          bidNumber: tender.gem_bid_number,
          title: tender.title,
          sellerName: company?.legal_name,
          signatory: company?.signatory_name,
          designation: company?.signatory_designation,
        })
      : "";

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
          vaultValue: "text-[#B93829]",
          quoteBorder: "border-l-[#B93829]",
        }
      : check.status === "VERIFY"
      ? {
          vaultValue: "text-[#B45309]",
          quoteBorder: "border-l-[#D97706]",
        }
      : {
          vaultValue: "text-[#1B4332]",
          quoteBorder: "border-l-[#1B4332]",
        };

  const bidRequires = check.requirement_summary ?? explanation;
  const vaultSummary = check.vault_summary ?? check.evaluated_values.replace(/\s*\|\s*/g, " · ");

  const resolveLabel = check.fix_action
    ? check.rule_id === "RULE_PACKET_SEQUENCE"
      ? "Assemble Bid Packet"
      : FIX_BUTTON_LABELS[check.fix_action]
    : null;

  return (
    <div className="px-4 pb-4 pt-1 space-y-3 border-t border-[#EFE8DC]/80 bg-[#FDFBF7]">
      {/* 1-Line Plain Guidance in Active Language */}
      <p className="text-xs leading-relaxed text-[#2C2E2B] tabular-nums-ui pt-2">
        {explanation}
      </p>

      {/* Clean 2-Row Human Comparison with Explicit Mismatch Highlighting */}
      <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] divide-y divide-[#EFE8DC] text-xs tabular-nums-ui">
        <div className="grid grid-cols-[88px_1fr] gap-2 px-3 py-2 items-baseline">
          <span className="text-[11px] font-semibold text-[#5A574F]">Bid requires:</span>
          <span className="text-[#111312] font-medium leading-snug">{bidRequires}</span>
        </div>
        <div className="grid grid-cols-[88px_1fr] gap-2 px-3 py-2 items-center">
          <span className="text-[11px] font-semibold text-[#5A574F]">Your Vault:</span>
          {check.mismatch_pair ? (
            <div className="flex flex-wrap items-center gap-1.5 leading-snug">
              <span className="inline-flex items-center gap-1 rounded-md border border-[#D7CEBC] bg-[#FDFBF7] px-2 py-0.5 text-[11px] font-medium text-[#2C2E2B]">
                <span className="text-[#5A574F]">{check.mismatch_pair.leftLabel}</span>
                <code className="font-mono font-semibold text-[#111312]">
                  {check.mismatch_pair.leftValue}
                </code>
              </span>
              <span className="font-bold text-[#B93829]" aria-hidden="true">
                {check.mismatch_pair.operator}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#F2CACA] bg-[#FDF2F2] px-2 py-0.5 text-[11px] font-medium text-[#9B2C2C]">
                <span>{check.mismatch_pair.rightLabel}</span>
                <code className="font-mono font-bold text-[#B93829]">
                  {check.mismatch_pair.rightValue}
                </code>
              </span>
            </div>
          ) : (
            <span className={`font-semibold leading-snug ${statusMeta.vaultValue}`}>
              {vaultSummary}
            </span>
          )}
        </div>
      </div>

      {/* Verbatim PDF Excerpt ending with single source tag */}
      {check.quote && (
        <blockquote
          className={`rounded-r-xl border border-[#EFE8DC] border-l-[3px] ${statusMeta.quoteBorder} bg-[#F7F3EA] px-3 py-2 text-[11px] leading-relaxed text-[#1F2421]`}
        >
          <span>&ldquo;{check.quote}&rdquo;</span>
          <footer className="mt-0.5 text-[10px] font-semibold text-[#5A574F] tabular-nums-ui">
            — {cleanedClause ? `${cleanedClause}, ` : ""}p.{check.source_page}
          </footer>
        </blockquote>
      )}

      {/* Buyer ATC clauses that violate GeM's disclaimer list or conflict with bid fields,
          with representation deadline & seller-sent draft */}
      {tender && atcReview && showAtcDetails && (
        <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
          {check.rule_id === "RULE_ATC_FIELD_CONFLICTS" && (
            <ul className="space-y-1.5">
              {atcConflicts.map((c) => (
                <li
                  key={c.kind}
                  className="rounded-xl border border-[#E8D5B0] bg-[#FEF9EF] px-3 py-2 text-xs leading-relaxed"
                >
                  <div className="font-semibold text-[#111312]">{c.label}</div>
                  <div className="mt-0.5 text-[#2C2E2B]">
                    Bid details, p.{c.bidField.page}: {c.bidField.label}:{" "}
                    <span className="font-semibold">{c.bidField.value}</span>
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
            <p className="text-xs text-[#5A574F]">
              The draft representation on the banned-list card covers these too.
            </p>
          ) : (
            <>
              {check.rule_id === "RULE_ATC_BANNED_CLAUSES" && (
                <ul className="space-y-1.5">
                  {atcFlags.map((f) => (
                    <li
                      key={f.kind}
                      className="rounded-xl border border-[#E8D5B0] bg-[#FEF9EF] px-3 py-2 text-xs leading-relaxed"
                    >
                      <div className="font-semibold text-[#111312]">{f.label}</div>
                      <div className="mt-0.5 text-[#2C2E2B]">
                        Buyer, p.{f.page}: &ldquo;{f.quote}&rdquo;
                      </div>
                      <div className="mt-0.5 text-[#5A574F]">
                        GeM&apos;s Disclaimer item {f.rule.n}, p.{f.rule.page}: &ldquo;
                        {f.rule.text}&rdquo;
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {(() => {
                const rep = atcReview.representation;
                const deadline = representationDeadline(tender.bid_date, rep?.days);
                const left = deadline ? diffDaysISO(REFERENCE_TODAY, deadline) : NaN;
                const bidLeft = diffDaysISO(REFERENCE_TODAY, tender.bid_end_date);
                const text = !rep
                  ? "This bid does not say how to raise a representation. Check the bid on GeM."
                  : deadline
                  ? left < 0
                    ? `The window for representations closed on ${formatDisplayDate(
                        deadline
                      )} (${rep.days} days from the bid date).`
                    : `Representation window: open until ${formatDisplayDate(deadline)}, ${
                        left === 0
                          ? "today is the last day"
                          : `${left} day${left === 1 ? "" : "s"} left`
                      }.`
                  : Number.isFinite(bidLeft) && bidLeft < 0
                  ? "The bid has closed, so a representation can no longer change it."
                  : "This bid gives no time limit for representations. Raise one early, well before the bid end date.";
                return (
                  <p
                    className={`text-xs font-medium ${
                      left >= 0 ? "text-[#1B4332]" : "text-[#5A574F]"
                    }`}
                  >
                    {text}{" "}
                    <span className="font-normal text-[#5A574F]">
                      (p.{rep?.page ?? atcReview.disclaimerPage})
                    </span>
                  </p>
                );
              })()}

              <button
                type="button"
                disabled={!isUnlocked}
                onClick={() => setDraftOpen((v) => !v)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3.5 py-1.5 text-xs font-semibold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FAF7F0] hover:border-[#1B4332] transition disabled:opacity-60"
              >
                {draftOpen
                  ? "Hide the draft representation"
                  : "Draft a representation to the buyer"}
              </button>

              {draftOpen && (
                <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 space-y-2">
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#1F2421]">
                    {representationText}
                  </pre>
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
                      Read and edit it, then paste it into the bid&apos;s Representation window
                      on GeM yourself. GeM-Ready never sends it.
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Balanced Card Footer: View rule logic (left) + Single Primary Action (right) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition shrink-0 shadow-2xs ${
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

      {/* Collapsible Deterministic Verification Drawer (collapsed by default) */}
      {logicOpen && (
        <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2 text-[11px] tabular-nums-ui space-y-1 text-[#2C2E2B]">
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
    </div>
  );
}
