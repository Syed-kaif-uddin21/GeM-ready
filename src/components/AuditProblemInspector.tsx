"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import {
  AuditCheckResult,
  AuditFixAction,
  CompanyProfile,
  Language,
  TenderSpec,
} from "@/lib/types";
import { cleanClauseRef } from "@/lib/auditFormat";
import { fixText } from "@/lib/auditFixes";
import { tr, translateAuditText, translateFixLabel } from "@/lib/i18n";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { diffDaysISO, formatDisplayDate } from "@/lib/rulesEngine";
import { representationDays, representationDeadline, representationDraft } from "@/lib/atcReview";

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
  upload_document: "Upload to Vault",
};

interface AuditProblemInspectorProps {
  check: AuditCheckResult;
  lang: Language;
  isUnlocked: boolean;
  onQuickFix: (action: AuditFixAction) => void;
  tender?: TenderSpec;
  company?: CompanyProfile;
  /** Ticks or unticks buyer clauses the seller has checked they meet (kept with the bid). */
  onConfirmAtc?: (ids: string[], confirmed: boolean) => void;
}

const ATC_LIST_TEXT = {
  head: { en: "Clauses only you can confirm", kn: "ನೀವು ಮಾತ್ರ ಖಚಿತಪಡಿಸಬಹುದಾದ ಷರತ್ತುಗಳು", hi: "शर्तें जिनकी पुष्टि केवल आप कर सकते हैं" },
  note: {
    en: "Read each clause on its page. Tick it only once you know you can meet it. Your ticks stay with this bid.",
    kn: "ಪ್ರತಿ ಷರತ್ತನ್ನು ಅದರ ಪುಟದಲ್ಲಿ ಓದಿ. ನೀವು ಪೂರೈಸಬಲ್ಲಿರಿ ಎಂದು ತಿಳಿದ ನಂತರವೇ ಟಿಕ್ ಮಾಡಿ.",
    hi: "हर शर्त उसके पृष्ठ पर पढ़ें। टिक तभी करें जब आप जानते हों कि आप इसे पूरा कर सकते हैं।",
  },
  meet: { en: "I meet this", kn: "ನಾನು ಪೂರೈಸುತ್ತೇನೆ", hi: "यह शर्त पूरी है" },
  undo: { en: "Undo", kn: "ರದ್ದುಮಾಡಿ", hi: "वापस लें" },
  showDone: { en: "Show confirmed", kn: "ಖಚಿತಪಡಿಸಿದವು ತೋರಿಸಿ", hi: "पुष्टि की गई दिखाएँ" },
  sink: { en: "Can sink your bid", kn: "ನಿಮ್ಮ ಬಿಡ್ ಅನ್ನು ತಿರಸ್ಕರಿಸಬಹುದಾದವು", hi: "जो आपकी बिड डुबा सकती हैं" },
  sinkNote: {
    en: "What the bid is judged on: documents to upload, your product's specification and data sheet, samples, service presence, Make in India, EMD.",
    kn: "ಬಿಡ್ ಅನ್ನು ಇವುಗಳ ಮೇಲೆ ಪರಿಶೀಲಿಸಲಾಗುತ್ತದೆ: ಅಪ್‌ಲೋಡ್ ಮಾಡಬೇಕಾದ ದಾಖಲೆಗಳು, ಉತ್ಪನ್ನದ ವಿವರಣೆ, ಮಾದರಿಗಳು, ಸೇವಾ ಕೇಂದ್ರ, ಮೇಕ್ ಇನ್ ಇಂಡಿಯಾ, EMD.",
    hi: "बिड इन पर परखी जाती है: अपलोड करने वाले दस्तावेज़, उत्पाद का विनिर्देश और डेटा शीट, सैंपल, सर्विस सेंटर, मेक इन इंडिया, EMD।",
  },
  read: { en: "Read these yourself", kn: "ಇವುಗಳನ್ನು ನೀವೇ ಓದಿ", hi: "इन्हें स्वयं पढ़ें" },
  readNote: {
    en: "No rule could place these clauses, so we cannot tell you how much they matter.",
    kn: "ಯಾವುದೇ ನಿಯಮ ಈ ಷರತ್ತುಗಳನ್ನು ಗುರುತಿಸಲಿಲ್ಲ.",
    hi: "कोई नियम इन शर्तों को पहचान नहीं सका।",
  },
  order: { en: "Terms of the order", kn: "ಆದೇಶದ ಷರತ್ತುಗಳು", hi: "ऑर्डर की शर्तें" },
  orderNote: {
    en: "Warranty, delivery, taxes, inspection, payment, penalties. You accept them by bidding: they bind the order, and rarely decide who qualifies.",
    kn: "ವಾರಂಟಿ, ಡೆಲಿವರಿ, ತೆರಿಗೆ, ತಪಾಸಣೆ, ಪಾವತಿ, ದಂಡ. ಬಿಡ್ ಮಾಡುವ ಮೂಲಕ ನೀವು ಇವನ್ನು ಒಪ್ಪುತ್ತೀರಿ.",
    hi: "वारंटी, डिलीवरी, कर, निरीक्षण, भुगतान, जुर्माना। बिड करके आप इन्हें स्वीकार करते हैं।",
  },
  showOrder: { en: "Show terms of the order", kn: "ಆದೇಶದ ಷರತ್ತುಗಳನ್ನು ತೋರಿಸಿ", hi: "ऑर्डर की शर्तें दिखाएँ" },
  hideOrder: { en: "Hide terms of the order", kn: "ಆದೇಶದ ಷರತ್ತುಗಳನ್ನು ಮರೆಮಾಡಿ", hi: "ऑर्डर की शर्तें छिपाएँ" },
  hideDone: { en: "Hide confirmed", kn: "ಖಚಿತಪಡಿಸಿದವು ಮರೆಮಾಡಿ", hi: "पुष्टि की गई छिपाएँ" },
};

