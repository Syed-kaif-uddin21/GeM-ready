"use client";

import React, { useState } from "react";
import {
  X,
  FileText,
  CheckCircle2,
  Download,
  Loader2,
  IndianRupee,
  ShieldCheck,
  Sparkles,
  Lock,
  ArrowDownUp,
} from "lucide-react";
import { AuditReport, CompanyProfile, TenderSpec, VaultDocument } from "@/lib/types";
import { buildBidReadyPacketPdf } from "@/lib/packetBuilder";
import { formatDisplayDate } from "@/lib/rulesEngine";

interface PacketBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  tender: TenderSpec;
  report: AuditReport;
  paidAndGenerated: boolean;
  onPacketGenerated: () => void;
}

export default function PacketBuilderModal({
  isOpen,
  onClose,
  company,
  vaultDocs,
  tender,
  report,
  paidAndGenerated,
  onPacketGenerated,
}: PacketBuilderModalProps) {
  const [selectedDecl, setSelectedDecl] = useState<
    "bid_security" | "non_blacklisting" | "mii_declaration"
  >("bid_security");
  const [paymentTier, setPaymentTier] = useState<"packet_699" | "pro_1999">(
    "packet_699"
  );
  const [processingPayment, setProcessingPayment] = useState(false);
  const [assembling, setAssembling] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [downloadReady, setDownloadReady] = useState<{
    url: string;
    fileName: string;
    sizeKb: string;
    pageCount: number;
  } | null>(null);

  if (!isOpen) return null;

  const generatePacketNow = async () => {
    setAssembling(true);
    setBuildError(null);
    try {
      const { bytes, fileName, pageCount } = await buildBidReadyPacketPdf(
        company,
        vaultDocs,
        tender
      );
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      setDownloadReady({
        url,
        fileName,
        sizeKb: (bytes.byteLength / 1024).toFixed(1),
        pageCount,
      });
      onPacketGenerated();
    } catch (err: any) {
      console.error("Packet build failed:", err);
      setBuildError(err?.message ?? "Failed to assemble PDF packet.");
    } finally {
      setAssembling(false);
    }
  };

  const handlePayAndAssemble = async () => {
    if (paidAndGenerated) {
      await generatePacketNow();
      return;
    }
    setProcessingPayment(true);
    setTimeout(async () => {
      setProcessingPayment(false);
      await generatePacketNow();
    }, 900);
  };

  const declarationTexts = {
    bid_security: `We, ${company.legal_name} (PAN: ${company.pan}, GSTIN: ${company.gstin}, Udyam: ${company.udyam_number}), submit this Bid Security Declaration in lieu of EMD (₹${tender.emd_amount_inr.toLocaleString("en-IN")}) for GeM Bid ${tender.gem_bid_number}. We accept 1-year suspension if we withdraw during the ${tender.bid_validity_days}-day validity period.`,
    non_blacklisting: `We, ${company.legal_name}, solemnly declare that our enterprise (PAN: ${company.pan}) is not blacklisted or debarred by any Central/State PSU, Defence organisation, or GeM portal as of ${formatDisplayDate(tender.bid_end_date)}.`,
    mii_declaration: `We certify that items offered under ${tender.gem_bid_number} qualify as Class-I Local Content (>50% local value addition) manufactured at our Bengaluru unit (${company.udyam_number}).`,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-950">
                ReportLab + PyMuPDF Builder
              </span>
              <span className="text-xs font-mono-code text-slate-300">
                {tender.gem_bid_number}
              </span>
            </div>
            <h2 className="mt-1 text-base font-bold">
              1-Click Ordered Bid-Ready Packet Assembler
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 lg:grid-cols-2 gap-0 overflow-y-auto custom-scrollbar">
          {/* Left: Exact ATC Sequence */}
          <div className="border-b lg:border-b-0 lg:border-r border-slate-200 p-5 bg-slate-50/70">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <ArrowDownUp className="h-3.5 w-3.5 text-indigo-600" />
                Exact ATC Sequence (Page {tender.clauses.packet_order.source_page})
              </h3>
              <span className="text-[11px] font-semibold text-emerald-700">
                Cap: ≤ 10 MB
              </span>
            </div>

            {report.fail_count > 0 && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <strong>Note:</strong> {report.fail_count} fatal blocker(s)
                still exist in Audit. You can still preview &amp; test packet
                assembly now, then fix the Vault item before GeM upload.
              </div>
            )}

            <ol className="space-y-2">
              {tender.packet_sequence.map((item) => (
                <li
                  key={item.order}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                      {item.order}
                    </span>
                    <span className="font-medium text-slate-800 leading-snug">
                      {item.label}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.source_type === "generated"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-indigo-100 text-indigo-800"
                    }`}
                  >
                    {item.source_type === "generated"
                      ? "Auto-Drafted"
                      : "Vault PDF"}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          {/* Right: Auto-Populated Declaration Preview + Razorpay Checkout */}
          <div className="flex flex-col justify-between p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Auto-Populated Annexures (Live Preview)
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Vault Identity
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {[
                  { key: "bid_security", label: "Bid Security (Ann-A)" },
                  { key: "non_blacklisting", label: "Non-Blacklisting (Ann-B)" },
                  { key: "mii_declaration", label: "MII Local Content (Ann-C)" },
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setSelectedDecl(t.key as any)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      selectedDecl === t.key
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                <div className="mb-1.5 flex items-center justify-between border-b border-slate-200 pb-1.5 text-[11px] font-mono-code text-slate-500">
                  <span>LETTERHEAD: {company.legal_name}</span>
                  <span>PAN: {company.pan}</span>
                </div>
                <p>{declarationTexts[selectedDecl]}</p>
                <div className="mt-3 text-[11px] font-semibold text-slate-900">
                  Sd/- {company.signatory_name} ({company.signatory_designation})
                </div>
              </div>
            </div>

            {/* Razorpay UPI Tier Selection OR Download Ready */}
            {downloadReady ? (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-sm font-bold text-emerald-950">
                        Bid-Ready Packet Assembled &amp; Compressed!
                      </div>
                      <div className="text-xs text-emerald-800">
                        {downloadReady.fileName} • {downloadReady.pageCount} pages
                        • {downloadReady.sizeKb} KB (Under 10 MB GeM Cap)
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={downloadReady.url}
                    download={downloadReady.fileName}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-800 transition"
                  >
                    <Download className="h-4 w-4" />
                    Download Assembled PDF
                  </a>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition"
                  >
                    Back to Audit Matrix
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <IndianRupee className="h-3.5 w-3.5 text-amber-600" />
                    Razorpay UPI Pay-Per-Bid (Demo Sandbox)
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <Lock className="h-3 w-3" />
                    10-min Signed Download
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentTier("packet_699")}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      paymentTier === "packet_699"
                        ? "border-slate-900 bg-white ring-2 ring-slate-900/10"
                        : "border-slate-200 bg-white/60 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">
                      ₹699 • Single Packet
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Declarations + Ordered PDF
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentTier("pro_1999")}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      paymentTier === "pro_1999"
                        ? "border-slate-900 bg-white ring-2 ring-slate-900/10"
                        : "border-slate-200 bg-white/60 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">
                      ₹1,999 / mo • MSME Pro
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Unlimited Audits &amp; Packets
                    </div>
                  </button>
                </div>

                {buildError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    {buildError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={processingPayment || assembling}
                  onClick={handlePayAndAssemble}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow hover:bg-slate-800 transition disabled:opacity-60"
                >
                  {processingPayment ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                      Verifying UPI Payment (Demo)...
                    </>
                  ) : assembling ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                      Stitching &amp; Compressing PDF Packet...
                    </>
                  ) : paidAndGenerated ? (
                    <>
                      <FileText className="h-4 w-4 text-amber-400" />
                      Re-Build &amp; Download Packet PDF
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      Simulate UPI Payment ({paymentTier === "packet_699" ? "₹699" : "₹1,999"}) &amp; Build PDF
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
