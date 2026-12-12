"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  UploadCloud,
  CheckCircle2,
  Loader2,
  FileText,
  ArrowRight,
  AlertTriangle,
  CircleHelp,
} from "lucide-react";
import type { CompanyProfile, Language, TenderFieldKey, TenderSpec, VaultDocument } from "@/lib/types";
import { tr, translateExtractionLabel } from "@/lib/i18n";
import { readPdfPages, looksLikePdf } from "@/lib/pdfText";
import {
  buildTenderSpec,
  describeExtraction,
  extractTender,
  type TenderExtraction,
} from "@/lib/tenderExtractor";
import { runDeterministicAudit } from "@/lib/rulesEngine";
import { newFileId } from "@/lib/storage";
import { SAMPLE_TENDERS } from "@/lib/mockData";

interface NewAuditViewProps {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  onAuditComplete: (payload: { tender: TenderSpec; pdfBytes: Uint8Array }) => void;
  lang?: Language;
}

const STEPS_BY_LANG: Record<Language, string[]> = {
  en: [
    "Opening the PDF",
    "Reading the text of every page",
    "Finding requirements and the page each one is on",
    "Checking them against your Vault",
    "Ready for your review",
  ],
  kn: [
    "PDF ತೆರೆಯಲಾಗುತ್ತಿದೆ",
    "ಪ್ರತಿ ಪುಟದ ಪಠ್ಯವನ್ನು ಓದಲಾಗುತ್ತಿದೆ",
    "ಅರ್ಹತಾ ಷರತ್ತುಗಳು ಮತ್ತು ಪುಟ ಸಂಖ್ಯೆ ಪತ್ತೆಹಚ್ಚಲಾಗುತ್ತಿದೆ",
    "ನಿಮ್ಮ ವಾಲ್ಟ್ ದಾಖಲೆಗಳೊಂದಿಗೆ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ",
    "ಪರಿಶೀಲನೆಗೆ ಸಿದ್ಧವಾಗಿದೆ",
  ],
  hi: [
    "PDF खोला जा रहा है",
    "हर पृष्ठ का पाठ पढ़ा जा रहा है",
    "पात्रता शर्तें और पृष्ठ संख्या खोजी जा रही है",
    "आपके वॉल्ट से मिलान किया जा रहा है",
    "आपकी समीक्षा के लिए तैयार",
  ],
};

type Editable = {
  bid_end_date: string;
  bid_validity_days: string;
  min_turnover_lakhs: string;
  min_experience_years: string;
  min_single_work_order_lakhs: string;
  emd_amount_inr: string;
};

const EDIT_FIELDS: { key: keyof Editable; label: string; type: "date" | "number"; unit?: string }[] = [
  { key: "bid_end_date", label: "Bid end date", type: "date" },
  { key: "bid_validity_days", label: "Bid offer validity", type: "number", unit: "days" },
  { key: "emd_amount_inr", label: "EMD amount", type: "number", unit: "₹" },
  { key: "min_turnover_lakhs", label: "Minimum average turnover", type: "number", unit: "lakh" },
  { key: "min_experience_years", label: "Experience required", type: "number", unit: "years" },
  { key: "min_single_work_order_lakhs", label: "Value of one similar order", type: "number", unit: "lakh" },
];

