"use client";

import React, { useRef, useState } from "react";
import {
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
}

function getExpiryBadge(expiryDate: string | null) {
  if (!expiryDate) {
    return {
      label: "Perpetual / No Expiry",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
    };
  }
  const daysLeft = diffDaysISO(REFERENCE_TODAY, expiryDate);
  if (daysLeft <= 0) {
    return {
      label: `Expired (${Math.abs(daysLeft)}d ago)`,
      cls: "bg-rose-50 text-rose-700 border-rose-200",
      dot: "bg-rose-500",
    };
  }
  if (daysLeft < 60) {
    return {
      label: `Expiring in ${daysLeft}d`,
      cls: "bg-amber-50 text-amber-700 border-amber-200",
      dot: "bg-amber-500",
    };
  }
  return {
    label: `Valid • ${daysLeft}d left`,
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  };
}

export default function MasterVaultView({
  company,
  onUpdateCompany,
  vaultDocs,
  onUpdateVaultDoc,
  onGoToAudit,
}: MasterVaultViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetType, setUploadTargetType] = useState<DocType>("iso");
  const [extractingDocId, setExtractingDocId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 7000);
  };

  const handleSimulateRenewal = (doc: VaultDocument) => {
    setExtractingDocId(doc.id);
    setTimeout(() => {
      if (doc.doc_type === "iso") {
        onUpdateVaultDoc({
          ...doc,
          file_name: "ISO_9001_2015_Renewed_2028.pdf",
          issue_date: "2026-12-01",
          expiry_date: "2028-03-20",
          verified_by_user: true,
          extracted_summary:
            "Renewed ISO 9001:2015 • Scope: CNC Machining & Hydraulics • Valid till 20-Mar-2028",
        });
        showToast(
          "Gemini extracted expiry 20-Mar-2028. Audit rules re-evaluated automatically!"
        );
      } else {
        onUpdateVaultDoc({
          ...doc,
          verified_by_user: true,
          extracted_summary: doc.extracted_summary.replace(
            "CRAC verification pending",
            "CRAC Verified by Owner"
          ),
        });
        showToast(`${doc.title} marked Verified! Audit re-evaluated.`);
      }
      setExtractingDocId(null);
    }, 750);
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const target = vaultDocs.find((d) => d.doc_type === uploadTargetType);
    if (!target) return;

    setExtractingDocId(target.id);
    setTimeout(() => {
      onUpdateVaultDoc({
        ...target,
        file_name: file.name,
        file_size_kb: Math.max(120, Math.round(file.size / 1024)),
        issue_date: REFERENCE_TODAY,
        expiry_date:
          target.doc_type === "iso"
            ? "2028-06-30"
            : target.expiry_date,
        verified_by_user: true,
        extracted_summary:
          target.doc_type === "iso"
            ? `Extracted from ${file.name} • Valid till 30-Jun-2028`
            : `Extracted & Verified from ${file.name} (${Math.max(120, Math.round(file.size / 1024))} KB)`,
      });
      setExtractingDocId(null);
      showToast(`Uploaded ${file.name} via signed URL & extracted structured fields!`);
    }, 850);

    e.target.value = "";
  };

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-40 flex items-center justify-between gap-3 rounded-xl border border-emerald-400 bg-emerald-950 px-4 py-3 text-xs font-semibold text-white shadow-xl">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={onGoToAudit}
            className="shrink-0 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-slate-950 font-bold hover:bg-emerald-400 transition"
          >
            View Updated Audit →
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

      {/* Company Identity Profile Card (Live Inputs to Deterministic Engine) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-amber-400 shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {company.legal_name}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <ShieldCheck className="h-3 w-3" />
                  Supabase RLS Private Vault
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {company.registered_address}
              </p>
            </div>
          </div>

          {/* Interactive Seller Type & Turnover Simulator */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                Live Rule Input: Seller Type
              </div>
              <div className="mt-1 flex rounded-lg border border-indigo-200 bg-white p-0.5">
                {(["manufacturer", "reseller"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      onUpdateCompany({ ...company, seller_type: st })
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition ${
                      company.seller_type === st
                        ? st === "manufacturer"
                          ? "bg-slate-900 text-white"
                          : "bg-rose-600 text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {st === "manufacturer" ? "OEM Manufacturer" : "Trader / Reseller"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                3-FY Avg Turnover (₹L)
              </label>
              <input
                type="number"
                step="1"
                value={company.avg_turnover_lakhs}
                onChange={(e) =>
                  onUpdateCompany({
                    ...company,
                    avg_turnover_lakhs: Number(e.target.value) || 0,
                  })
                }
                className="mt-1 w-24 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-mono-code font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Verified Normalized Keys */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: "PAN", value: company.pan },
            { label: "GSTIN", value: company.gstin },
            { label: "Udyam Number", value: company.udyam_number },
            { label: "NIC Codes", value: company.nic_codes.join(", ") },
          ].map((kv) => (
            <div
              key={kv.label}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {kv.label}
              </div>
              <div className="mt-0.5 text-xs font-mono-code font-semibold text-slate-900 truncate">
                {kv.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Mobile Camera + Desktop Drag-and-Drop Banner */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 shrink-0">
            <FileUp className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Upload or Snap Stamped Certificates
            </h3>
            <p className="text-xs text-slate-500">
              Direct-to-Supabase signed upload • Gemini extracts UDIN, PAN, GSTIN &amp; expiry dates automatically.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={uploadTargetType}
            onChange={(e) => setUploadTargetType(e.target.value as DocType)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            <FileUp className="h-3.5 w-3.5" />
            Upload PDF
          </button>

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition md:hidden"
          >
            <Camera className="h-3.5 w-3.5" />
            Snap Photo
          </button>
        </div>
      </div>

      {/* Vault Documents Grid (Desktop) / Stack (Mobile) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {vaultDocs.map((doc) => {
          const badge = getExpiryBadge(doc.expiry_date);
          const isExtracting = extractingDocId === doc.id;
          const isIsoRisk =
            doc.doc_type === "iso" && doc.expiry_date === "2027-03-20";

          return (
            <div
              key={doc.id}
              className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-2xs transition ${
                isIsoRisk || !doc.verified_by_user
                  ? "border-amber-300 ring-1 ring-amber-100"
                  : "border-slate-200 hover:border-slate-300"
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
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                      <Clock className="h-3.5 w-3.5" />
                      Needs Sign-off
                    </span>
                  )}
                </div>

                <h3 className="mt-2.5 text-sm font-bold text-slate-900">
                  {doc.title}
                </h3>
                <p className="mt-0.5 text-[11px] font-mono-code text-slate-500 truncate">
                  {doc.file_name} • {doc.file_size_kb} KB
                </p>

                <div className="mt-2.5 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 border border-slate-100">
                  {doc.extracted_summary}
                </div>

                {isIsoRisk && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] text-rose-800 border border-rose-200">
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      Valid today, but expires <strong>26 days before</strong>{" "}
                      BHEL&apos;s Bid End + 90d cutoff (15-Apr-2027).
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <span className="text-[11px] text-slate-400">
                  Issued {formatDisplayDate(doc.issue_date)}
                </span>

                <div className="flex items-center gap-1.5">
                  {doc.doc_type === "iso" && doc.expiry_date === "2027-03-20" && (
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => handleSimulateRenewal(doc)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-60"
                    >
                      {isExtracting ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <FileCheck2 className="h-3 w-3" />
                      )}
                      Simulate Renewal
                    </button>
                  )}

                  {!doc.verified_by_user && (
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => handleSimulateRenewal(doc)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 transition disabled:opacity-60"
                    >
                      {isExtracting ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3" />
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
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition"
                  >
                    Replace
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
