"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Building2,
  Camera,
  CheckCircle2,
  FileUp,
  RefreshCw,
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
} from "lucide-react";
import {
  AuditReport,
  CompanyProfile,
  DocType,
  TenderSpec,
  VaultDocument,
} from "@/lib/types";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { formatDisplayDate } from "@/lib/rulesEngine";
import {
  evaluateVaultDoc,
  getVaultDocUsedFor,
  summarizeVaultHealth,
} from "@/lib/vaultStatus";

interface MasterVaultViewProps {
  company: CompanyProfile;
  onUpdateCompany: (updated: CompanyProfile) => void;
  vaultDocs: VaultDocument[];
  onUpdateVaultDoc: (doc: VaultDocument) => void;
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

function detectDocTypeFromFileName(fileName: string, fallback: DocType): DocType {
  const lower = fileName.toLowerCase();
  if (lower.includes("iso") || lower.includes("9001")) return "iso";
  if (lower.includes("udyam") || lower.includes("msme")) return "udyam";
  if (lower.includes("gst")) return "gst";
  if (lower.includes("pan")) return "pan";
  if (lower.includes("ca") || lower.includes("turnover") || lower.includes("udin"))
    return "ca_turnover";
  if (
    lower.includes("work") ||
    lower.includes("order") ||
    lower.includes("crac") ||
    lower.includes("beml") ||
    lower.includes("po")
  )
    return "work_order";
  return fallback;
}

interface PendingReviewUpload {
  docType: DocType;
  fileName: string;
  fileSizeKb: number;
  issueDate: string;
  expiryDate: string;
  udinNumber: string;
  summary: string;
}

export default function MasterVaultView({
  company,
  onUpdateCompany,
  vaultDocs,
  onUpdateVaultDoc,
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
  const actionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [filter, setFilter] = useState<VaultFilter>("ALL");
  const [draggingOver, setDraggingOver] = useState(false);
  const [replaceTargetType, setReplaceTargetType] = useState<DocType>("iso");
  const [extractingDocId, setExtractingDocId] = useState<string | null>(null);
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

  // Context action confirmations (ISO reminder + BEML follow-up)
  const [isoReminderSet, setIsoReminderSet] = useState(false);
  const [bemlFollowUpSent, setBemlFollowUpSent] = useState(false);

  useEffect(() => {
    setTurnoverDraft(String(company.avg_turnover_lakhs));
  }, [company.avg_turnover_lakhs]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (actionTimerRef.current) clearTimeout(actionTimerRef.current);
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
  const turnoverMatchesCa = Math.abs(company.avg_turnover_lakhs - 64.2) < 0.05;

  const handleSimulateRenewal = (doc: VaultDocument) => {
    setExtractingDocId(doc.id);
    if (actionTimerRef.current) clearTimeout(actionTimerRef.current);
    actionTimerRef.current = setTimeout(() => {
      if (doc.doc_type === "iso") {
        onUpdateVaultDoc({
          ...doc,
          file_name: "ISO_9001_2015_Renewed_2028.pdf",
          issue_date: "2026-12-01",
          expiry_date: "2028-03-20",
          verified_by_user: true,
          extracted_summary:
            "Renewed ISO 9001:2015 · Scope: CNC Machining & Hydraulics",
        });
        showToast("ISO expiry updated to 20-Mar-2028. Audit recalculated.");
      } else {
        onUpdateVaultDoc({
          ...doc,
          verified_by_user: true,
          extracted_summary:
            "Single Order Value: ₹18.50 Lakhs (BEML Bengaluru) · CRAC confirmed",
        });
        showToast(`${doc.title} verified. Audit recalculated.`);
      }
      setExtractingDocId(null);
    }, 550);
  };

  const stageFileForReview = (file: File, preferredType?: DocType) => {
    const detectedType = detectDocTypeFromFileName(
      file.name,
      preferredType ?? replaceTargetType
    );
    const existing = vaultDocs.find((d) => d.doc_type === detectedType);
    const sizeKb = Math.max(120, Math.round(file.size / 1024));
    setPendingUpload({
      docType: detectedType,
      fileName: file.name,
      fileSizeKb: sizeKb,
      issueDate: REFERENCE_TODAY,
      expiryDate:
        detectedType === "iso"
          ? "2028-06-30"
          : existing?.expiry_date ?? "",
      udinNumber: existing?.udin_number ?? "",
      summary:
        detectedType === "iso"
          ? "Scope: CNC Precision Machining & Hydraulic Assemblies"
          : existing?.extracted_summary ?? `Extracted from ${file.name}`,
    });
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stageFileForReview(file);
    e.target.value = "";
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) stageFileForReview(file);
  };

  const handleSaveReviewedUpload = () => {
    if (!pendingUpload) return;
    const target = vaultDocs.find((d) => d.doc_type === pendingUpload.docType);
    if (!target) return;

    onUpdateVaultDoc({
      ...target,
      file_name: pendingUpload.fileName,
      file_size_kb: pendingUpload.fileSizeKb,
      issue_date: pendingUpload.issueDate || REFERENCE_TODAY,
      expiry_date: pendingUpload.expiryDate || null,
      udin_number: pendingUpload.udinNumber || null,
      verified_by_user: true,
      extracted_summary: pendingUpload.summary,
    });
    showToast(`Saved ${DOC_TYPE_LABELS[pendingUpload.docType]} to Vault.`);
    setPendingUpload(null);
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

  const getStructuredExtractedPairs = (doc: VaultDocument) => {
    const pairs: { label: string; value: string; nowrap?: boolean }[] = [];
    if (doc.doc_type === "udyam") {
      pairs.push({ label: "Registration", value: company.udyam_number, nowrap: true });
      pairs.push({ label: "NIC Codes", value: (doc.extracted_nic_codes ?? company.nic_codes).join(", ") });
      pairs.push({ label: "Category", value: "Manufacturing MSE" });
    } else if (doc.doc_type === "pan") {
      pairs.push({ label: "PAN", value: doc.extracted_pan ?? company.pan, nowrap: true });
      pairs.push({ label: "Entity", value: "Private Limited" });
    } else if (doc.doc_type === "gst") {
      pairs.push({ label: "GSTIN", value: doc.extracted_gstin ?? company.gstin, nowrap: true });
      pairs.push({ label: "Registration", value: "Active · Karnataka" });
    } else if (doc.doc_type === "ca_turnover") {
      pairs.push({ label: "3-FY Avg", value: "₹64.20 Lakhs", nowrap: true });
      pairs.push({ label: "ICAI UDIN", value: doc.udin_number ?? "Missing", nowrap: true });
      pairs.push({
        label: "Valid through",
        value: doc.expiry_date ? formatDisplayDate(doc.expiry_date) : "—",
        nowrap: true,
      });
    } else if (doc.doc_type === "iso") {
      pairs.push({
        label: "Valid through",
        value: doc.expiry_date ? formatDisplayDate(doc.expiry_date) : "—",
        nowrap: true,
      });
      pairs.push({ label: "Scope", value: "CNC Machining & Hydraulics" });
    } else if (doc.doc_type === "work_order") {
      pairs.push({
        label: "Order Value",
        value: `₹${(doc.work_order_value_lakhs ?? 18.5).toFixed(2)} Lakhs`,
        nowrap: true,
      });
      pairs.push({ label: "Buyer", value: "BEML Bengaluru" });
      pairs.push({
        label: "CRAC Proof",
        value: doc.verified_by_user ? "Confirmed" : "Pending sign-off",
      });
    }
    return pairs;
  };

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
                    turnoverMatchesCa && caDoc
                      ? "bg-[#EBF5EF] text-[#1B4332]"
                      : "bg-[#FEF6E7] text-[#B45309]"
                  }`}
                >
                  {turnoverMatchesCa && caDoc ? (
                    <>
                      <Check className="h-3 w-3" />
                      Source: CA Turnover Certificate matches
                    </>
                  ) : (
                    "Manual override (differs from CA cert)"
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
        {pendingUpload ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DC] pb-3">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1B4332]">
                  Extraction Review
                </span>
                <h2 className="text-sm font-semibold text-[#111312]">
                  Verify extracted fields before saving to Vault
                </h2>
              </div>
              <span className="text-xs text-[#5A574F] tabular-nums-ui">
                {pendingUpload.fileName} · {pendingUpload.fileSizeKb} KB
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums-ui">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] mb-1">
                  Detected Type
                </label>
                <select
                  value={pendingUpload.docType}
                  onChange={(e) =>
                    setPendingUpload({
                      ...pendingUpload,
                      docType: e.target.value as DocType,
                    })
                  }
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs font-medium text-[#111312]"
                >
                  {(Object.keys(DOC_TYPE_LABELS) as DocType[]).map((dt) => (
                    <option key={dt} value={dt}>
                      {DOC_TYPE_LABELS[dt]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] mb-1">
                  Issue Date
                </label>
                <input
                  type="date"
                  value={pendingUpload.issueDate}
                  onChange={(e) =>
                    setPendingUpload({
                      ...pendingUpload,
                      issueDate: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs font-medium text-[#111312]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] mb-1">
                  Expiry Date (if applicable)
                </label>
                <input
                  type="date"
                  value={pendingUpload.expiryDate}
                  onChange={(e) =>
                    setPendingUpload({
                      ...pendingUpload,
                      expiryDate: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs font-medium text-[#111312]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingUpload(null)}
                className="min-h-[38px] rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-1.5 text-xs font-semibold text-[#5A574F] hover:text-[#111312]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveReviewedUpload}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
              >
                <Check className="h-3.5 w-3.5" />
                Save to Vault
              </button>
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
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-3 text-left flex-1 w-full"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
                <FileUp className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#111312]">
                  Drop any certificate (PDF or image) to auto-detect &amp; review
                </div>
                <p className="text-xs text-[#5A574F]">
                  Type, dates, UDIN, PAN, and GSTIN are detected automatically
                  before saving.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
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

          {health.worstStatus === "blocker" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B93829]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              ISO 9001 expires before {tender.gem_bid_number} cert cutoff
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
          const isExtracting = extractingDocId === doc.id;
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
                              pair.nowrap ? "whitespace-nowrap" : "truncate"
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
                <button
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-xs font-semibold text-[#111312] hover:border-[#1B4332] transition"
                >
                  <Eye className="h-3.5 w-3.5 text-[#5A574F]" />
                  View
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  {evalResult.status === "blocker" && doc.doc_type === "iso" && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsoReminderSet(true);
                          showToast(
                            "Renewal reminder set for 20-Feb-2027 (30d before expiry)."
                          );
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#111312] hover:border-[#1B4332] transition"
                      >
                        <BellRing className="h-3 w-3 text-[#B45309]" />
                        {isoReminderSet ? "Reminder set" : "Renew reminder"}
                      </button>
                      <button
                        type="button"
                        disabled={isExtracting}
                        onClick={() => handleSimulateRenewal(doc)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#1B4332] px-3 py-1 text-[11px] font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
                      >
                        {isExtracting ? (
                          <RefreshCw className="h-3 w-3 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        Update Renewed ISO
                      </button>
                    </>
                  )}

                  {evalResult.status === "pending" &&
                    doc.doc_type === "work_order" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setBemlFollowUpSent(true);
                            showToast(
                              "Follow-up draft prepared for BEML Bengaluru Stores."
                            );
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#111312] hover:border-[#1B4332] transition"
                        >
                          <Mail className="h-3 w-3 text-[#B45309]" />
                          {bemlFollowUpSent
                            ? "Follow-up logged"
                            : "Follow up with BEML"}
                        </button>
                        <button
                          type="button"
                          disabled={isExtracting}
                          onClick={() => handleSimulateRenewal(doc)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#1B4332] px-3 py-1 text-[11px] font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
                        >
                          {isExtracting ? (
                            <RefreshCw className="h-3 w-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          Confirm CRAC
                        </button>
                      </>
                    )}

                  {!evalResult.needsAttention && (
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceTargetType(doc.doc_type);
                        fileInputRef.current?.click();
                      }}
                      className="min-h-[36px] rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold text-[#5A574F] hover:text-[#111312] hover:border-[#1B4332] transition"
                    >
                      Replace
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}

        {filteredDocs.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 rounded-2xl border border-[#E2DACB] bg-[#FDFBF7] p-8 text-center text-xs text-[#5A574F]">
            No Vault documents match the current filter.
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
                  Extracted Metadata Summary
                </div>
                {previewDoc.extracted_summary}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setReplaceTargetType(previewDoc.doc_type);
                    setPreviewDoc(null);
                    fileInputRef.current?.click();
                  }}
                  className="rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-4 py-2 text-xs font-semibold text-[#111312] hover:border-[#1B4332]"
                >
                  Replace File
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
