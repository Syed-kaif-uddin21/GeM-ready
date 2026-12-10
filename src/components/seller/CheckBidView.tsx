"use client";

import React, { useMemo, useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import type { CompanyProfile, OverallVerdict, TenderFieldKey, TenderSpec, VaultDocument } from "@/lib/types";
import { readPdfPages, looksLikePdf } from "@/lib/pdfText";
import { buildTenderSpec, describeExtraction, extractTender, type TenderExtraction } from "@/lib/tenderExtractor";
import { newFileId } from "@/lib/storage";
import { formatDisplayDate } from "@/lib/rulesEngine";
import { SAMPLE_TENDERS } from "@/lib/mockData";
import { closesIn, shortBuyer, stampWords } from "./sellerCopy";
import { StatusMark, btnPrimary, btnSecondary } from "./ui";

export interface BidRow {
  id: string;
  label: string;
  bidNumber: string;
  verdict: OverallVerdict;
  daysLeft: number;
  isSample: boolean;
}

interface CheckBidViewProps {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  bids: BidRow[];
  activeBidId: string;
  onOpenBid: (id: string) => void;
  onBidRead: (payload: { tender: TenderSpec; pdfBytes: Uint8Array }) => void | Promise<void>;
}

type Editable = Partial<Record<"bid_end_date" | "bid_validity_days" | "min_turnover_lakhs" | "min_experience_years" | "min_single_work_order_lakhs" | "emd_amount_inr", string>>;

const ASK_IF_MISSING: { key: keyof Editable; field: TenderFieldKey; label: string; type: "date" | "number" }[] = [
  { key: "bid_end_date", field: "bid_end_date", label: "Bid end date", type: "date" },
  { key: "bid_validity_days", field: "bid_validity_days", label: "Offer validity (days)", type: "number" },
  { key: "emd_amount_inr", field: "emd_amount_inr", label: "EMD amount (₹)", type: "number" },
  { key: "min_turnover_lakhs", field: "min_turnover_lakhs", label: "Minimum average turnover (₹ lakh)", type: "number" },
  { key: "min_experience_years", field: "min_experience_years", label: "Experience asked (years)", type: "number" },
  { key: "min_single_work_order_lakhs", field: "min_single_work_order_lakhs", label: "Value of one similar past order (₹ lakh)", type: "number" },
];

export default function CheckBidView({ bids, activeBidId, onOpenBid, onBidRead }: CheckBidViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState<{ fileName: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ fileName: string; bytes: Uint8Array; ex: TenderExtraction; spec: TenderSpec } | null>(null);
  const [edits, setEdits] = useState<Editable>({});
  const [sending, setSending] = useState(false);

  const run = async (fileName: string, getBytes: () => Promise<Uint8Array>) => {
    if (reading) return;
    setError(null);
    setResult(null);
    setReading({ fileName, text: "Opening the PDF…" });
    try {
      const bytes = await getBytes();
      if (!looksLikePdf(bytes)) throw new Error("That file is not a PDF. Choose the bid PDF you downloaded from GeM.");
      const pages = await readPdfPages(bytes, (done, total) => setReading({ fileName, text: `Reading page ${done} of ${total}…` }));
      setReading({ fileName, text: "Finding what the bid asks for…" });
      const ex = extractTender(pages);
      if (!ex.bidNumber) {
        throw new Error("This PDF does not look like a GeM bid: we could not find a bid number in it. Choose the bid document you downloaded from GeM.");
      }
      const spec = buildTenderSpec(ex, pages, {
        id: `pdf-${Date.now().toString(36)}`,
        fileName,
        pdfUrl: "",
        pdfFileId: newFileId("tender"),
      });
      setEdits({});
      setResult({ fileName, bytes, ex, spec });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that PDF.");
    } finally {
      setReading(null);
    }
  };

  const onFile = (f: File) => void run(f.name, async () => new Uint8Array(await f.arrayBuffer()));

  const missing = useMemo(
    () => (result ? ASK_IF_MISSING.filter((a) => result.spec.unknown_fields?.includes(a.field)) : []),
    [result]
  );

  const finish = async () => {
    if (!result) return;
    const spec: TenderSpec = { ...result.spec, unknown_fields: [...(result.spec.unknown_fields ?? [])] };
    const typed: string[] = [];
    for (const a of missing) {
      const raw = (edits[a.key] ?? "").trim();
      if (!raw) continue;
      const value = a.type === "date" ? (/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null) : Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Number(raw) : null;
      if (value === null) continue;
      (spec as unknown as Record<string, unknown>)[a.key] = value;
      spec.unknown_fields = spec.unknown_fields!.filter((k) => k !== a.field);
      typed.push(a.label.toLowerCase());
    }
    if (typed.length) spec.extraction_notes = [...(spec.extraction_notes ?? []), `You typed: ${typed.join(", ")}.`];
    setSending(true);
    try {
      await onBidRead({ tender: spec, pdfBytes: result.bytes });
    } finally {
      setSending(false);
    }
  };

  if (result) {
    const rows = describeExtraction(result.ex);
    const show = rows.filter((r) => ["Buyer", "Item", "Bid end date", "EMD", "Minimum average turnover", "Experience required"].includes(r.label));
    return (
      <div className="space-y-8">
        <section className="space-y-2">
          <h1 className="w-wide text-[30px] font-semibold leading-tight tracking-[-0.01em]">We read your bid</h1>
          <p className="text-[17px] text-[var(--muted)]">
            Bid number {result.spec.gem_bid_number}. These are the main things it asks for, with the page each one is on.
          </p>
        </section>

        <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {show.map((r) => (
            <div key={r.label} className="grid grid-cols-1 gap-x-6 py-3 sm:grid-cols-[13rem_1fr]">
              <dt className="text-[15px] text-[var(--muted)]">{r.label}</dt>
              <dd className="text-[16px]">
                {r.value ? (/^\d{4}-\d{2}-\d{2}$/.test(r.value) ? formatDisplayDate(r.value) : r.value) : <span className="text-[var(--check)]">Not found</span>}
                {r.page && <span className="ml-2 text-[14px] text-[var(--muted)]">page {r.page}</span>}
              </dd>
            </div>
          ))}
        </dl>

        {missing.length > 0 && (
          <section className="space-y-4">
            <div>
              <h2 className="text-[18px] font-semibold">We could not find {missing.length === 1 ? "this" : "these"}</h2>
              <p className="text-[15px] text-[var(--muted)]">Type {missing.length === 1 ? "it" : "them"} from the bid if you can. If you skip, the result will ask you to check.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {missing.map((a) => (
                <label key={a.key} className="block">
                  <span className="mb-1.5 block text-[15px] font-semibold">{a.label}</span>
                  <input
                    type={a.type}
                    inputMode={a.type === "number" ? "decimal" : undefined}
                    value={edits[a.key] ?? ""}
                    onChange={(e) => setEdits({ ...edits, [a.key]: e.target.value })}
                    className="seller-input"
                  />
                </label>
              ))}
            </div>
          </section>
        )}

        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => void finish()} disabled={sending} className={btnPrimary}>
            {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            See the result
          </button>
          <button type="button" onClick={() => setResult(null)} className={btnSecondary}>
            Choose another PDF
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <section className="space-y-2">
        <h1 className="w-wide text-[30px] font-semibold leading-tight tracking-[-0.01em]">Check a bid</h1>
        <p className="max-w-[56ch] text-[17px] text-[var(--muted)]">
          Upload the bid PDF you downloaded from GeM. We read it in your browser and check it against your documents.
        </p>
      </section>

      <input
        ref={fileRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />

      {reading ? (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-[var(--quiet)] px-6 py-7 text-[16px]" role="status">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--stamp)]" aria-hidden />
          <span className="font-semibold">{reading.fileName}</span>
          <span className="text-[var(--muted)]">{reading.text}</span>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onFile(f);
          }}
          className={`flex flex-col gap-5 rounded-3xl border-2 border-dashed px-6 py-7 transition sm:flex-row sm:items-center sm:justify-between ${
            dragging ? "border-[var(--stamp)] bg-[#EEEFF8]" : "border-[#CFD0DC] bg-white"
          }`}
        >
          <div className="flex items-start gap-4">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--quiet)] text-[var(--stamp)]">
              <FileUp className="h-6 w-6" aria-hidden />
            </span>
            <div>
              <div className="text-[18px] font-semibold">Upload the bid PDF</div>
              <p className="text-[15px] text-[var(--muted)]">Drop it here or choose it. The file stays on this device.</p>
            </div>
          </div>
          <button type="button" onClick={() => fileRef.current?.click()} className={btnPrimary}>
            Choose the PDF
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-2xl bg-[var(--stop-bg)] px-5 py-4 text-[16px] text-[var(--stop)]">
          {error}
        </p>
      )}

      <section aria-labelledby="demo-bids" className="space-y-1">
        <h2 id="demo-bids" className="text-[15px] font-semibold text-[var(--muted)]">
          No bid to hand? Try a made-up demo bid
        </h2>
        <ul>
          {SAMPLE_TENDERS.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-4 border-t border-[var(--line)] py-4">
              <div className="min-w-0 flex-1">
                <div className="text-[17px] font-semibold">{shortBuyer(t)}</div>
                <div className="text-[15px] text-[var(--muted)]">
                  {t.title}, {t.total_pages} pages
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(reading)}
                onClick={() =>
                  void run(t.pdf_url.split("/").pop() ?? "sample.pdf", async () => {
                    const r = await fetch(t.pdf_url);
                    if (!r.ok) throw new Error("Could not load the demo PDF.");
                    return new Uint8Array(await r.arrayBuffer());
                  })
                }
                className={`${btnSecondary} shrink-0`}
              >
                Read this PDF
              </button>
            </li>
          ))}
        </ul>
      </section>

      {bids.length > 0 && (
        <section aria-labelledby="your-bids" className="space-y-1">
          <h2 id="your-bids" className="text-[15px] font-semibold text-[var(--muted)]">
            Bids you have checked
          </h2>
          <ul>
            {bids.map((b) => (
              <li key={b.id} className="border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => onOpenBid(b.id)}
                  aria-current={b.id === activeBidId ? "true" : undefined}
                  className="flex w-full items-center gap-3 py-4 text-left hover:bg-[var(--quiet)] sm:-mx-3 sm:w-[calc(100%+1.5rem)] sm:rounded-xl sm:px-3"
                >
                  <StatusMark
                    tone={b.verdict === "NO_GO" ? "stop" : b.verdict === "CONDITIONAL" ? "check" : "go"}
                    label={stampWords(b.verdict)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold">
                      {b.label}
                      {b.isSample && <span className="ml-2 text-[13px] font-medium text-[var(--muted)]">demo</span>}
                    </span>
                    <span className="block text-[15px] text-[var(--muted)]">
                      {stampWords(b.verdict)}. {closesIn(b.daysLeft)}.
                    </span>
                  </span>
                  <span className="text-[15px] font-semibold text-[var(--stamp)]">Open</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

