"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, FileUp, Loader2 } from "lucide-react";
import type { AuditReport, CompanyProfile, DocType, TenderSpec, VaultDocument } from "@/lib/types";
import { diffDaysISO, formatDisplayDate, todayISO } from "@/lib/rulesEngine";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { evaluateVaultDoc } from "@/lib/vaultStatus";
import { extractDocFields, gstinCheckDigitOk, type DocFields } from "@/lib/docExtractor";
import { looksLikePdf, readPdfPages } from "@/lib/pdfText";
import { recognizeImageText } from "@/lib/ocrExtractor";
import { newFileId, openStoredFile, putFile } from "@/lib/storage";
import { uploadVaultFileToStorage, type SyncMode } from "@/lib/sync";
import { DOC_MISSING_HINT, DOC_NAMES, DOC_ORDER, shortBuyer } from "./sellerCopy";
import { StatusMark, Toast, btnPrimary, btnSecondary, type Tone } from "./ui";

interface DocumentsViewProps {
  company: CompanyProfile;
  onUpdateCompany: (c: CompanyProfile) => void;
  vaultDocs: VaultDocument[];
  onUpdateVaultDoc: (d: VaultDocument) => void;
  tender: TenderSpec;
  report: AuditReport;
  syncMode: SyncMode;
  highlightedDocType: DocType | null;
  onSeeResult: () => void;
}

/** What the seller checks before a file is saved. Strings while editing. */
interface Draft {
  stage: "reading" | "review";
  progress: string;
  docType: DocType;
  fileName: string;
  fileSizeKb: number;
  mime: string;
  bytes: Uint8Array;
  readable: boolean;
  sourceKind: "pdf" | "ocr" | "manual";
  extractedText: string;
  fields: DocFields | null;
  issueDate: string;
  expiryDate: string;
  pan: string;
  gstin: string;
  udyam: string;
  nicCodes: string;
  udin: string;
  turnoverLakhs: string;
  orderValueLakhs: string;
  buyer: string;
}

function typeFromFileName(name: string): DocType | null {
  const n = name.toLowerCase();
  if (n.includes("iso") || n.includes("9001")) return "iso";
  if (n.includes("udyam") || n.includes("msme")) return "udyam";
  if (n.includes("gst")) return "gst";
  if (n.includes("pan")) return "pan";
  if (n.includes("turnover") || n.includes("udin")) return "ca_turnover";
  if (n.includes("bis")) return "bis";
  if (/work|order|crac|\bpo\b/.test(n)) return "work_order";
  return null;
}

/** Plain status line for one document, measured against the bid being checked. */
function docStatus(doc: VaultDocument, cutoff: string, buyer: string): { tone: Tone; text: string } {
  const ev = evaluateVaultDoc(doc, cutoff);
  const ends = doc.expiry_date ? formatDisplayDate(doc.expiry_date) : "";
  switch (ev.status) {
    case "blocker":
      return ev.daysLeft !== null && ev.daysLeft <= 0
        ? { tone: "stop", text: `Ended on ${ends}. Upload the renewed one.` }
        : { tone: "stop", text: `Ends ${ends}. The ${buyer} bid needs it valid till ${formatDisplayDate(cutoff)}.` };
    case "pending":
      return {
        tone: "check",
        text: doc.doc_type === "work_order" ? "Confirm you have the buyer's receipt (CRAC) for this order." : "Check the details we read.",
      };
    case "expiring":
      return { tone: "check", text: `Ends ${ends}, in ${ev.daysLeft} days. Renew it soon.` };
    case "valid":
      return { tone: "go", text: `Valid till ${ends}.` };
    default:
      return { tone: "go", text: "No end date." };
  }
}