function AtcConfirmList({
  items,
  lang,
  disabled,
  onConfirm,
}: {
  items: NonNullable<AuditCheckResult["atc_items"]>;
  lang: Language;
  disabled: boolean;
  onConfirm?: (ids: string[], confirmed: boolean) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const [showOrder, setShowOrder] = useState(false);
  const done = items.filter((i) => i.confirmed).length;
  const shown = showDone ? items : items.filter((i) => !i.confirmed);
  const tiers = (["sink", "read", "order"] as const)
    .map((t) => ({ t, list: shown.filter((i) => (i.tier ?? "read") === t), open: items.filter((i) => (i.tier ?? "read") === t && !i.confirmed).length }))
    .filter((g) => g.list.length > 0);
  const noteFor = { sink: ATC_LIST_TEXT.sinkNote, read: ATC_LIST_TEXT.readNote, order: ATC_LIST_TEXT.orderNote };
  const progress =
    lang === "kn" ? `${items.length} ರಲ್ಲಿ ${done} ಖಚಿತ` : lang === "hi" ? `${items.length} में से ${done} की पुष्टि` : `${done} of ${items.length} confirmed`;
  return (
    <div className="space-y-2 rounded-2xl border border-[#E2DACB] bg-white p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#111312]">{ATC_LIST_TEXT.head[lang]}</h4>
        <span className="text-xs font-semibold text-[#1B4332]">{progress}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[#EFE9DC]">
        <div className="h-full rounded-full bg-[#1B4332] transition-all" style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} />
      </div>
      <p className="text-xs leading-relaxed text-[#5A574F]">{ATC_LIST_TEXT.note[lang]}</p>
      <div className="max-h-[480px] space-y-3 overflow-y-auto pr-1">
      {tiers.map(({ t, list, open }) => (
      <div key={t} className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h5 className={`text-xs font-semibold ${t === "sink" ? "text-[#9B2C2C]" : "text-[#111312]"}`}>
            {ATC_LIST_TEXT[t][lang]} ({open})
          </h5>
          {t === "order" && (
            <button
              type="button"
              onClick={() => setShowOrder((v) => !v)}
              className="text-[11px] font-semibold text-[#1B4332] underline-offset-2 hover:underline"
            >
              {showOrder ? ATC_LIST_TEXT.hideOrder[lang] : ATC_LIST_TEXT.showOrder[lang]}
            </button>
          )}
        </div>
        <p className="text-[11px] leading-relaxed text-[#5A574F]">{noteFor[t][lang]}</p>
      {(t !== "order" || showOrder) && (
      <ul className="space-y-1.5">
        {list.map((it) => (
          <li
            key={it.ids[0]}
            className={`flex items-start gap-3 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
              it.confirmed ? "border-[#CFE3D6] bg-[#F1F7F3]" : "border-[#E2DACB] bg-[#FAF7F0]"
            }`}
          >
            <span className="mt-0.5 shrink-0 rounded-full border border-[#D7CEBC] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#5A574F]">
              p.{it.pages.map((p) => p ?? "–").join(", ")}
            </span>
            <p className="line-clamp-3 flex-1 text-[#2C2E2B]">&ldquo;{it.quote}&rdquo;</p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onConfirm?.(it.ids, !it.confirmed)}
              className={`inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition disabled:opacity-60 ${
                it.confirmed
                  ? "border border-[#D7CEBC] bg-white text-[#5A574F] hover:bg-[#FAF7F0]"
                  : "bg-[#1B4332] text-[#FAF7F0] hover:bg-[#2D6A4F]"
              }`}
            >
              {it.confirmed ? null : <Check className="h-3 w-3" />}
              {it.confirmed ? ATC_LIST_TEXT.undo[lang] : ATC_LIST_TEXT.meet[lang]}
            </button>
          </li>
        ))}
      </ul>
      )}
      </div>
      ))}
      </div>
      {done > 0 && (
        <button
          type="button"
          onClick={() => setShowDone((v) => !v)}
          className="text-xs font-semibold text-[#1B4332] underline-offset-2 hover:underline"
        >
          {showDone ? ATC_LIST_TEXT.hideDone[lang] : ATC_LIST_TEXT.showDone[lang]}
        </button>
      )}
    </div>
  );
}

