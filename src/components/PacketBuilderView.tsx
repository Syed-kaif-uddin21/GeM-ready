"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  CheckCircle2,
  Download,
  Loader2,
  IndianRupee,
  ShieldCheck,
  Lock,
  ArrowDownUp,
  AlertTriangle,
} from "lucide-react";
import { AuditReport, CompanyProfile, TenderSpec, VaultDocument } from "@/lib/types";
import { buildBidReadyPacketPdf } from "@/lib/packetBuilder";
import { formatDisplayDate } from "@/lib/rulesEngine";

interface PacketBuilderViewProps {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  tender: TenderSpec;
  report: AuditReport;
  paidAndGenerated: boolean;
  onPacketGenerated: () => void;
  onBackToAudit: () => void;
  onGoToVault: () => void;
}

export default function PacketBuilderView({
  company,
  vaultDocs,
  tender,
  report,
  paidAndGenerated,
  onPacketGenerated,
  onBackToAudit,
  onGoToVault,
}: PacketBuilderViewProps) {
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

  const objectUrlRef = useRef<string | null>(null);
  const paymentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Revoke object URL on unmount or tender change
  useEffect(() => {
    setDownloadReady(null);
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, [tender.id]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      if (paymentTimerRef.current) {
        clearTimeout(paymentTimerRef.current);
      }
    };
  }, []);

  const generatePacketNow = async () => {
    setAssembling(true);
    setBuildError(null);
    try {
      const { bytes, fileName, pageCount } = await buildBidReadyPacketPdf(
        company,
        vaultDocs,
        tender
      );
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const blob = new Blob([new Uint8Array(bytes)], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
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
    if (paymentTimerRef.current) clearTimeout(paymentTimerRef.current);
    paymentTimerRef.current = setTimeout(async () => {
      setProcessingPayment(false);
      await generatePacketNow();
    }, 800);
  };

  const declarationTexts = {
    bid_security: `We, ${company.legal_name} (PAN: ${company.pan}, GSTIN: ${company.gstin}, Udyam: ${company.udyam_number}), submit this Bid Security Declaration in lieu of EMD (₹${tender.emd_amount_inr.toLocaleString("en-IN")}) for GeM Bid ${tender.gem_bid_number}. We accept 1-year suspension if we withdraw during the ${tender.bid_validity_days}-day validity period.`,
    non_blacklisting: `We, ${company.legal_name}, solemnly declare that our enterprise (PAN: ${company.pan}) is not blacklisted or debarred by any Central/State PSU, Defence organisation, or GeM portal as of ${formatDisplayDate(tender.bid_end_date)}.`,
    mii_declaration: `We certify that items offered under ${tender.gem_bid_number} qualify as Class-I Local Content (>50% local value addition) manufactured at our unit (${company.udyam_number}).`,
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackToAudit}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3.5 py-1.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332] hover:text-[#1B4332] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Audit
          </button>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#1B4332] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FAF7F0]">
                Bid Packet
              </span>
              <span className="text-xs font-mono-code font-medium text-[#5A574F]">
                {tender.gem_bid_number}
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#111312]">
              Ordered Technical Bid Packet
            </h1>
          </div>
        </div>

        <span className="rounded-full border border-[#B7DFC7] bg-[#EBF5EF] px-3 py-1 text-xs font-semibold text-[#1B4332]">
          Limit: ≤ 10 MB
        </span>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Required Document Order */}
        <section className="lg:col-span-5 editorial-card rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F] flex items-center gap-1.5">
              <ArrowDownUp className="h-3.5 w-3.5 text-[#1B4332]" />
              Required Document Order (Page {tender.clauses.packet_order.source_page})
            </h2>
            <span className="text-xs font-mono-code font-semibold text-[#111312]">
              {tender.packet_sequence.length} items
            </span>
          </div>

          {report.fail_count > 0 && (
            <div className="rounded-2xl border border-[#F2CACA] bg-[#FDF2F2] p-3.5 text-xs text-[#9B2C2C] space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {report.fail_count} audit blocker(s) remain. You can assemble
                  a draft packet now, then resolve blockers in Vault before
                  submission.
                </span>
              </div>
              <button
                type="button"
                onClick={onGoToVault}
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:text-[#111312] transition"
              >
                Fix in Vault <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}

          <ol className="space-y-2">
            {tender.packet_sequence.map((item) => (
              <li
                key={item.order}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1B4332] text-[10px] font-semibold text-[#FAF7F0]">
                    {item.order}
                  </span>
                  <span className="font-medium text-[#111312] leading-snug">
                    {item.label}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                    item.source_type === "generated"
                      ? "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]"
                      : "border-[#D7CEBC] bg-[#EFE8DC] text-[#111312]"
                  }`}
                >
                  {item.source_type === "generated" ? "Generated" : "Vault"}
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Right: Statutory Declarations + Payment/Download */}
        <section className="lg:col-span-7 flex flex-col justify-between gap-5">
          <div className="editorial-card rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                Statutory Declarations
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B7DFC7] bg-[#EBF5EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B4332]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Entity Verified
              </span>
            </div>

            {/* Responsive Annexure Switcher */}
            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 sand-neo-well rounded-2xl sm:rounded-full p-1">
              {[
                {
                  key: "bid_security",
                  shortLabel: "Ann-A · EMD",
                  label: "Bid Security (Ann-A)",
                },
                {
                  key: "non_blacklisting",
                  shortLabel: "Ann-B · Ethics",
                  label: "Non-Blacklisting (Ann-B)",
                },
                {
                  key: "mii_declaration",
                  shortLabel: "Ann-C · MII",
                  label: "MII Local Content (Ann-C)",
                },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelectedDecl(t.key as typeof selectedDecl)}
                  className={`rounded-xl sm:rounded-full px-2 sm:px-3.5 py-2 sm:py-1.5 text-[11px] sm:text-xs font-semibold transition text-center ${
                    selectedDecl === t.key
                      ? "sand-neo-pill-active"
                      : "text-[#5A574F] hover:text-[#111312]"
                  }`}
                >
                  <span className="sm:hidden">{t.shortLabel}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              ))}
            </div>

            {/* Letterhead Preview */}
            <div className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DACB] pb-2.5 text-[11px] font-mono-code text-[#5A574F]">
                <span className="font-semibold text-[#111312]">
                  {company.legal_name.toUpperCase()}
                </span>
                <span>PAN: {company.pan}</span>
              </div>
              <p className="text-[13px] leading-relaxed text-[#2C2E2B]">
                {declarationTexts[selectedDecl]}
              </p>
              <div className="pt-2 flex flex-wrap items-end justify-between gap-2 border-t border-[#EFE8DC]">
                <div>
                  <div className="font-display text-base italic font-semibold text-[#111312]">
                    {company.signatory_name}
                  </div>
                  <div className="text-[11px] text-[#5A574F]">
                    {company.signatory_designation} · Authorised Signatory
                  </div>
                </div>
                <span className="rounded-full border border-[#E2DACB] bg-[#EFE8DC] px-2.5 py-1 text-[10px] font-mono-code font-medium text-[#5A574F]">
                  Auto-Populated from Vault
                </span>
              </div>
            </div>
          </div>

          {/* Checkout or Ready Card */}
          {downloadReady ? (
            <div className="rounded-2xl border border-[#1B4332] bg-[#1B4332] p-5 text-[#FAF7F0] space-y-4 shadow-lg">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-[#95D5B2] shrink-0 mt-0.5" />
                <div>
                  <div className="font-display text-xl font-semibold">
                    Packet Ready for Download
                  </div>
                  <div className="mt-0.5 text-xs font-mono-code text-[#D4E7DC]">
                    {downloadReady.fileName} · {downloadReady.pageCount} pages ·{" "}
                    {downloadReady.sizeKb} KB
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={downloadReady.url}
                  download={downloadReady.fileName}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#FAF7F0] px-5 py-2.5 text-xs font-semibold text-[#111312] hover:bg-[#EFE8DC] transition"
                >
                  <Download className="h-4 w-4 text-[#1B4332]" />
                  Download PDF
                </a>
                <button
                  type="button"
                  onClick={onBackToAudit}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-white/25 px-4 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-white/10 transition"
                >
                  Return to Audit
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#111312] p-5 text-[#FAF7F0] space-y-4 shadow-lg border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-[#FAF7F0]">
                  <IndianRupee className="h-3.5 w-3.5 text-[#95D5B2]" />
                  Packet Generation Fee
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#B5AEA0]">
                  <Lock className="h-3 w-3" />
                  PDF Export
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentTier("packet_699")}
                  className={`rounded-xl border p-3 text-left transition ${
                    paymentTier === "packet_699"
                      ? "border-[#95D5B2] bg-[#1B4332]/70 text-[#FAF7F0]"
                      : "border-white/15 bg-white/5 text-[#D4CBB9] hover:bg-white/10"
                  }`}
                >
                  <div className="text-xs font-semibold">
                    ₹699 · Single Bid Packet
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-80">
                    Annexures + Merged PDF
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentTier("pro_1999")}
                  className={`rounded-xl border p-3 text-left transition ${
                    paymentTier === "pro_1999"
                      ? "border-[#95D5B2] bg-[#1B4332]/70 text-[#FAF7F0]"
                      : "border-white/15 bg-white/5 text-[#D4CBB9] hover:bg-white/10"
                  }`}
                >
                  <div className="text-xs font-semibold">
                    ₹1,999 / mo · MSME Pro
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-80">
                    Unlimited Audits &amp; Packets
                  </div>
                </button>
              </div>

              {buildError && (
                <div className="rounded-xl border border-[#F2CACA] bg-[#FDF2F2] px-3 py-2 text-xs text-[#9B2C2C]">
                  {buildError}
                </div>
              )}

              <button
                type="button"
                disabled={processingPayment || assembling}
                onClick={handlePayAndAssemble}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#1B4332] px-5 py-3 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition disabled:opacity-60"
              >
                {processingPayment ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#95D5B2]" />
                    Confirming UPI payment...
                  </>
                ) : assembling ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#95D5B2]" />
                    Building PDF packet...
                  </>
                ) : paidAndGenerated ? (
                  <>
                    <FileText className="h-4 w-4 text-[#95D5B2]" />
                    Rebuild PDF Packet
                  </>
                ) : (
                  <>
                    Pay {paymentTier === "packet_699" ? "₹699" : "₹1,999"}{" "}
                    (UPI) &amp; Build Packet
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