export default function DocumentsView({
  company,
  onUpdateCompany,
  vaultDocs,
  onUpdateVaultDoc,
  tender,
  report,
  syncMode,
  highlightedDocType,
  onSeeResult,
}: DocumentsViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const targetType = useRef<DocType | null>(null);
  const uploadRef = useRef<HTMLElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedDocType) return;
    const el = document.getElementById(`doc-${highlightedDocType}`);
    el?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [highlightedDocType]);

  const cutoff = report.required_cert_valid_until;
  const buyer = shortBuyer(tender).split(",")[0];
  const byType = new Map(vaultDocs.map((d) => [d.doc_type, d]));
  const extra = vaultDocs.filter((d) => !DOC_ORDER.includes(d.doc_type));
  const attention = DOC_ORDER.map((t) => byType.get(t))
    .filter((d): d is VaultDocument => Boolean(d))
    .map((d) => evaluateVaultDoc(d, cutoff))
    .filter((e) => e.needsAttention);
  const needWork = attention.length;
  const anyStop = attention.some((e) => e.status === "blocker");

  const noFiles = vaultDocs.filter((d) => !d.file_id && !d.storage_url).length;

  const pick = (type: DocType | null, camera = false) => {
    targetType.current = type;
    (camera ? cameraRef : fileRef).current?.click();
  };

  const readFile = async (file: File, preferred: DocType | null) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = looksLikePdf(bytes);
    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);
    const base: Draft = {
      stage: "reading",
      progress: isPdf ? "Reading the PDF…" : isImage ? "Reading the photo…" : "Opening the file…",
      docType: preferred ?? typeFromFileName(file.name) ?? "udyam",
      fileName: file.name,
      fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
      mime: file.type || (isPdf ? "application/pdf" : isImage ? "image/png" : "application/octet-stream"),
      bytes,
      readable: false,
      sourceKind: "manual",
      extractedText: "",
      fields: null,
      issueDate: "",
      expiryDate: "",
      pan: "",
      gstin: "",
      udyam: "",
      nicCodes: "",
      udin: "",
      turnoverLakhs: "",
      orderValueLakhs: "",
      buyer: "",
    };
    setDraft(base);
    uploadRef.current?.scrollIntoView({ block: "start" });

    let fields: DocFields | null = null;
    let text = "";
    let sourceKind: Draft["sourceKind"] = "manual";
    try {
      if (isPdf) {
        const pages = await readPdfPages(bytes, (done, total) =>
          setDraft((d) => (d ? { ...d, progress: `Reading page ${done} of ${total}…` } : d))
        );
        text = pages.join("\n").trim();
        fields = extractDocFields(text);
        if (fields.textChars > 40) sourceKind = "pdf";
      } else if (isImage) {
        text = await recognizeImageText(file, (pct) =>
          setDraft((d) => (d ? { ...d, progress: `Reading the photo… ${pct}%` } : d))
        );
        if (text) {
          fields = extractDocFields(text);
          if (fields.textChars > 15) sourceKind = "ocr";
        }
      }
    } catch {
      fields = null;
    }
    const readable = sourceKind !== "manual";
    setDraft({
      ...base,
      stage: "review",
      progress: "",
      docType: preferred ?? (readable ? fields?.detectedType : null) ?? base.docType,
      readable,
      sourceKind,
      extractedText: text,
      fields: readable ? fields : null,
      issueDate: fields?.issueDate?.value ?? "",
      expiryDate: fields?.expiryDate?.value ?? "",
      pan: fields?.pan?.value ?? "",
      gstin: fields?.gstin?.value ?? "",
      udyam: fields?.udyam?.value ?? "",
      nicCodes: fields?.nicCodes?.value.join(", ") ?? "",
      udin: fields?.udin?.value ?? "",
      turnoverLakhs: fields?.turnoverLakhs ? String(fields.turnoverLakhs.value) : "",
      orderValueLakhs: fields?.orderValueLakhs ? String(fields.orderValueLakhs.value) : "",
      buyer: fields?.buyer?.value ?? "",
    });
  };

  const onPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const t = targetType.current;
    targetType.current = null;
    e.target.value = "";
    if (file) void readFile(file, t);
  };

  const save = async () => {
    if (!draft || draft.stage !== "review") return;
    const u = draft;
    setSaving(true);
    try {
      const fileId = newFileId(u.docType);
      await putFile(fileId, { name: u.fileName, mime: u.mime, bytes: u.bytes });
      const uploaded =
        syncMode === "database"
          ? await uploadVaultFileToStorage(new Blob([new Uint8Array(u.bytes)], { type: u.mime }), u.fileName, u.docType)
          : null;
      const existing = byType.get(u.docType);
      const nic = u.nicCodes.match(/\d{4}/g) ?? [];
      const turnover = parseFloat(u.turnoverLakhs);
      const orderValue = parseFloat(u.orderValueLakhs);
      const summary = [
        u.pan && `PAN ${u.pan}`,
        u.gstin && `GSTIN ${u.gstin}`,
        u.udyam && `Udyam ${u.udyam}`,
        nic.length ? `NIC ${nic.join(", ")}` : "",
        Number.isFinite(turnover) && `Average turnover ₹${turnover.toFixed(2)} lakh`,
        u.udin && `UDIN ${u.udin}`,
        Number.isFinite(orderValue) && `Order value ₹${orderValue.toFixed(2)} lakh`,
        u.buyer && `Buyer ${u.buyer}`,
        u.expiryDate && `valid till ${formatDisplayDate(u.expiryDate)}`,
        u.sourceKind === "ocr" ? "read from a photo" : u.sourceKind === "pdf" ? "read from the PDF" : "typed in",
      ]
        .filter(Boolean)
        .join(" · ");
      onUpdateVaultDoc({
        ...(existing ?? {
          id: `doc-${u.docType}-${Date.now().toString(36)}`,
          title: DOC_NAMES[u.docType],
          udin_number: null,
          verified_by_user: true,
          extracted_summary: "",
        }),
        doc_type: u.docType,
        file_name: u.fileName,
        file_size_kb: uploaded?.file_size_kb ?? u.fileSizeKb,
        file_id: fileId,
        mime: uploaded?.mime ?? u.mime,
        storage_bucket: uploaded?.storage_bucket,
        storage_path: uploaded?.storage_path,
        storage_url: uploaded?.storage_url,
        extracted_text: u.extractedText || existing?.extracted_text,
        issue_date: u.issueDate || todayISO(),
        expiry_date: u.expiryDate || null,
        udin_number: u.udin || null,
        verified_by_user: true,
        verified_on: todayISO(),
        extracted_summary: summary,
        extracted_pan: u.pan || existing?.extracted_pan,
        extracted_gstin: u.gstin || existing?.extracted_gstin,
        extracted_nic_codes: nic.length ? nic : existing?.extracted_nic_codes,
        enterprise_type: u.fields?.enterpriseType?.value ?? existing?.enterprise_type,
        major_activity: u.fields?.majorActivity?.value ?? existing?.major_activity,
        turnover_lakhs: Number.isFinite(turnover) ? turnover : existing?.turnover_lakhs,
        work_order_value_lakhs: Number.isFinite(orderValue) ? orderValue : existing?.work_order_value_lakhs,
        buyer_name: u.buyer || existing?.buyer_name,
      });
      const profile = { ...company };
      let changed = false;
      if (u.docType === "ca_turnover" && Number.isFinite(turnover) && Math.abs(turnover - company.avg_turnover_lakhs) >= 0.01) {
        profile.avg_turnover_lakhs = turnover;
        changed = true;
      }
      if (u.docType === "udyam" && nic.length && nic.join(",") !== company.nic_codes.join(",")) {
        profile.nic_codes = nic;
        changed = true;
      }
      if (changed) onUpdateCompany(profile);
      setDraft(null);
      setToast(`${DOC_NAMES[u.docType]} saved. Your bid result is updated.`);
    } catch {
      setToast("Could not save the file in this browser. Storage may be full or blocked.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDoc = (doc: VaultDocument) => {
    onUpdateVaultDoc({ ...doc, verified_by_user: true, verified_on: todayISO() });
    setToast(
      doc.doc_type === "work_order" ? "Noted: you have the receipt. Your bid result is updated." : `${DOC_NAMES[doc.doc_type]} confirmed.`
    );
  };

  const view = async (doc: VaultDocument) => {
    if (doc.storage_url) {
      window.open(doc.storage_url, "_blank", "noopener");
      return;
    }
    if (doc.file_id && (await openStoredFile(doc.file_id))) return;
    setToast("There is no file for this record yet. Use Replace to add one.");
  };

  return (
    <div className="space-y-10">
      <section className="space-y-2">
        <h1 className="w-wide text-[30px] font-semibold leading-tight tracking-[-0.01em]">Your documents</h1>
        <p className="max-w-[56ch] text-[17px] text-[var(--muted)]">
          Add each document once. We read the dates and numbers for you and use them for every bid.
        </p>
      </section>

      <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={onPicked} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPicked} />

      <section ref={uploadRef} aria-label="Add a document" className="scroll-mt-6">
        {draft?.stage === "reading" ? (
          <div className="flex items-center gap-3 rounded-3xl bg-[var(--quiet)] px-6 py-7 text-[16px]" role="status">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--stamp)]" aria-hidden />
            <span className="font-semibold">{draft.fileName}</span>
            <span className="text-[var(--muted)]">{draft.progress}</span>
          </div>
        ) : draft ? (
          <ReviewPanel draft={draft} setDraft={setDraft} company={company} saving={saving} onSave={save} onCancel={() => setDraft(null)} />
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
              if (f) void readFile(f, null);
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
                <div className="text-[18px] font-semibold">Add a document</div>
                <p className="text-[15px] text-[var(--muted)]">A PDF, or a clear photo of the certificate. Drop it here or choose it.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => pick(null)} className={btnPrimary}>
                Choose a file
              </button>
              <button type="button" onClick={() => pick(null, true)} className={`${btnSecondary} sm:hidden`}>
                <Camera className="h-4 w-4" aria-hidden />
                Take a photo
              </button>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="doc-list">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="doc-list" className="text-[15px] font-semibold text-[var(--muted)]">
            Checked against the {buyer} bid
          </h2>
          {needWork > 0 && (
            <span className={`text-[15px] font-semibold ${anyStop ? "text-[var(--stop)]" : "text-[var(--check)]"}`}>
              {needWork === 1 ? "1 needs your attention" : `${needWork} need your attention`}
            </span>
          )}
        </div>
        {noFiles > 0 && (
          <p className="mb-3 text-[14px] text-[var(--muted)]">
            {noFiles === vaultDocs.length ? "These are demo records with no files yet." : `${noFiles === 1 ? "1 record has" : `${noFiles} records have`} no file yet.`}{" "}
            Replace them with your own documents to put them in your packet.
          </p>
        )}
        <ul>
          {[...DOC_ORDER.map((t) => ({ type: t, doc: byType.get(t) ?? null })), ...extra.map((d) => ({ type: d.doc_type, doc: d }))].map(
            ({ type, doc }) => {
              const st = doc ? docStatus(doc, cutoff, buyer) : { tone: "none" as Tone, text: DOC_MISSING_HINT[type] };
              const highlighted = highlightedDocType === type;
              const hasFile = Boolean(doc?.file_id || doc?.storage_url);
              return (
                <li
                  key={doc?.id ?? type}
                  id={`doc-${type}`}
                  className={`flex scroll-mt-24 gap-3 border-t border-[var(--line)] py-4 ${
                    highlighted ? "-mx-4 rounded-2xl border-transparent bg-[#EEEFF8] px-4" : ""
                  }`}
                >
                  <StatusMark
                    tone={st.tone}
                    label={st.tone === "stop" ? "Problem" : st.tone === "check" ? "Check" : st.tone === "go" ? "Fine" : "Not added"}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-semibold leading-snug">{DOC_NAMES[type]}</div>
                    <div
                      className={`text-[15px] ${
                        st.tone === "stop" ? "text-[var(--stop)]" : st.tone === "check" ? "text-[var(--check)]" : "text-[var(--muted)]"
                      }`}
                    >
                      {doc ? st.text : `Not added. ${st.text}`}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-start justify-end gap-2">
                    {doc && st.tone === "check" && !doc.verified_by_user && (
                      <button type="button" onClick={() => confirmDoc(doc)} className={btnSecondary}>
                        {doc.doc_type === "work_order" ? "Yes, I have it" : "Looks right"}
                      </button>
                    )}
                    {doc && hasFile && (
                      <button type="button" onClick={() => void view(doc)} className={`${btnSecondary} hidden sm:inline-flex`}>
                        View
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => pick(type)}
                      className={st.tone === "stop" ? btnPrimary : btnSecondary}
                      aria-label={`${doc ? "Replace" : "Add"} ${DOC_NAMES[type]}`}
                    >
                      {doc ? "Replace" : "Add"}
                    </button>
                  </div>
                </li>
              );
            }
          )}
        </ul>
      </section>

      {toast && (
        <Toast
          message={toast}
          actionLabel="See result"
          onAction={() => {
            setToast(null);
            onSeeResult();
          }}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

function ReviewPanel({
  draft,
  setDraft,
  company,
  saving,
  onSave,
  onCancel,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  company: CompanyProfile;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const f = draft.fields;
  const norm = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const warnings: string[] = [];
  if (draft.pan && norm(draft.pan) !== norm(company.pan)) warnings.push(`The PAN on this file (${draft.pan}) is not your company PAN (${company.pan}).`);
  if (draft.gstin && norm(draft.gstin) !== norm(company.gstin)) warnings.push(`The GSTIN on this file is not your company GSTIN (${company.gstin}).`);
  if (draft.gstin && draft.gstin.length === 15 && !gstinCheckDigitOk(draft.gstin)) warnings.push("This GSTIN fails its check digit, so it probably has a typo.");
  if (draft.expiryDate && diffDaysISO(REFERENCE_TODAY, draft.expiryDate) <= 0) warnings.push(`This certificate ended on ${formatDisplayDate(draft.expiryDate)}.`);

  const hint = (found: { snippet: string } | undefined) =>
    !draft.readable ? "Type it from the document." : found ? `Found in your file: “${found.snippet.slice(0, 90)}”` : "Not found in the file. Type it.";

  return (
    <div className="rounded-3xl border-2 border-[var(--stamp)] px-6 py-6 sm:px-8">
      <h2 className="text-[20px] font-semibold">
        {draft.readable ? "Check what we read" : "We could not read this file"}
      </h2>
      <p className="mt-1 text-[15px] text-[var(--muted)]">
        {draft.readable
          ? `From ${draft.fileName}${draft.sourceKind === "ocr" ? ", read from the photo" : ""}. Correct anything that is wrong, then save.`
          : `Type the details from ${draft.fileName}, then save.`}
      </p>

      {warnings.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-2xl bg-[var(--check-bg)] px-4 py-3 text-[15px] text-[var(--check)]">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Which document is it?" note={f?.typeReason ? `We think so because: ${f.typeReason}.` : undefined}>
          <select value={draft.docType} onChange={(e) => set({ docType: e.target.value as DocType })} className="seller-input">
            {DOC_ORDER.map((t) => (
              <option key={t} value={t}>
                {DOC_NAMES[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Valid till (leave empty if it has no end date)" note={hint(f?.expiryDate)}>
          <input type="date" value={draft.expiryDate} onChange={(e) => set({ expiryDate: e.target.value })} className="seller-input" />
        </Field>
        {draft.docType === "pan" && (
          <Field label="PAN" note={hint(f?.pan)}>
            <input value={draft.pan} onChange={(e) => set({ pan: e.target.value.toUpperCase() })} className="seller-input" />
          </Field>
        )}
        {draft.docType === "gst" && (
          <Field label="GSTIN" note={hint(f?.gstin)}>
            <input value={draft.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} className="seller-input" />
          </Field>
        )}
        {draft.docType === "udyam" && (
          <>
            <Field label="Udyam number" note={hint(f?.udyam)}>
              <input value={draft.udyam} onChange={(e) => set({ udyam: e.target.value.toUpperCase() })} className="seller-input" />
            </Field>
            <Field label="Activity codes (NIC, 4 digits each)" note={hint(f?.nicCodes)}>
              <input value={draft.nicCodes} onChange={(e) => set({ nicCodes: e.target.value })} className="seller-input" />
            </Field>
          </>
        )}
        {draft.docType === "ca_turnover" && (
          <>
            <Field label="Average turnover (₹ lakh)" note={hint(f?.turnoverLakhs)}>
              <input inputMode="decimal" value={draft.turnoverLakhs} onChange={(e) => set({ turnoverLakhs: e.target.value })} className="seller-input" />
            </Field>
            <Field label="UDIN (18 characters)" note={hint(f?.udin)}>
              <input value={draft.udin} onChange={(e) => set({ udin: e.target.value.toUpperCase() })} className="seller-input" />
            </Field>
          </>
        )}
        {draft.docType === "work_order" && (
          <>
            <Field label="Order value (₹ lakh)" note={hint(f?.orderValueLakhs)}>
              <input inputMode="decimal" value={draft.orderValueLakhs} onChange={(e) => set({ orderValueLakhs: e.target.value })} className="seller-input" />
            </Field>
            <Field label="Buyer" note={hint(f?.buyer)}>
              <input value={draft.buyer} onChange={(e) => set({ buyer: e.target.value })} className="seller-input" />
            </Field>
          </>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={onSave} disabled={saving} className={btnPrimary}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Save document
        </button>
        <button type="button" onClick={onCancel} className={btnSecondary}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Field({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-semibold">{label}</span>
      {children}
      {note && <span className="mt-1 block text-[13px] leading-snug text-[var(--muted)]">{note}</span>}
    </label>
  );
}
