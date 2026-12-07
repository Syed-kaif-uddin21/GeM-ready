"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Building2,
  Camera,
  CheckCircle2,
  FileUp,
  Loader2,
  Sparkles,
  AlertTriangle,
  Eye,
  BellRing,
  Mail,
  Pencil,
  Check,
  X,
  ArrowUpRight,
  ChevronRight,
  SearchX,
  FileText,
  Database,
  Trash2,
} from "lucide-react";
import type {
  AuditReport,
  CompanyProfile,
  DocType,
  TenderSpec,
  VaultDocument,
} from "@/lib/types";
import { addDaysISO, formatDisplayDate, todayISO } from "@/lib/rulesEngine";
import {
  evaluateVaultDoc,
  getVaultDocUsedFor,
  summarizeVaultHealth,
} from "@/lib/vaultStatus";
import {
  extractDocFields,
  gstState,
  gstinCheckDigitOk,
  panHolderType,
  type DocFields,
} from "@/lib/docExtractor";
import { looksLikePdf, readPdfPages } from "@/lib/pdfText";
import { recognizeImageText } from "@/lib/ocrExtractor";
import { uploadVaultFileToStorage, type SyncMode } from "@/lib/sync";
import {
  downloadBlob,
  icsEvent,
  newFileId,
  openStoredFile,
  putFile,
} from "@/lib/storage";

interface MasterVaultViewProps {
  company: CompanyProfile;
  onUpdateCompany: (updated: CompanyProfile) => void;
  vaultDocs: VaultDocument[];
  onUpdateVaultDoc: (doc: VaultDocument) => void;
  onDeleteVaultDoc?: (docId: string) => Promise<void> | void;
  onSeedSampleVault?: () => Promise<void>;
  vaultLoading?: boolean;
  syncMode?: SyncMode;
  tender: TenderSpec;
  report: AuditReport;
  searchQuery: string;
  onClearSearch: () => void;
  onGoToAudit: () => void;
  onJumpToAuditRule: (ruleId: string) => void;
  highlightedDocType?: DocType | null;
}

type VaultFilter = "ALL" | "ATTENTION" | "EXPIRING" | "PENDING";

const DOC_TYPE_LABELS: Record<DocType, string> = {
  udyam: "Udyam Registration Certificate",
  pan: "Company PAN Card",
  gst: "GST Registration Certificate",
  ca_turnover: "CA Audited Turnover Certificate",
  iso: "ISO 9001:2015 Certificate",
  bis: "BIS Quality Certificate",
  work_order: "Past PSU Work Order",
};

function detectDocTypeFromFileName(fileName: string): DocType | null {
  const lower = fileName.toLowerCase();
  if (lower.includes("iso") || lower.includes("9001")) return "iso";
  if (lower.includes("udyam") || lower.includes("msme")) return "udyam";
  if (lower.includes("gst")) return "gst";
  if (lower.includes("pan")) return "pan";
  if (lower.includes("turnover") || lower.includes("udin")) return "ca_turnover";
  if (lower.includes("bis")) return "bis";
  if (/work|order|crac|\bpo\b/.test(lower)) return "work_order";
  return null;
}

const norm = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");
const sameName = (a: string, b: string) => {
  const strip = (t: string) =>
    norm(t).replace(/(PRIVATELIMITED|PVTLTD|LIMITED|LTD|LLP|MS)$/g, "").replace(/^MS/, "");
  return strip(a) === strip(b);
};

/** What the seller checks and edits before a file is saved. Values are strings while editing. */
interface PendingReviewUpload {
  stage: "reading" | "review";
  progress: string;
  docType: DocType;
  explicitType: boolean;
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
  udinNumber: string;
  pan: string;
  gstin: string;
  udyam: string;
  nicCodes: string;
  enterpriseType: string;
  majorActivity: string;
  turnoverLakhs: string;
  orderValueLakhs: string;
  buyer: string;
  applyTurnoverToProfile: boolean;
  applyNicToProfile: boolean;
}