export default function NewAuditView({
  company,
  vaultDocs,
  onAuditComplete,
  lang = "en",
}: NewAuditViewProps) {
  const steps = STEPS_BY_LANG[lang] ?? STEPS_BY_LANG.en;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState(-1);
  const [pageProgress, setPageProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<{
    fileName: string;
    bytes: Uint8Array;
    pages: string[];
    ex: TenderExtraction;
    spec: TenderSpec;
  } | null>(null);
  const [edits, setEdits] = useState<Editable | null>(null);

  const runPipeline = async (fileName: string, getBytes: () => Promise<Uint8Array>) => {
    if (running) return;
    setRunning(true);
    setError(null);
    setResult(null);
    setPageProgress(null);
    try {
      setStepIndex(0);
      const bytes = await getBytes();
      if (!looksLikePdf(bytes)) throw new Error("That file is not a PDF.");

      setStepIndex(1);
      const pages = await readPdfPages(bytes, (done, total) => setPageProgress({ done, total }));

      setStepIndex(2);
      const ex = extractTender(pages);
      const id = `pdf-${Date.now().toString(36)}`;
      const spec = buildTenderSpec(ex, pages, {
        id,
        fileName,
        pdfUrl: "",
        pdfFileId: newFileId("tender"),
      });

      setStepIndex(3);
      runDeterministicAudit(company, vaultDocs, spec, false);

      setStepIndex(4);
      setResult({ fileName, bytes, pages, ex, spec });
      setEdits({
        bid_end_date: spec.bid_end_date,
        bid_validity_days: spec.unknown_fields?.includes("bid_validity_days") ? "" : String(spec.bid_validity_days),
        emd_amount_inr: spec.unknown_fields?.includes("emd_amount_inr") ? "" : String(spec.emd_amount_inr),
        min_turnover_lakhs: spec.unknown_fields?.includes("min_turnover_lakhs") ? "" : String(spec.min_turnover_lakhs),
        min_experience_years: spec.unknown_fields?.includes("min_experience_years") ? "" : String(spec.min_experience_years),
        min_single_work_order_lakhs: spec.unknown_fields?.includes("min_single_work_order_lakhs") ? "" : String(spec.min_single_work_order_lakhs),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that PDF.");
      setStepIndex(-1);
    } finally {
      setRunning(false);
    }
  };

  const handleFile = (file: File) => {
    void runPipeline(file.name, async () => new Uint8Array(await file.arrayBuffer()));
  };

  const handleSample = (t: TenderSpec) => {
    void runPipeline(t.pdf_url.split("/").pop() ?? "sample.pdf", async () => {
      const r = await fetch(t.pdf_url);
      if (!r.ok) throw new Error("Could not load the sample PDF.");
      return new Uint8Array(await r.arrayBuffer());
    });
  };

  // The tender with the seller's corrections applied
  const finalSpec = useMemo(() => {
    if (!result || !edits) return null;
    const spec: TenderSpec = { ...result.spec, unknown_fields: [...(result.spec.unknown_fields ?? [])] };
    const typed: string[] = [];
    const apply = (key: keyof Editable, field: TenderFieldKey, parse: (v: string) => number | string | null) => {
      const raw = edits[key].trim();
      const original = result.spec.unknown_fields?.includes(field) ? "" : String((result.spec as unknown as Record<string, unknown>)[key] ?? "");
      if (raw === original) return;
      const v = raw === "" ? null : parse(raw);
      if (v === null) return;
      (spec as unknown as Record<string, unknown>)[key] = v;
      spec.unknown_fields = spec.unknown_fields!.filter((k) => k !== field);
      typed.push(EDIT_FIELDS.find((f) => f.key === key)!.label.toLowerCase());
    };
    const num = (v: string) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
    apply("bid_end_date", "bid_end_date", (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null));
    apply("bid_validity_days", "bid_validity_days", num);
    apply("emd_amount_inr", "emd_amount_inr", num);
    apply("min_turnover_lakhs", "min_turnover_lakhs", num);
    apply("min_experience_years", "min_experience_years", num);
    apply("min_single_work_order_lakhs", "min_single_work_order_lakhs", num);
    if (typed.length) {
      spec.extraction_notes = [...(spec.extraction_notes ?? []), `You typed: ${typed.join(", ")}.`];
    }
    return spec;
  }, [result, edits]);

  const preview = useMemo(
    () => (finalSpec ? runDeterministicAudit(company, vaultDocs, finalSpec, false) : null),
    [finalSpec, company, vaultDocs]
  );

  const rows = result ? describeExtraction(result.ex) : [];
  const foundCount = rows.filter((r) => r.value !== null).length;

  const progressPct =
    stepIndex < 0 ? 0 : Math.round(((stepIndex + (stepIndex === 1 && pageProgress ? pageProgress.done / pageProgress.total : 1)) / steps.length) * 100);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={running}
            onClick={() => setResult(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3.5 py-1.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332] hover:text-[#1B4332] transition disabled:opacity-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {tr(lang, "choose_another_pdf")}
          </button>
        </div>
      )}

      <div className="text-center space-y-2 pt-1">
        <span className="inline-block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1B4332]">
          {tr(lang, "new_bid_kicker")}
        </span>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#111312]">
          {result ? tr(lang, "new_bid_review_title") : tr(lang, "new_bid_title")}
        </h1>
        <p className="mx-auto max-w-xl text-xs sm:text-sm text-[#5A574F]">
          {result ? tr(lang, "new_bid_review_intro") : tr(lang, "new_bid_intro")}
        </p>
      </div>

      {!result && (
        <div className="editorial-card rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 space-y-4">
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = "";
                }}
              />

              <button
                type="button"
                disabled={running}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFile(f);
                }}
                className={`flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                  isDragging
                    ? "border-[#1B4332] bg-[#EBF5EF]"
                    : "border-[#C7BDA9] bg-[#EFE8DC]/55 hover:border-[#1B4332] hover:bg-[#EFE8DC]"
                } disabled:opacity-60`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FDFBF7] border border-[#E2DACB] text-[#1B4332]">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <p className="mt-3 text-xs font-semibold text-[#111312]">
                  {tr(lang, "drop_bid_pdf")}
                </p>
                <span className="mt-3 inline-flex items-center rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0]">
                  {tr(lang, "browse_pdf")}
                </span>
              </button>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                  {tr(lang, "or_try_sample")}
                </div>
                <div className="space-y-2">
                  {SAMPLE_TENDERS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      disabled={running}
                      onClick={() => handleSample(t)}
                      className="w-full rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-3 text-left text-[#111312] transition hover:border-[#1B4332]/50 disabled:opacity-60"
                    >
                      <div className="flex items-center gap-2 text-xs font-mono-code font-semibold">
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        {t.gem_bid_number}
                      </div>
                      <div className="mt-1 text-[11px] opacity-85">
                        {t.buyer_name.match(/\(([A-Za-z.&]{2,8})\)/)?.[1]?.toUpperCase() ?? t.buyer_name} · {t.total_pages} pp · read by the real PDF reader
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-[#111312]">
                    {running ? tr(lang, "reading_bid") : tr(lang, "what_happens")}
                  </h2>
                  <span className="rounded-full border border-[#E2DACB] bg-[#FDFBF7] px-2.5 py-0.5 text-[11px] font-mono-code font-semibold text-[#1B4332]">
                    {running ? `${progressPct}%` : tr(lang, "steps_badge")}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                  <div className="h-full bg-[#1B4332] transition-all duration-300" style={{ width: `${progressPct}%` }} />
                </div>
                <ol className="space-y-2 pt-1">
                  {steps.map((label, idx) => {
                    const done = running && idx < stepIndex;
                    const active = running && idx === stepIndex;
                    return (
                      <li
                        key={label}
                        className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition ${
                          active
                            ? "border border-[#B7DFC7] bg-[#EBF5EF] font-semibold text-[#1B4332]"
                            : done
                            ? "bg-[#FDFBF7] text-[#1B4332]"
                            : "bg-[#FDFBF7]/60 text-[#5A574F]"
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="h-4 w-4 text-[#1B4332] shrink-0" />
                        ) : active ? (
                          <Loader2 className="h-4 w-4 animate-spin text-[#1B4332] shrink-0" />
                        ) : (
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#D7CEBC] text-[9px] font-mono-code text-[#5A574F]">
                            {idx + 1}
                          </span>
                        )}
                        <span className="leading-snug">
                          {label}
                          {idx === 1 && active && pageProgress ? ` (${pageProgress.done} of ${pageProgress.total})` : ""}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-[#F2CACA] bg-[#FDF2F2] px-3 py-2 text-xs text-[#B93829]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  {error}
                </div>
              )}
              <p className="text-[11px] leading-relaxed text-[#5A574F]">
                {tr(lang, "source_quote_note")}
              </p>
            </div>
          </div>
        </div>
      )}

      {result && edits && finalSpec && preview && (
        <div className="space-y-4">
          <div className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DC] pb-3">
              <div>
                <div className="text-xs font-semibold text-[#111312]">
                  {result.ex.bidNumber?.value ?? result.fileName}
                </div>
                <div className="text-[11px] text-[#5A574F]">
                  {result.fileName} · {result.ex.pageCount} pages · {foundCount} of {rows.length} items found
                </div>
              </div>
              {!result.ex.readable && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F0D19B] bg-[#FEF6E7] px-2.5 py-1 text-[11px] font-semibold text-[#B45309]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  No readable text: probably a scan
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {EDIT_FIELDS.map((f) => {
                const field = f.key as TenderFieldKey;
                const notFound = result.spec.unknown_fields?.includes(field);
                // A zero the bid itself sets ("EMD Required: No", no turnover clause) is not a
                // value the reader "found": say plainly that the bid does not ask for it.
                const zeroInBid =
                  !notFound && f.type === "number" && (result.spec as unknown as Record<string, unknown>)[f.key] === 0;
                return (
                  <label key={f.key} className="block text-xs">
                    <span className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] mb-1">
                      {translateExtractionLabel(f.label, lang)}
                      {notFound ? (
                        <span className="normal-case tracking-normal text-[#B45309]">
                          {tr(lang, "not_found_tag")}
                        </span>
                      ) : zeroInBid ? (
                        <span className="normal-case tracking-normal text-[#5A574F]">
                          {f.key === "emd_amount_inr"
                            ? tr(lang, "not_required_tag")
                            : tr(lang, "bid_sets_none_tag")}
                        </span>
                      ) : (
                        <span className="normal-case tracking-normal text-[#1B4332]">
                          {tr(lang, "found_tag")}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {f.unit === "₹" && <span className="text-[#5A574F]">₹</span>}
                      <input
                        type={f.type}
                        inputMode={f.type === "number" ? "decimal" : undefined}
                        value={edits[f.key]}
                        onChange={(e) => setEdits({ ...edits, [f.key]: e.target.value })}
                        className={`w-full rounded-xl border px-3 py-2 text-xs font-medium text-[#111312] tabular-nums-ui ${
                          notFound && !edits[f.key] ? "border-[#F0D19B] bg-[#FEF6E7]" : "border-[#D7CEBC] bg-[#FAF7F0]"
                        }`}
                      />
                      {f.unit && f.unit !== "₹" && <span className="text-[#5A574F]">{f.unit}</span>}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {(result.spec.extraction_notes ?? []).length > 0 && (
            <ul className="space-y-1.5 rounded-2xl border border-[#F0D19B] bg-[#FEF6E7] px-4 py-3 text-xs text-[#6B3F0A]">
              {(result.spec.extraction_notes ?? []).map((n) => (
                <li key={n} className="flex gap-2">
                  <CircleHelp className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{n}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="editorial-card rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
              {tr(lang, "everything_found_heading")}
            </h2>
            <ul className="divide-y divide-[#EFE8DC]">
              {rows.filter((r) => r.value !== null).map((r) => (
                <li key={r.label} className="py-2 text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold text-[#111312]">
                      {translateExtractionLabel(r.label, lang)}
                    </span>
                    {r.value !== null ? (
                      <span className="tabular-nums-ui text-[#1B4332] font-semibold">
                        {r.value} <span className="font-normal text-[#5A574F]">· p.{r.page}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#8C877C]">
                        <CircleHelp className="h-3 w-3" /> not found
                      </span>
                    )}
                  </div>
                  {r.quote && (
                    <p className="mt-0.5 text-[11px] leading-snug text-[#5A574F] line-clamp-2">“{r.quote}”</p>
                  )}
                </li>
              ))}
              {rows.some((r) => r.value === null) && (
                <li className="py-2 text-xs text-[#5A574F]">
                  <span className="font-semibold text-[#111312]">Not found in this bid: </span>
                  {rows.filter((r) => r.value === null).map((r) => r.label).join(" · ")}
                </li>
              )}
              <li className="py-2 text-xs">
                <span className="font-semibold text-[#111312]">Declarations asked for</span>
                <span className="ml-2 text-[#5A574F]">
                  {result.ex.declarations.length
                    ? result.ex.declarations.map((d) => `${d.label} (p.${d.page})`).join(", ")
                    : "none found"}
                </span>
              </li>
              <li className="py-2 text-xs">
                <span className="font-semibold text-[#111312]">Buyer clauses vs GeM&apos;s banned list</span>
                <span className="ml-2 text-[#5A574F]">
                  {!result.spec.atc_review
                    ? "no GeM Disclaimer list found in this PDF"
                    : result.spec.atc_review.flags.length
                    ? `${result.spec.atc_review.flags.length} may conflict: ${result.spec.atc_review.flags
                        .map((f) => `${f.label.toLowerCase()} (p.${f.page}, item ${f.rule.n})`)
                        .join("; ")}`
                    : `none of ${result.spec.atc_review.banned.length} banned kinds found (p.${result.spec.atc_review.disclaimerPage})`}
                </span>
              </li>
              {result.spec.atc_review && (
                <li className="py-2 text-xs">
                  <span className="font-semibold text-[#111312]">Bid details vs buyer&apos;s ATC</span>
                  <span className="ml-2 text-[#5A574F]">
                    {result.spec.atc_review.conflicts?.length
                      ? `${result.spec.atc_review.conflicts.length} mismatch${result.spec.atc_review.conflicts.length === 1 ? "" : "es"}: ${result.spec.atc_review.conflicts
                          .map((c) => `${c.label}: ${c.bidField.value} vs ${c.atc.value} (p.${c.atc.page})`)
                          .join("; ")}`
                      : "no turnover, experience or MSE-exemption clause differs from the bid fields"}
                  </span>
                </li>
              )}
              {result.spec.atc_review?.paymentTerm && (
                <li className="py-2 text-xs">
                  <span className="font-semibold text-[#111312]">Payment term in the buyer&apos;s ATC</span>
                  <span className="ml-2 text-[#5A574F]">
                    {result.spec.atc_review.paymentTerm.days} days (p.{result.spec.atc_review.paymentTerm.page}): &ldquo;
                    {result.spec.atc_review.paymentTerm.quote}&rdquo;
                  </span>
                </li>
              )}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] px-4 py-3 text-xs">
            <span className="tabular-nums-ui text-[#111312]">
              {tr(lang, "preview_against_vault")}:{" "}
              <strong className="text-[#1B4332]">
                {tr(lang, "passed_count", { n: preview.pass_count })}
              </strong>{" "}
              ·{" "}
              <strong className="text-[#B93829]">
                {tr(lang, preview.fail_count === 1 ? "blocker_one" : "blocker_many", {
                  n: preview.fail_count,
                })}
              </strong>{" "}
              ·{" "}
              <strong className="text-[#B45309]">
                {tr(lang, "need_review_count", { n: preview.verify_count })}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => onAuditComplete({ tender: finalSpec, pdfBytes: result.bytes })}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#111312] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#1B4332] transition"
            >
              {tr(lang, "run_the_audit")}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