/**
 * Clean inline interior rendered inside an expanded accordion check card:
 * 1-line guidance, 2-row human comparison (with mismatch contrast chips),
 * verbatim PDF excerpt, ATC conflict/banned-list flags & representation draft,
 * and single primary CTA.
 */
export default function AuditProblemInspector({
  check,
  lang,
  isUnlocked,
  onQuickFix,
  tender,
  company,
  onConfirmAtc,
}: AuditProblemInspectorProps) {
  const [draftOpen, setDraftOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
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

  const bidRequires = translateAuditText(check.requirement_summary ?? explanation, lang);
  const vaultSummary = translateAuditText(
    check.vault_summary ?? check.evaluated_values.replace(/\s*\|\s*/g, " · "),
    lang
  );

  const resolveLabel = check.fix_action
    ? translateFixLabel(check.fix_action, check.rule_id, lang)
    : null;

  return (
    <div className="px-4 pb-4 pt-1 space-y-3 border-t border-[#EFE8DC]/80 bg-[#FDFBF7]">
      {/* 1-Line Plain Guidance in Active Language */}
      <p className="text-xs leading-relaxed text-[#2C2E2B] tabular-nums-ui pt-2">
        {explanation}
      </p>

      {/* What the seller can do about it (flagged rows only) */}
      {check.status !== "PASS" && fixText(check, lang) && (
        <p className="rounded-xl border border-[#E8D5B0] bg-[#FEF9EF] px-3 py-2 text-xs leading-relaxed text-[#2C2E2B]">
          <span className="font-semibold text-[#111312]">{tr(lang, "what_to_do")}</span> {fixText(check, lang)}
        </p>
      )}

      {/* Clean 2-Row Human Comparison with Explicit Mismatch Highlighting */}
      <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] divide-y divide-[#EFE8DC] text-xs tabular-nums-ui">
        <div className="grid grid-cols-[88px_1fr] gap-2 px-3 py-2 items-baseline">
          <span className="text-[11px] font-semibold text-[#5A574F]">{tr(lang, "bid_requires")}</span>
          <span className="text-[#111312] font-medium leading-snug">{bidRequires}</span>
        </div>
        <div className="grid grid-cols-[88px_1fr] gap-2 px-3 py-2 items-center">
          <span className="text-[11px] font-semibold text-[#5A574F]">{tr(lang, "your_vault")}</span>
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
                    {tr(lang, "bid_details_p", { n: c.bidField.page })}: {c.bidField.label}:{" "}
                    <span className="font-semibold">{c.bidField.value}</span>
                  </div>
                  <div className="mt-0.5 text-[#2C2E2B]">
                    {tr(lang, "buyer_atc_p", { n: c.atc.page })}: &ldquo;{c.atc.quote}&rdquo;
                  </div>
                  <div className="mt-0.5 text-[#5A574F]">{c.note}</div>
                </li>
              ))}
            </ul>
          )}

          {check.rule_id === "RULE_ATC_FIELD_CONFLICTS" && atcFlags.length > 0 ? (
            <p className="text-xs text-[#5A574F]">
              {tr(lang, "rep_covered_above")}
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
                        {tr(lang, "buyer_p", { n: f.page })}: &ldquo;{f.quote}&rdquo;
                      </div>
                      <div className="mt-0.5 text-[#5A574F]">
                        {tr(lang, "gem_disclaimer_item", {
                          item: f.rule.n,
                          page: f.rule.page,
                        })}: &ldquo;{f.rule.text}&rdquo;
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {(() => {
                const rep = atcReview.representation;
                // The bid's printed days, or GeM's 1/2/4 days by the bid's length (GeM seller FAQ).
                const repDays = rep ? representationDays(tender.bid_date, rep.days, tender.bid_end_date) : null;
                const deadline = representationDeadline(tender.bid_date, repDays);
                const left = deadline ? diffDaysISO(REFERENCE_TODAY, deadline) : NaN;
                const bidLeft = diffDaysISO(REFERENCE_TODAY, tender.bid_end_date);
                const text = !rep
                  ? tr(lang, "rep_no_rule_note")
                  : deadline
                  ? left < 0
                    ? lang === "kn"
                      ? `ಪ್ರಾತಿನಿಧ್ಯ ಸಲ್ಲಿಸುವ ಅವಧಿ ${formatDisplayDate(deadline)} ರಂದು ಮುಕ್ತಾಯವಾಗಿದೆ (ಬಿಡ್ ದಿನಾಂಕದಿಂದ ${repDays} ದಿನಗಳು).`
                      : lang === "hi"
                      ? `प्रतिवेदन (Representation) की समय-सीमा ${formatDisplayDate(deadline)} को समाप्त हो गई (बिड तिथि से ${repDays} दिन)।`
                      : `The window for representations closed on ${formatDisplayDate(
                          deadline
                        )} (${repDays} day${repDays === 1 ? "" : "s"} from the bid date).`
                    : lang === "kn"
                    ? `ಪ್ರಾತಿನಿಧ್ಯ ಅವಧಿ: ${formatDisplayDate(deadline)} ವರೆಗೆ ತೆರೆದಿದೆ, ${
                        left === 0
                          ? "ಇಂದೇ ಕೊನೆಯ ದಿನ"
                          : `ಇನ್ನೂ ${left} ದಿನ${left === 1 ? "" : "ಗಳು"} ಬಾಕಿ`
                      }.`
                    : lang === "hi"
                    ? `प्रतिवेदन अवधि: ${formatDisplayDate(deadline)} तक खुला है, ${
                        left === 0
                          ? "आज अंतिम दिन है"
                          : `${left} दिन शेष`
                      }.`
                    : `Representation window: open until ${formatDisplayDate(deadline)}, ${
                        left === 0
                          ? "today is the last day"
                          : `${left} day${left === 1 ? "" : "s"} left`
                      }. You can raise it only once.`
                  : Number.isFinite(bidLeft) && bidLeft < 0
                  ? tr(lang, "rep_bid_closed")
                  : tr(lang, "rep_no_limit_open");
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
                  ? tr(lang, "hide_rep_btn")
                  : tr(lang, "draft_rep_btn")}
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
                      {copied ? tr(lang, "copied") : tr(lang, "copy_text")}
                    </button>
                    <span className="text-[11px] text-[#5A574F]">
                      {tr(lang, "rep_disclaimer_note")}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {check.rule_id === "RULE_ATC_COVERAGE" && (check.atc_items?.length ?? 0) > 0 && (
        <AtcConfirmList
          items={check.atc_items!}
          lang={lang}
          disabled={!isUnlocked || !onConfirmAtc}
          onConfirm={onConfirmAtc}
        />
      )}

      {/* Single Primary Action Footer */}
      {check.status !== "PASS" && check.fix_action && resolveLabel && (
        <div className="flex justify-end pt-1">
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
        </div>
      )}
    </div>
  );
}
