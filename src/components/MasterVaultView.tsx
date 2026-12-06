"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  FileCheck2,
  FileUp,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  Clock,
  BadgeCheck,
} from "lucide-react";
import { CompanyProfile, DocType, VaultDocument } from "@/lib/types";
import { REFERENCE_TODAY } from "@/lib/mockData";
import { diffDaysISO, formatDisplayDate } from "@/lib/rulesEngine";

interface MasterVaultViewProps {
  company: CompanyProfile;
  onUpdateCompany: (updated: CompanyProfile) => void;
  vaultDocs: VaultDocument[];
  onUpdateVaultDoc: (doc: VaultDocument) => void;
  onGoToAudit: () => void;
  highlightedDocType?: DocType | null;
}

function getExpiryBadge(expiryDate: string | null) {
  if (!expiryDate) {
    return {
      label: "No Expiry",
      cls: "bg-[#EBF5EF] text-[#1B4332] border-[#B7DFC7]",
      dot: "bg-[#1B4332]",
    };
  }
  const daysLeft = diffDaysISO(REFERENCE_TODAY, expiryDate);
  if (daysLeft <= 0) {
    return {
      label: `Expired (${Math.abs(daysLeft)}d ago)`,
      cls: "bg-[#FDF2F2] text-[#9B2C2C] border-[#F2CACA]",
      dot: "bg-[#9B2C2C]",
    };
  }
  if (daysLeft < 60) {
    return {
      label: `Expiring in ${daysLeft}d`,
      cls: "bg-[#FEF8EC] text-[#92400E] border-[#F0D9A8]",
      dot: "bg-[#92400E]",
    };
  }
  return {
    label: `Valid · ${daysLeft}d remaining`,
    cls: "bg-[#EBF5EF] text-[#1B4332] border-[#B7DFC7]",
    dot: "bg-[#1B4332]",
  };
}