export default function MasterVaultView({
  company,
  onUpdateCompany,
  vaultDocs,
  onUpdateVaultDoc,
  onDeleteVaultDoc,
  onSeedSampleVault,
  vaultLoading = false,
  syncMode = "checking",
  tender,
  report,
  searchQuery,
  onClearSearch,
  onGoToAudit,
  onJumpToAuditRule,
  highlightedDocType = null,
}: MasterVaultViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set by "Replace" / "Upload renewed" buttons so the picked file goes to that card.
  const targetTypeRef = useRef<DocType | null>(null);

  const [filter, setFilter] = useState<VaultFilter>("ALL");
  const [draggingOver, setDraggingOver] = useState(false);
  const [savingUpload, setSavingUpload] = useState(false);
  const [seedingSamples, setSeedingSamples] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Identity turnover deliberate edit state
  const [editingTurnover, setEditingTurnover] = useState(false);
  const [turnoverDraft, setTurnoverDraft] = useState(
    String(company.avg_turnover_lakhs)
  );

  // Inline card extracted-data editor
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docExpiryDraft, setDocExpiryDraft] = useState<string>("");

  // Extraction review step before saving upload
  const [pendingUpload, setPendingUpload] =
    useState<PendingReviewUpload | null>(null);

  // Document Preview modal
  const [previewDoc, setPreviewDoc] = useState<VaultDocument | null>(null);

  useEffect(() => {
    setTurnoverDraft(String(company.avg_turnover_lakhs));
  }, [company.avg_turnover_lakhs]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!previewDoc) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewDoc(null);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [previewDoc]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 7000);
  };

  const health = summarizeVaultHealth(
    vaultDocs,
    report.required_cert_valid_until,
    tender.gem_bid_number
  );

  const caDoc = vaultDocs.find((d) => d.doc_type === "ca_turnover");
  const caTurnover = caDoc?.turnover_lakhs;
  const turnoverMatchesCa =
    caTurnover !== undefined &&
    Math.abs(company.avg_turnover_lakhs - caTurnover) < 0.05;

  const pickFileFor = (docType: DocType | null) => {
    targetTypeRef.current = docType;
    fileInputRef.current?.click();
  };

  /** Reads the real file: PDFs via pdfjs text layer; license/certificate images via Tesseract OCR. */
  const stageFileForReview = async (file: File, preferredType: DocType | null) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = looksLikePdf(bytes);
    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);
    const guessFromName = detectDocTypeFromFileName(file.name);
    const base: PendingReviewUpload = {
      stage: "reading",
      progress: isPdf
        ? "Reading PDF text…"
        : isImage
        ? "Running OCR on license image…"
        : "Opening file…",
      docType: preferredType ?? guessFromName ?? "udyam",
      explicitType: Boolean(preferredType),
      fileName: file.name,
      fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
      mime:
        file.type ||
        (isPdf ? "application/pdf" : isImage ? "image/png" : "application/octet-stream"),
      bytes,
      readable: false,
      sourceKind: "manual",
      extractedText: "",
      fields: null,
      issueDate: "",
      expiryDate: "",
      udinNumber: "",
      pan: "",
      gstin: "",
      udyam: "",
      nicCodes: "",
      enterpriseType: "",
      majorActivity: "",
      turnoverLakhs: "",
      orderValueLakhs: "",
      buyer: "",
      applyTurnoverToProfile: true,
      applyNicToProfile: true,
    };
    setPendingUpload(base);

    let fields: DocFields | null = null;
    let extractedText = "";
    let sourceKind: "pdf" | "ocr" | "manual" = "manual";

    if (isPdf) {
      try {
        const pages = await readPdfPages(bytes, (done, total) =>
          setPendingUpload((p) =>
            p ? { ...p, progress: `Reading page ${done} of ${total}…` } : p
          )
        );
        extractedText = pages.join("\n").trim();
        fields = extractDocFields(extractedText);
        if (fields.textChars > 40) sourceKind = "pdf";
      } catch {
        fields = null;
      }
    } else if (isImage) {
      try {
        extractedText = await recognizeImageText(file, (pct) =>
          setPendingUpload((p) =>
            p ? { ...p, progress: `Extracting text from license image… ${pct}%` } : p
          )
        );
        if (extractedText) {
          fields = extractDocFields(extractedText);
          if (fields.textChars > 15) sourceKind = "ocr";
        }
      } catch {
        fields = null;
      }
    }

    const readable = Boolean(fields && fields.textChars > (isImage ? 15 : 40));
    const docType =
      preferredType ?? (readable ? fields!.detectedType : null) ?? guessFromName ?? "udyam";
    setPendingUpload({
      ...base,
      stage: "review",
      progress: "",
      docType,
      readable,
      sourceKind,
      extractedText,
      fields: readable ? fields : null,
      issueDate: fields?.issueDate?.value ?? "",
      expiryDate: fields?.expiryDate?.value ?? "",
      udinNumber: fields?.udin?.value ?? "",
      pan: fields?.pan?.value ?? "",
      gstin: fields?.gstin?.value ?? "",
      udyam: fields?.udyam?.value ?? "",
      nicCodes: fields?.nicCodes?.value.join(", ") ?? "",
      enterpriseType: fields?.enterpriseType?.value ?? "",
      majorActivity: fields?.majorActivity?.value ?? "",
      turnoverLakhs: fields?.turnoverLakhs ? String(fields.turnoverLakhs.value) : "",
      orderValueLakhs: fields?.orderValueLakhs ? String(fields.orderValueLakhs.value) : "",
      buyer: fields?.buyer?.value ?? "",
    });
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = targetTypeRef.current;
    targetTypeRef.current = null;
    e.target.value = "";
    if (file) void stageFileForReview(file, target);
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void stageFileForReview(file, null);
  };

  const buildSummary = (u: PendingReviewUpload): string => {
    const parts: string[] = [];
    if (u.docType === "udyam") {
      if (u.enterpriseType || u.majorActivity)
        parts.push([u.enterpriseType, u.majorActivity].filter(Boolean).join(" · "));
      if (u.nicCodes) parts.push(`NIC ${u.nicCodes}`);
    }
    if (u.docType === "pan" && u.pan) parts.push(`PAN ${u.pan}`);
    if (u.docType === "gst" && u.gstin) parts.push(`GSTIN ${u.gstin}`);
    if (u.docType === "ca_turnover") {
      if (u.turnoverLakhs) parts.push(`Average turnover ₹${Number(u.turnoverLakhs).toFixed(2)} lakh`);
      if (u.udinNumber) parts.push(`UDIN ${u.udinNumber}`);
    }
    if (u.docType === "work_order") {
      if (u.orderValueLakhs) parts.push(`Order value ₹${Number(u.orderValueLakhs).toFixed(2)} lakh`);
      if (u.buyer) parts.push(`Buyer ${u.buyer}`);
    }
    if (u.expiryDate) parts.push(`valid till ${formatDisplayDate(u.expiryDate)}`);
    parts.push(
      u.sourceKind === "ocr"
        ? "extracted from license image (OCR)"
        : u.readable
        ? "extracted from PDF & verified"
        : "entered manually"
    );
    return parts.join(" · ");
  };

  const handleSaveReviewedUpload = async () => {
    if (!pendingUpload || pendingUpload.stage !== "review") return;
    const u = pendingUpload;
    setSavingUpload(true);
    try {
      const fileId = newFileId(u.docType);
      await putFile(fileId, { name: u.fileName, mime: u.mime, bytes: u.bytes });
      const blob = new Blob([new Uint8Array(u.bytes)], { type: u.mime });
      const uploaded = await uploadVaultFileToStorage(blob, u.fileName, u.docType);
      const existing = vaultDocs.find((d) => d.doc_type === u.docType);
      const nic = u.nicCodes.match(/\d{4}/g) ?? [];
      const turnover = parseFloat(u.turnoverLakhs);
      const orderValue = parseFloat(u.orderValueLakhs);
      const updated: VaultDocument = {
        ...(existing ?? {
          id: `doc-${u.docType}-${Date.now().toString(36)}`,
          doc_type: u.docType,
          title: DOC_TYPE_LABELS[u.docType],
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
        udin_number: u.udinNumber || null,
        verified_by_user: true,
        verified_on: todayISO(),
        extracted_summary: buildSummary(u),
        extracted_pan: u.pan || existing?.extracted_pan,
        extracted_gstin: u.gstin || existing?.extracted_gstin,
        extracted_nic_codes: nic.length ? nic : existing?.extracted_nic_codes,
        enterprise_type: u.enterpriseType || undefined,
        major_activity: u.majorActivity || undefined,
        turnover_lakhs: Number.isFinite(turnover) ? turnover : undefined,
        work_order_value_lakhs: Number.isFinite(orderValue) ? orderValue : existing?.work_order_value_lakhs,
        buyer_name: u.buyer || undefined,
      };
      onUpdateVaultDoc(updated);

      const profile = { ...company };
      let profileChanged = false;
      if (u.docType === "ca_turnover" && u.applyTurnoverToProfile && Number.isFinite(turnover) && Math.abs(turnover - company.avg_turnover_lakhs) >= 0.01) {
        profile.avg_turnover_lakhs = turnover;
        profileChanged = true;
      }
      if (u.docType === "udyam" && u.applyNicToProfile && nic.length && nic.join(",") !== company.nic_codes.join(",")) {
        profile.nic_codes = nic;
        profileChanged = true;
      }
      if (profileChanged) onUpdateCompany(profile);

      showToast(
        uploaded
          ? `Uploaded ${u.fileName} to Supabase Storage (${uploaded.storage_bucket}) & saved to database.`
          : `Saved ${DOC_TYPE_LABELS[u.docType]} to Vault${profileChanged ? " and updated your profile" : ""}.`
      );
      setPendingUpload(null);
    } catch {
      showToast("Could not save the file in this browser (storage blocked or full).");
    } finally {
      setSavingUpload(false);
    }
  };

  /** Calendar reminder 30 days before expiry (or tomorrow if that is already past). */
  const handleReminder = (doc: VaultDocument) => {
    if (!doc.expiry_date) return;
    const thirtyBefore = addDaysISO(doc.expiry_date, -30);
    const date = thirtyBefore > todayISO() ? thirtyBefore : addDaysISO(todayISO(), 1);
    downloadBlob(
      icsEvent({
        date,
        title: `Renew ${doc.title}`,
        description: `${doc.title} expires on ${formatDisplayDate(doc.expiry_date)}. Renew it and upload the new certificate in GeM-Ready before your next bid.`,
      }),
      `renew-${doc.doc_type}-${date}.ics`,
      "text/calendar"
    );
    showToast(`Calendar reminder for ${formatDisplayDate(date)} downloaded. Open the file to add it to your calendar.`);
  };

  const followUpText = (doc: VaultDocument) =>
    [
      `Subject: Request for CRAC / performance certificate`,
      ``,
      `Dear Sir/Madam,`,
      ``,
      `We supplied against your order${doc.work_order_value_lakhs ? ` worth Rs ${doc.work_order_value_lakhs.toFixed(2)} lakh` : ""}${doc.file_name ? ` (our file: ${doc.file_name})` : ""}.`,
      `Please issue the Consignee Receipt and Acceptance Certificate (CRAC) or a performance certificate for this order. We need it as proof of past supply in upcoming tenders.`,
      ``,
      `Regards,`,
      company.signatory_name,
      company.legal_name,
    ].join("\n");

  const handleFollowUp = async (doc: VaultDocument) => {
    const text = followUpText(doc);
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Follow-up email copied. Paste it into an email to ${doc.buyer_name ?? "the buyer"}; nothing is sent from here.`);
    } catch {
      downloadBlob(text, "crac-follow-up.txt", "text/plain");
      showToast("Follow-up email downloaded as a text file; nothing is sent from here.");
    }
  };

  const handleConfirm = (doc: VaultDocument) => {
    onUpdateVaultDoc({ ...doc, verified_by_user: true, verified_on: todayISO() });
    showToast(
      doc.doc_type === "work_order"
        ? `You confirmed you hold the CRAC for ${doc.title}. The audit has been rechecked.`
        : `${doc.title} confirmed. The audit has been rechecked.`
    );
  };

  const handleView = async (doc: VaultDocument) => {
    if (doc.storage_url) {
      window.open(doc.storage_url, "_blank", "noopener");
      return;
    }
    if (!doc.file_id) {
      setPreviewDoc(doc);
      return;
    }
    const ok = await openStoredFile(doc.file_id);
    if (!ok) showToast("That file is not available locally. Upload it again or seed from Supabase Storage.");
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const evaluatedDocs = vaultDocs.map((doc) => ({
    doc,
    evalResult: evaluateVaultDoc(
      doc,
      report.required_cert_valid_until,
      tender.gem_bid_number
    ),
    usedFor: getVaultDocUsedFor(doc.doc_type),
  }));

  const blockerDocs = evaluatedDocs.filter((e) => e.evalResult.status === "blocker");

  const filteredDocs = evaluatedDocs.filter(({ doc, evalResult, usedFor }) => {
    if (filter === "ATTENTION" && !evalResult.needsAttention) return false;
    if (
      filter === "EXPIRING" &&
      evalResult.status !== "blocker" &&
      evalResult.status !== "expiring"
    )
      return false;
    if (filter === "PENDING" && evalResult.status !== "pending") return false;

    if (!normalizedQuery) return true;
    return (
      doc.title.toLowerCase().includes(normalizedQuery) ||
      doc.extracted_summary.toLowerCase().includes(normalizedQuery) ||
      evalResult.label.toLowerCase().includes(normalizedQuery) ||
      usedFor.some((u) => u.label.toLowerCase().includes(normalizedQuery)) ||
      (doc.udin_number ?? "").toLowerCase().includes(normalizedQuery)
    );
  });

  const headerStatusTone =
    health.worstStatus === "blocker"
      ? "text-[#B93829]"
      : health.worstStatus === "warning"
      ? "text-[#B45309]"
      : "text-[#1B4332]";

  const headerDotTone =
    health.worstStatus === "blocker"
      ? "bg-[#B93829]"
      : health.worstStatus === "warning"
      ? "bg-[#D97706]"
      : "bg-[#1B4332]";

  const notRead = "Not read";

  const getStructuredExtractedPairs = (doc: VaultDocument) => {
    const pairs: { label: string; value: string; nowrap?: boolean }[] = [];
    if (doc.doc_type === "udyam") {
      pairs.push({ label: "Registration", value: company.udyam_number });
      pairs.push({ label: "NIC Codes", value: (doc.extracted_nic_codes ?? company.nic_codes).join(", ") });
      pairs.push({
        label: "Category",
        value: [doc.enterprise_type, doc.major_activity].filter(Boolean).join(" · ") || notRead,
      });
    } else if (doc.doc_type === "pan") {
      const pan = doc.extracted_pan ?? company.pan;
      pairs.push({ label: "PAN", value: pan, nowrap: true });
      pairs.push({ label: "Holder type", value: panHolderType(pan) ?? "Unknown 4th letter" });
    } else if (doc.doc_type === "gst") {
      const gstin = doc.extracted_gstin ?? company.gstin;
      pairs.push({ label: "GSTIN", value: gstin, nowrap: true });
      pairs.push({ label: "State", value: gstState(gstin) ?? "Unknown code" });
      pairs.push({ label: "Check digit", value: gstinCheckDigitOk(gstin) ? "Valid" : "Invalid: check for a typo" });
    } else if (doc.doc_type === "ca_turnover") {
      pairs.push({
        label: "3-FY Avg",
        value: doc.turnover_lakhs !== undefined ? `₹${doc.turnover_lakhs.toFixed(2)} Lakhs` : notRead,
        nowrap: true,
      });
      pairs.push({ label: "ICAI UDIN", value: doc.udin_number ?? "Missing", nowrap: true });
      pairs.push({
        label: "Valid through",
        value: doc.expiry_date ? formatDisplayDate(doc.expiry_date) : "—",
        nowrap: true,
      });
    } else if (doc.doc_type === "iso" || doc.doc_type === "bis") {
      pairs.push({
        label: "Valid through",
        value: doc.expiry_date ? formatDisplayDate(doc.expiry_date) : "—",
        nowrap: true,
      });
    } else if (doc.doc_type === "work_order") {
      pairs.push({
        label: "Order Value",
        value: doc.work_order_value_lakhs !== undefined ? `₹${doc.work_order_value_lakhs.toFixed(2)} Lakhs` : notRead,
        nowrap: true,
      });
      pairs.push({ label: "Buyer", value: doc.buyer_name ?? notRead });
      pairs.push({
        label: "CRAC Proof",
        value: doc.verified_by_user ? "Confirmed" : "Pending sign-off",
      });
    }
    pairs.push({
      label: "Storage",
      value: doc.storage_bucket
        ? `${doc.file_name} (${doc.storage_bucket})`
        : doc.file_id
        ? doc.file_name
        : "Database record",
    });
    return pairs;
  };

  /** Review-screen row: label, the value being edited, what was found in the text. */
  const foundNote = (found: { snippet: string } | undefined) =>
    !pendingUpload?.readable
      ? "Type it from the document"
      : found
      ? `Found: “${found.snippet}”`
      : "Not found in the text: type it";

  const reviewWarnings: string[] = [];
  if (pendingUpload?.stage === "review") {
    const u = pendingUpload;
    const f = u.fields;
    if (u.explicitType && f?.detectedType && f.detectedType !== u.docType)
      reviewWarnings.push(`This looks like a ${DOC_TYPE_LABELS[f.detectedType]} (${f.typeReason}). Change the type if needed.`);
    if (u.pan && norm(u.pan) !== norm(company.pan))
      reviewWarnings.push(`PAN on this file (${u.pan}) differs from your profile PAN (${company.pan}).`);
    if (u.gstin && norm(u.gstin) !== norm(company.gstin))
      reviewWarnings.push(`GSTIN on this file (${u.gstin}) differs from your profile GSTIN (${company.gstin}).`);
    if (u.gstin && !gstinCheckDigitOk(u.gstin))
      reviewWarnings.push(`GSTIN ${u.gstin} fails the check-digit test: there is probably a typo.`);
    if (u.udyam && norm(u.udyam) !== norm(company.udyam_number))
      reviewWarnings.push(`Udyam number on this file (${u.udyam}) differs from your profile (${company.udyam_number}).`);
    if (f?.entityName && !sameName(f.entityName.value, company.legal_name))
      reviewWarnings.push(`Name on this file: “${f.entityName.value}”. Your profile: “${company.legal_name}”. Check it is your document.`);
    if (u.expiryDate && u.expiryDate <= todayISO())
      reviewWarnings.push(`This certificate expired on ${formatDisplayDate(u.expiryDate)}.`);
  }

  return (
    <div className="space-y-5">
      {/* Breadcrumb + Entity Heading + Single Derived Status Line */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs font-medium text-[#5A574F]"
          >
            <button
              type="button"
              onClick={onGoToAudit}
              className="hover:text-[#1B4332] hover:underline transition"
            >
              Audit
            </button>
            <ChevronRight className="h-3.5 w-3.5 text-[#8C877C]" />
            <span className="font-semibold text-[#111312]">Master Vault</span>
          </nav>

          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#111312]">
            {company.legal_name}
          </h1>

          <p
            className={`mt-1 inline-flex items-center gap-2 text-xs font-semibold tabular-nums-ui ${headerStatusTone}`}
          >
            <span className={`h-2 w-2 rounded-full ${headerDotTone}`} />
            {health.pageStatusText}
          </p>
        </div>

        {/* Explicit Bid Context Pill (Not a Misleading Entity Switcher) */}
        <div className="flex items-center gap-2 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3.5 py-1.5 text-xs text-[#2C2E2B] tabular-nums-ui">
          <span>
            Applies to bid:{" "}
            <strong className="font-semibold text-[#111312]">
              {tender.gem_bid_number}
            </strong>{" "}
            · Cutoff{" "}
            <span className="whitespace-nowrap font-semibold">
              {formatDisplayDate(report.required_cert_valid_until)}
            </span>
          </span>
          <button
            type="button"
            onClick={onGoToAudit}
            className="font-semibold text-[#1B4332] hover:underline whitespace-nowrap"
          >
            Switch
          </button>
        </div>
      </div>

      {/* Vault Recalculation Toast */}
      {toastMsg && (
        <div className="fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-40 flex items-center justify-between gap-3 rounded-2xl border border-[#2D6A4F] bg-[#202422] px-4 py-3 text-xs font-medium text-[#FAF7F0] shadow-2xl">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#95D5B2] shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={onGoToAudit}
            className="shrink-0 rounded-full bg-[#1B4332] px-3 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
          >
            Return to Audit
          </button>
        </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,image/*"
        className="hidden"
        onChange={handleFilePicked}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="application/pdf,image/*"
        capture="environment"
        className="hidden"
        onChange={handleFilePicked}
      />

      {/* Flattened Entity Identity Section (Single Card + Divider, Plain Key-Value Pairs) */}
      <section className="editorial-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#111312]">
                Entity Registration Record
              </div>
              <p className="mt-0.5 text-xs text-[#5A574F]">
                {company.registered_address}
              </p>
            </div>
          </div>

          {/* Plain Non-Clickable Key-Value Identifiers (Tabular Urbanist) */}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2 text-xs tabular-nums-ui">
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                PAN
              </dt>
              <dd className="mt-0.5 font-semibold text-[#111312] whitespace-nowrap">
                {company.pan}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                GSTIN
              </dt>
              <dd className="mt-0.5 font-semibold text-[#111312] whitespace-nowrap">
                {company.gstin}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                Udyam
              </dt>
              <dd className="mt-0.5 font-semibold text-[#111312] whitespace-nowrap">
                {company.udyam_number}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                NIC Codes
              </dt>
              <dd className="mt-0.5 font-semibold text-[#111312] whitespace-nowrap">
                {company.nic_codes.join(", ")}
              </dd>
            </div>
          </dl>
        </div>

        {/* Hairline Divider into Seller Classification & Read-Only Audited Turnover */}
        <div className="border-t border-[#E2DACB] pt-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-[#5A574F]">
              Seller classification
            </span>
            <div className="sand-neo-well inline-flex rounded-full p-1">
              {(["manufacturer", "reseller"] as const).map((st) => {
                const active = company.seller_type === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      onUpdateCompany({ ...company, seller_type: st })
                    }
                    className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                      active
                        ? st === "manufacturer"
                          ? "bg-[#1B4332] text-[#FAF7F0] shadow-xs"
                          : "bg-[#B93829] text-white shadow-xs"
                        : "text-[#5A574F] hover:text-[#111312]"
                    }`}
                  >
                    {st === "manufacturer"
                      ? "OEM Manufacturer"
                      : "Trader / Reseller"}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums-ui">
            <span className="text-[#5A574F] font-medium">
              3-FY Avg Turnover:
            </span>
            {editingTurnover ? (
              <div className="inline-flex items-center gap-1.5">
                <input
                  id="vault-turnover-input"
                  type="text"
                  inputMode="decimal"
                  value={turnoverDraft}
                  onChange={(e) => setTurnoverDraft(e.target.value)}
                  aria-label="3-FY Average Turnover in Lakhs"
                  className="w-20 rounded-lg border border-[#1B4332] bg-[#FAF7F0] px-2 py-1 text-right text-xs font-semibold text-[#111312]"
                />
                <span className="text-[#5A574F]">Lakhs</span>
                <button
                  type="button"
                  onClick={() => {
                    const parsed = parseFloat(turnoverDraft);
                    if (!Number.isNaN(parsed) && parsed >= 0) {
                      onUpdateCompany({
                        ...company,
                        avg_turnover_lakhs: parsed,
                      });
                    }
                    setEditingTurnover(false);
                  }}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1B4332] text-[#FAF7F0]"
                  aria-label="Save turnover"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTurnoverDraft(String(company.avg_turnover_lakhs));
                    setEditingTurnover(false);
                  }}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FAF7F0] text-[#5A574F]"
                  aria-label="Cancel turnover edit"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <>
                <strong className="font-semibold text-[#111312]">
                  ₹{company.avg_turnover_lakhs.toFixed(2)} Lakhs
                </strong>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    turnoverMatchesCa
                      ? "bg-[#EBF5EF] text-[#1B4332]"
                      : "bg-[#FEF6E7] text-[#B45309]"
                  }`}
                >
                  {turnoverMatchesCa ? (
                    <>
                      <Check className="h-3 w-3" />
                      Matches your CA turnover certificate
                    </>
                  ) : caTurnover !== undefined ? (
                    `Differs from CA certificate (₹${caTurnover.toFixed(2)} Lakhs)`
                  ) : (
                    "Not checked: no turnover read from a CA certificate yet"
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setEditingTurnover(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] hover:underline"
                >
                  <Pencil className="h-3 w-3" />
                  Edit
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Single Unified Drop Zone with Auto-Detection + Extraction Review Step */}
      <section className="rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-4 sm:p-5">
        {pendingUpload && pendingUpload.stage === "reading" ? (
          <div className="flex items-center gap-3 text-xs text-[#2C2E2B]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1B4332]" />
            <span className="font-semibold">{pendingUpload.fileName}</span>
            <span className="text-[#5A574F]">{pendingUpload.progress}</span>
          </div>
        ) : pendingUpload ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DC] pb-3">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1B4332]">
                  Check before saving
                </span>
                <h2 className="text-sm font-semibold text-[#111312]">
                  {pendingUpload.sourceKind === "ocr"
                    ? "Details extracted from your license image via OCR. Review anything that looks off."
                    : pendingUpload.readable
                    ? "These details were extracted from the PDF text. Correct anything that is wrong."
                    : "Could not read text automatically. Type the details from your license/document."}
                </h2>
                {pendingUpload.fields?.typeReason && !pendingUpload.explicitType && (
                  <p className="mt-0.5 text-[11px] text-[#5A574F]">
                    Type guessed from the text: {pendingUpload.fields.typeReason}.
                  </p>
                )}
              </div>
              <span className="text-xs text-[#5A574F] tabular-nums-ui">
                {pendingUpload.fileName} · {pendingUpload.fileSizeKb} KB
              </span>
            </div>

            {reviewWarnings.length > 0 && (
              <ul className="space-y-1 rounded-xl border border-[#F0D19B] bg-[#FEF6E7] px-3 py-2 text-[11px] text-[#8A4B0B]">
                {reviewWarnings.map((w) => (
                  <li key={w} className="flex gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums-ui">
              <ReviewField label="Document type" note={pendingUpload.explicitType ? "Chosen from the card you clicked" : pendingUpload.fields?.detectedType ? "Guessed from the text" : "Pick the type"}>
                <select
                  value={pendingUpload.docType}
                  onChange={(e) =>
                    setPendingUpload({ ...pendingUpload, docType: e.target.value as DocType })
                  }
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs font-medium text-[#111312]"
                >
                  {(Object.keys(DOC_TYPE_LABELS) as DocType[]).map((dt) => (
                    <option key={dt} value={dt}>
                      {DOC_TYPE_LABELS[dt]}
                    </option>
                  ))}
                </select>
              </ReviewField>

              <ReviewField label="Issue date" note={foundNote(pendingUpload.fields?.issueDate)}>
                <input
                  type="date"
                  value={pendingUpload.issueDate}
                  onChange={(e) => setPendingUpload({ ...pendingUpload, issueDate: e.target.value })}
                  className="review-input"
                />
              </ReviewField>

              <ReviewField label="Expiry date (if any)" note={foundNote(pendingUpload.fields?.expiryDate)}>
                <input
                  type="date"
                  value={pendingUpload.expiryDate}
                  onChange={(e) => setPendingUpload({ ...pendingUpload, expiryDate: e.target.value })}
                  className="review-input"
                />
              </ReviewField>

              {pendingUpload.docType === "pan" && (
                <ReviewField label="PAN" note={foundNote(pendingUpload.fields?.pan)}>
                  <input value={pendingUpload.pan} onChange={(e) => setPendingUpload({ ...pendingUpload, pan: e.target.value.toUpperCase() })} className="review-input" />
                  {pendingUpload.pan && <span className="text-[11px] text-[#5A574F]">Holder type: {panHolderType(pendingUpload.pan) ?? "unknown 4th letter"}</span>}
                </ReviewField>
              )}

              {pendingUpload.docType === "gst" && (
                <ReviewField label="GSTIN" note={foundNote(pendingUpload.fields?.gstin)}>
                  <input value={pendingUpload.gstin} onChange={(e) => setPendingUpload({ ...pendingUpload, gstin: e.target.value.toUpperCase() })} className="review-input" />
                  {pendingUpload.gstin.length === 15 && (
                    <span className="text-[11px] text-[#5A574F]">
                      {gstState(pendingUpload.gstin) ?? "Unknown state code"} · check digit{" "}
                      {gstinCheckDigitOk(pendingUpload.gstin) ? "valid" : "INVALID"}
                    </span>
                  )}
                </ReviewField>
              )}

              {pendingUpload.docType === "udyam" && (
                <>
                  <ReviewField label="Udyam number" note={foundNote(pendingUpload.fields?.udyam)}>
                    <input value={pendingUpload.udyam} onChange={(e) => setPendingUpload({ ...pendingUpload, udyam: e.target.value.toUpperCase() })} className="review-input" />
                  </ReviewField>
                  <ReviewField label="NIC codes (4-digit)" note={foundNote(pendingUpload.fields?.nicCodes)}>
                    <input value={pendingUpload.nicCodes} onChange={(e) => setPendingUpload({ ...pendingUpload, nicCodes: e.target.value })} className="review-input" />
                    <label className="flex items-center gap-1.5 text-[11px] text-[#5A574F]">
                      <input type="checkbox" checked={pendingUpload.applyNicToProfile} onChange={(e) => setPendingUpload({ ...pendingUpload, applyNicToProfile: e.target.checked })} />
                      Use these NIC codes in my profile
                    </label>
                  </ReviewField>
                  <ReviewField label="Enterprise type · activity" note={foundNote(pendingUpload.fields?.enterpriseType ?? pendingUpload.fields?.majorActivity)}>
                    <div className="flex gap-2">
                      <input placeholder="Micro / Small" value={pendingUpload.enterpriseType} onChange={(e) => setPendingUpload({ ...pendingUpload, enterpriseType: e.target.value })} className="review-input" />
                      <input placeholder="Manufacturing" value={pendingUpload.majorActivity} onChange={(e) => setPendingUpload({ ...pendingUpload, majorActivity: e.target.value })} className="review-input" />
                    </div>
                  </ReviewField>
                </>
              )}

              {pendingUpload.docType === "ca_turnover" && (
                <>
                  <ReviewField label="Average turnover (₹ lakh)" note={foundNote(pendingUpload.fields?.turnoverLakhs)}>
                    <input inputMode="decimal" value={pendingUpload.turnoverLakhs} onChange={(e) => setPendingUpload({ ...pendingUpload, turnoverLakhs: e.target.value })} className="review-input" />
                    <label className="flex items-center gap-1.5 text-[11px] text-[#5A574F]">
                      <input type="checkbox" checked={pendingUpload.applyTurnoverToProfile} onChange={(e) => setPendingUpload({ ...pendingUpload, applyTurnoverToProfile: e.target.checked })} />
                      Use this as my profile turnover
                    </label>
                  </ReviewField>
                  <ReviewField label="ICAI UDIN (18 characters)" note={foundNote(pendingUpload.fields?.udin)}>
                    <input value={pendingUpload.udinNumber} onChange={(e) => setPendingUpload({ ...pendingUpload, udinNumber: e.target.value.toUpperCase() })} className="review-input" />
                    <span className="text-[11px] text-[#5A574F]">Check it yourself on udin.icai.org: this app does not contact ICAI.</span>
                  </ReviewField>
                </>
              )}

              {pendingUpload.docType === "work_order" && (
                <>
                  <ReviewField label="Order value (₹ lakh)" note={foundNote(pendingUpload.fields?.orderValueLakhs)}>
                    <input inputMode="decimal" value={pendingUpload.orderValueLakhs} onChange={(e) => setPendingUpload({ ...pendingUpload, orderValueLakhs: e.target.value })} className="review-input" />
                  </ReviewField>
                  <ReviewField label="Buyer" note={foundNote(pendingUpload.fields?.buyer)}>
                    <input value={pendingUpload.buyer} onChange={(e) => setPendingUpload({ ...pendingUpload, buyer: e.target.value })} className="review-input" />
                  </ReviewField>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#5A574F]">
                Uploaded to Supabase Storage bucket (`gem-vault`) and extracted fields saved to database.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPendingUpload(null)}
                  className="min-h-[38px] rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-1.5 text-xs font-semibold text-[#5A574F] hover:text-[#111312]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingUpload}
                  onClick={() => void handleSaveReviewedUpload()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
                >
                  {savingUpload ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  Save to Vault
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingOver(true);
            }}
            onDragLeave={() => setDraggingOver(false)}
            onDrop={handleDropFile}
            className={`flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-dashed p-4 transition ${
              draggingOver
                ? "border-[#1B4332] bg-[#EBF5EF]/50"
                : "border-[#C7BDA9] bg-[#FAF7F0]/70"
            }`}
          >
            <button
              type="button"
              onClick={() => pickFileFor(null)}
              className="flex items-center gap-3 text-left flex-1 w-full"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
                <FileUp className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#111312]">
                  Drop a certificate PDF or license image, or click to choose one
                </div>
                <p className="text-xs text-[#5A574F]">
                  PDFs and certificate/license photos (PNG, JPG, WEBP) are read
                  with built-in OCR to extract type, dates, PAN, GSTIN, Udyam,
                  UDIN, NIC codes, and amounts, then stored in Supabase Storage.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                targetTypeRef.current = null;
                cameraInputRef.current?.click();
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition md:hidden shrink-0"
            >
              <Camera className="h-3.5 w-3.5" />
              Capture Photo
            </button>
          </div>
        )}
      </section>

      {/* Readiness Strip & Filter Toolbar */}
      <section className="rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums-ui">
          <div className="font-semibold text-[#111312]">
            {health.total} documents ·{" "}
            <span className="text-[#1B4332]">{health.validCount} valid</span> ·{" "}
            <span
              className={
                health.expiringOrCutoffCount > 0
                  ? "text-[#B93829]"
                  : "text-[#5A574F]"
              }
            >
              {health.expiringOrCutoffCount} expiring / cutoff risk
            </span>{" "}
            ·{" "}
            <span
              className={
                health.pendingCount > 0 ? "text-[#B45309]" : "text-[#5A574F]"
              }
            >
              {health.pendingCount} pending verification
            </span>
          </div>

          {blockerDocs.length > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B93829]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {blockerDocs.length === 1
                ? `${blockerDocs[0].doc.title}: ${blockerDocs[0].evalResult.label.toLowerCase()} for ${tender.gem_bid_number}`
                : `${blockerDocs.length} documents block ${tender.gem_bid_number}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EFE8DC]">
          <div
            className="sand-neo-well inline-flex flex-wrap items-center gap-1 rounded-2xl p-1"
            role="group"
            aria-label="Filter vault documents"
          >
            {[
              { key: "ALL", label: `All (${health.total})`, hasDot: false },
              {
                key: "ATTENTION",
                label: `Needs attention (${health.attentionCount})`,
                hasDot: health.attentionCount > 0,
              },
              {
                key: "EXPIRING",
                label: `Expiring (${health.expiringOrCutoffCount})`,
                hasDot: false,
              },
              {
                key: "PENDING",
                label: `Pending (${health.pendingCount})`,
                hasDot: false,
              },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key as VaultFilter)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs tabular-nums-ui font-semibold transition ${
                  filter === tab.key
                    ? "sand-neo-pill-active"
                    : "text-[#5A574F] hover:text-[#111312]"
                }`}
              >
                {tab.hasDot && (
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
              className="inline-flex items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-2.5 py-1 text-[11px] font-medium text-[#5A574F] hover:text-[#111312]"
            >
              <SearchX className="h-3 w-3" />
              Clear &ldquo;{searchQuery}&rdquo;
            </button>
          )}
        </div>
      </section>

      {/* Vault Documents Grid (One Status Per Card, Neutral Card Borders) */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredDocs.map(({ doc, evalResult, usedFor }) => {
          const isTargetHighlighted = highlightedDocType === doc.doc_type;
          const isEditingThis = editingDocId === doc.id;
          const extractedPairs = getStructuredExtractedPairs(doc);

          return (
            <article
              key={doc.id}
              className={`flex flex-col justify-between rounded-2xl border border-[#E2DACB] ${evalResult.accentLeftCls} bg-[#FDFBF7] p-4 transition ${
                isTargetHighlighted ? "ring-2 ring-[#1B4332]/30" : ""
              }`}
            >
              <div>
                {/* Single Status Pill (Left) + Metadata Only (Right) */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] tabular-nums-ui font-semibold ${evalResult.pillCls}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${evalResult.dotCls}`}
                    />
                    {evalResult.label}
                  </span>

                  <span
                    title={`${doc.file_name} (${doc.file_size_kb} KB)`}
                    className="text-[11px] tabular-nums-ui text-[#5A574F] whitespace-nowrap"
                  >
                    Issued {formatDisplayDate(doc.issue_date)}
                  </span>
                </div>

                {/* Title (Clean — No Monospace Filename Noise) */}
                <h3 className="mt-3 font-display text-[17px] font-semibold leading-snug text-[#111312]">
                  {doc.title}
                </h3>

                {/* Risk Explanation (Only When Needed) */}
                {evalResult.riskMessage && (
                  <p
                    className={`mt-1.5 text-xs leading-relaxed tabular-nums-ui ${
                      evalResult.status === "blocker"
                        ? "text-[#B93829] font-medium"
                        : "text-[#B45309]"
                    }`}
                  >
                    {evalResult.riskMessage}
                  </p>
                )}

                {/* Structured Key-Value "Extracted" Block */}
                <div className="mt-3 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                      Extracted
                    </span>
                    {doc.expiry_date && !isEditingThis && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDocId(doc.id);
                          setDocExpiryDraft(doc.expiry_date ?? "");
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] hover:underline"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                    )}
                  </div>

                  {isEditingThis ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={docExpiryDraft}
                        onChange={(e) => setDocExpiryDraft(e.target.value)}
                        aria-label={`Edit expiry date for ${doc.title}`}
                        className="flex-1 rounded-lg border border-[#1B4332] bg-white px-2 py-1 text-xs tabular-nums-ui text-[#111312]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (docExpiryDraft) {
                            onUpdateVaultDoc({
                              ...doc,
                              expiry_date: docExpiryDraft,
                              verified_by_user: true,
                            });
                            showToast(
                              `${doc.title} expiry updated. Audit recalculated.`
                            );
                          }
                          setEditingDocId(null);
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1B4332] text-[#FAF7F0]"
                        aria-label="Save expiry date"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDocId(null)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#D7CEBC] text-[#5A574F]"
                        aria-label="Cancel edit"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums-ui">
                      {extractedPairs.map((pair) => (
                        <div key={pair.label} className="min-w-0">
                          <dt className="text-[10px] font-medium text-[#5A574F]">
                            {pair.label}
                          </dt>
                          <dd
                            className={`font-semibold text-[#111312] ${
                              pair.nowrap ? "whitespace-nowrap" : "break-words"
                            }`}
                          >
                            {pair.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                {/* Bid-Linked "Used for" Line */}
                <div className="mt-3 text-[11px] text-[#5A574F]">
                  <span className="font-semibold text-[#111312]">
                    Used in:{" "}
                  </span>
                  {usedFor.map((link, idx) => (
                    <React.Fragment key={link.ruleId}>
                      {idx > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => onJumpToAuditRule(link.ruleId)}
                        className="inline-flex items-center gap-0.5 font-medium text-[#1B4332] hover:underline"
                      >
                        {link.label}
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {/* Card Actions: View on Every Card + Context-Specific Primary Actions */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EFE8DC]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleView(doc)}
                    title={
                      doc.storage_url
                        ? `Open stored file from ${doc.storage_bucket ?? "Supabase Storage"}`
                        : doc.file_id
                        ? "Open the stored file"
                        : "Inspect database record"
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-xs font-semibold text-[#111312] hover:border-[#1B4332] transition"
                  >
                    <Eye className="h-3.5 w-3.5 text-[#5A574F]" />
                    {doc.storage_url || doc.file_id ? "Open file" : "Details"}
                  </button>
                  {onDeleteVaultDoc && (
                    <button
                      type="button"
                      onClick={() => void onDeleteVaultDoc(doc.id)}
                      title="Delete record from database"
                      aria-label={`Delete ${doc.title}`}
                      className="inline-flex min-h-[36px] w-9 items-center justify-center rounded-full border border-[#E2DACB] bg-[#FAF7F0] text-[#5A574F] hover:border-[#B93829] hover:text-[#B93829] transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {doc.expiry_date &&
                    (evalResult.status === "blocker" || evalResult.status === "expiring") && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleReminder(doc)}
                          title="Downloads a calendar file with a reminder 30 days before expiry"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#111312] hover:border-[#1B4332] transition"
                        >
                          <BellRing className="h-3 w-3 text-[#B45309]" />
                          Add renewal reminder
                        </button>
                        <button
                          type="button"
                          onClick={() => pickFileFor(doc.doc_type)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#1B4332] px-3 py-1 text-[11px] font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
                        >
                          <FileUp className="h-3 w-3" />
                          Upload renewed
                        </button>
                      </>
                    )}

                  {evalResult.status === "pending" && doc.doc_type === "work_order" && (
                    <button
                      type="button"
                      onClick={() => void handleFollowUp(doc)}
                      title="Copies a CRAC request email for you to send yourself"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#111312] hover:border-[#1B4332] transition"
                    >
                      <Mail className="h-3 w-3 text-[#B45309]" />
                      Copy CRAC request email
                    </button>
                  )}

                  {evalResult.status === "pending" && (
                    <button
                      type="button"
                      onClick={() => handleConfirm(doc)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#1B4332] px-3 py-1 text-[11px] font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {doc.doc_type === "work_order" ? "I have the CRAC" : "Confirm details"}
                    </button>
                  )}

                  {!evalResult.needsAttention && (
                    <button
                      type="button"
                      onClick={() => pickFileFor(doc.doc_type)}
                      className="min-h-[36px] rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#5A574F] hover:text-[#111312] hover:border-[#1B4332] transition"
                    >
                      {doc.storage_url || doc.file_id ? "Replace" : "Upload file"}
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}

        {filteredDocs.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-8 text-center space-y-3">
            {vaultLoading ? (
              <div className="flex items-center justify-center gap-2 text-xs text-[#5A574F]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1B4332]" />
                Loading Master Vault documents from Supabase database…
              </div>
            ) : vaultDocs.length === 0 ? (
              <>
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EFE8DC] text-[#1B4332]">
                  <Database className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-semibold text-[#111312]">
                    No documents in database yet
                  </h3>
                  <p className="mx-auto max-w-md text-xs text-[#5A574F]">
                    Master Vault displays only certificates stored in Supabase (`gem_ready.vault_documents` + `gem-vault` Storage bucket). Upload a license image or PDF above, or load the 6 generated sample PDFs into your database.
                  </p>
                </div>
                {onSeedSampleVault && syncMode === "database" && (
                  <button
                    type="button"
                    disabled={seedingSamples}
                    onClick={async () => {
                      setSeedingSamples(true);
                      try {
                        await onSeedSampleVault();
                        showToast("Loaded 6 sample PDFs from Supabase Storage (`gem-vault`) into database.");
                      } finally {
                        setSeedingSamples(false);
                      }
                    }}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#1B4332] px-5 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
                  >
                    {seedingSamples ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading from Supabase Storage…
                      </>
                    ) : (
                      <>
                        <Database className="h-3.5 w-3.5" />
                        Load 6 Sample PDFs from Storage Bucket into DB
                      </>
                    )}
                  </button>
                )}
              </>
            ) : (
              <p className="text-xs text-[#5A574F]">
                No Vault documents match the current filter.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Document Preview & Metadata Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111312]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewDoc.title}`}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2DACB] bg-[#F2ECE1] px-5 py-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-[#1B4332] shrink-0" />
                <h2 className="font-display text-lg font-semibold text-[#111312] truncate">
                  {previewDoc.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                aria-label="Close document preview"
                className="rounded-full p-1.5 text-[#5A574F] hover:bg-[#E4DCCD] hover:text-[#111312]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs tabular-nums-ui">
              <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-4 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A574F]">File</span>
                  <span className="font-semibold text-[#111312]">
                    {previewDoc.file_name} ({previewDoc.file_size_kb} KB)
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A574F]">Issued</span>
                  <span className="font-semibold text-[#111312] whitespace-nowrap">
                    {formatDisplayDate(previewDoc.issue_date)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A574F]">Expiry</span>
                  <span className="font-semibold text-[#111312] whitespace-nowrap">
                    {previewDoc.expiry_date
                      ? formatDisplayDate(previewDoc.expiry_date)
                      : "No expiry"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A574F]">Entity</span>
                  <span className="font-semibold text-[#111312]">
                    {company.legal_name}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2DACB] bg-[#EFE8DC]/50 p-3.5 text-[#2C2E2B] leading-relaxed">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] mb-1">
                  Recorded details
                </div>
                {previewDoc.extracted_summary}
              </div>

              {!previewDoc.file_id && (
                <p className="rounded-xl bg-[#FEF6E7] px-3 py-2 text-[11px] text-[#8A4B0B]">
                  Demo record: there is no real file behind it, so the bid packet gets a
                  marked placeholder page here. Upload the real document to replace it.
                </p>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const t = previewDoc.doc_type;
                    setPreviewDoc(null);
                    pickFileFor(t);
                  }}
                  className="rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-2 text-xs font-semibold text-[#111312] hover:border-[#1B4332]"
                >
                  {previewDoc.file_id ? "Replace file" : "Upload real file"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-full bg-[#1B4332] px-4 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewField({
  label,
  note,
  children,
}: {
  label: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
        {label}
      </span>
      {children}
      <span className="text-[10px] leading-snug text-[#8C877C] break-words">{note}</span>
    </div>
  );
}