export default function MasterVaultView({
  company,
  onUpdateCompany,
  vaultDocs,
  onUpdateVaultDoc,
  onGoToAudit,
  highlightedDocType = null,
}: MasterVaultViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [uploadTargetType, setUploadTargetType] = useState<DocType>("iso");
  const [extractingDocId, setExtractingDocId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (actionTimerRef.current) clearTimeout(actionTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 7000);
  };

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
            "Renewed ISO 9001:2015 · Scope: CNC Machining & Hydraulics · Valid till 20-Mar-2028",
        });
        showToast("ISO expiry updated to 20-Mar-2028. Audit status recalculated.");
      } else {
        onUpdateVaultDoc({
          ...doc,
          verified_by_user: true,
          extracted_summary: doc.extracted_summary.replace(
            "CRAC verification pending",
            "CRAC Verified by Owner"
          ),
        });
        showToast(`${doc.title} verified. Audit status recalculated.`);
      }
      setExtractingDocId(null);
    }, 650);
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const target = vaultDocs.find((d) => d.doc_type === uploadTargetType);
    if (!target) return;

    setExtractingDocId(target.id);
    if (actionTimerRef.current) clearTimeout(actionTimerRef.current);
    actionTimerRef.current = setTimeout(() => {
      onUpdateVaultDoc({
        ...target,
        file_name: file.name,
        file_size_kb: Math.max(120, Math.round(file.size / 1024)),
        issue_date: REFERENCE_TODAY,
        expiry_date:
          target.doc_type === "iso" ? "2028-06-30" : target.expiry_date,
        verified_by_user: true,
        extracted_summary:
          target.doc_type === "iso"
            ? `Extracted from ${file.name} · Valid till 30-Jun-2028`
            : `Extracted & Verified from ${file.name} (${Math.max(120, Math.round(file.size / 1024))} KB)`,
      });
      setExtractingDocId(null);
      showToast(`Uploaded ${file.name}. Document fields updated.`);
    }, 700);

    e.target.value = "";
  };

  return (
    <div className="space-y-5">
      {/* Persistent Back Link & View Heading */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onGoToAudit}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3.5 py-1.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332] hover:text-[#1B4332] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Audit
          </button>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111312]">
              Master Vault &amp; Verified Identity
            </h1>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1B4332] px-3 py-1 text-[11px] font-semibold text-[#FAF7F0]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#95D5B2]" />
          Verified Entity Record
        </span>
      </div>

      {/* Vault Recalculation Toast (cleared above mobile bottom dock) */}
      {toastMsg && (
        <div className="fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-40 flex items-center justify-between gap-3 rounded-2xl border border-[#2D6A4F] bg-[#111312] px-4 py-3 text-xs font-medium text-[#FAF7F0] shadow-2xl">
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

      {/* Hidden inputs for Desktop file upload & Mobile camera capture */}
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

      {/* Company Identity Profile Card */}
      <section className="editorial-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#111312] text-[#95D5B2] shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-[#111312]">
                {company.legal_name}
              </h2>
              <p className="mt-0.5 text-xs text-[#5A574F]">
                {company.registered_address}
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  { label: "PAN", value: company.pan },
                  { label: "GSTIN", value: company.gstin },
                  { label: "Udyam", value: company.udyam_number },
                  { label: "NIC", value: company.nic_codes.join(", ") },
                ].map((kv) => (
                  <div
                    key={kv.label}
                    className="rounded-xl border border-[#E2DACB] bg-[#EFE8DC]/70 px-3 py-1.5"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                      {kv.label}:{" "}
                    </span>
                    <span className="text-xs font-mono-code font-semibold text-[#111312]">
                      {kv.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Live Rule Simulator: Seller Classification & Turnover */}
          <div className="rounded-2xl border border-[#E2DACB] bg-[#EFE8DC]/65 p-3.5 space-y-3 lg:min-w-[340px]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                Seller Classification
              </span>
              <span className="text-[11px] font-medium text-[#1B4332]">
                Live Rules Input
              </span>
            </div>

            <div className="sand-neo-well grid grid-cols-2 gap-1 rounded-full p-1">
              {(["manufacturer", "reseller"] as const).map((st) => {
                const active = company.seller_type === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      onUpdateCompany({ ...company, seller_type: st })
                    }
                    className={`min-h-[38px] rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? st === "manufacturer"
                          ? "bg-[#1B4332] text-[#FAF7F0] shadow-xs"
                          : "bg-[#9B2C2C] text-[#FAF7F0] shadow-xs"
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

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E2DACB] bg-[#FDFBF7] px-3 py-2">
              <label
                htmlFor="vault-turnover-input"
                className="text-xs font-medium text-[#5A574F]"
              >
                3-FY Avg Turnover (₹L)
              </label>
              <input
                id="vault-turnover-input"
                type="number"
                step="1"
                value={company.avg_turnover_lakhs}
                onChange={(e) =>
                  onUpdateCompany({
                    ...company,
                    avg_turnover_lakhs: Number(e.target.value) || 0,
                  })
                }
                className="w-24 rounded-lg border border-[#D7CEBC] bg-[#FAF7F0] px-2.5 py-1 text-right text-xs font-mono-code font-semibold text-[#111312]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Upload / Mobile Camera Capture Card */}
      <section className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-dashed border-[#C7BDA9] bg-[#FDFBF7] p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
            <FileUp className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#111312]">
              Update Company Documents
            </h2>
            <p className="text-xs text-[#5A574F]">
              Upload PDF or image certificates. Dates, UDIN, PAN, and GSTIN are
              extracted automatically.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={uploadTargetType}
            onChange={(e) => setUploadTargetType(e.target.value as DocType)}
            aria-label="Certificate type to upload"
            className="min-h-[44px] rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs font-medium text-[#111312]"
          >
            <option value="iso">ISO 9001 Certificate</option>
            <option value="ca_turnover">CA Turnover (UDIN)</option>
            <option value="work_order">Past Work Order</option>
            <option value="udyam">Udyam Certificate</option>
            <option value="gst">GST Certificate</option>
            <option value="pan">PAN Card</option>
          </select>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#111312] px-4 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#1B4332] transition"
          >
            <FileUp className="h-3.5 w-3.5" />
            Upload File
          </button>

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#1B4332] px-4 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition md:hidden"
          >
            <Camera className="h-3.5 w-3.5" />
            Capture Photo
          </button>
        </div>
      </section>

      {/* Vault Documents Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {vaultDocs.map((doc) => {
          const badge = getExpiryBadge(doc.expiry_date);
          const isExtracting = extractingDocId === doc.id;
          const isIsoRisk =
            doc.doc_type === "iso" && doc.expiry_date === "2027-03-20";
          const isTargetHighlighted = highlightedDocType === doc.doc_type;

          return (
            <article
              key={doc.id}
              className={`flex flex-col justify-between rounded-2xl border bg-[#FDFBF7] p-4 transition ${
                isTargetHighlighted
                  ? "border-[#1B4332] ring-2 ring-[#1B4332]/25"
                  : isIsoRisk
                  ? "border-[#EAC6C6]"
                  : !doc.verified_by_user
                  ? "border-[#E8D5B0]"
                  : "border-[#E2DACB] hover:border-[#C7BDA9]"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                    {badge.label}
                  </span>

                  {doc.verified_by_user ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332]">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#92400E]">
                      <Clock className="h-3.5 w-3.5" />
                      Verification Pending
                    </span>
                  )}
                </div>

                <h3 className="mt-3 font-display text-[17px] font-semibold text-[#111312]">
                  {doc.title}
                </h3>
                <p className="mt-0.5 text-[11px] font-mono-code text-[#5A574F] truncate">
                  {doc.file_name} · {doc.file_size_kb} KB
                </p>

                <div className="mt-3 rounded-xl border border-[#E2DACB] bg-[#EFE8DC]/55 p-2.5 text-xs text-[#2C2E2B]">
                  {doc.extracted_summary}
                </div>

                {isIsoRisk && (
                  <div className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-[#F2CACA] bg-[#FDF2F2] px-3 py-2 text-[11px] text-[#9B2C2C]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      Active today, but expires 26 days before the 15-Apr-2027
                      bid validity cutoff.
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EFE8DC]">
                <span className="text-[11px] text-[#5A574F]">
                  Issued {formatDisplayDate(doc.issue_date)}
                </span>

                <div className="flex flex-wrap items-center gap-1.5">
                  {doc.doc_type === "iso" && doc.expiry_date === "2027-03-20" && (
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => handleSimulateRenewal(doc)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1B4332] px-3 py-1.5 text-[11px] font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
                    >
                      {isExtracting ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <FileCheck2 className="h-3 w-3" />
                      )}
                      Update Renewed ISO
                    </button>
                  )}

                  {!doc.verified_by_user && (
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => handleSimulateRenewal(doc)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#111312] px-3 py-1.5 text-[11px] font-semibold text-[#FAF7F0] hover:bg-[#1B4332] transition disabled:opacity-60"
                    >
                      {isExtracting ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3 text-[#95D5B2]" />
                      )}
                      Confirm CRAC
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setUploadTargetType(doc.doc_type);
                      fileInputRef.current?.click();
                    }}
                    className="min-h-[38px] rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1.5 text-[11px] font-semibold text-[#111312] hover:border-[#1B4332] transition"
                  >
                    Replace
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
