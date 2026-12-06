"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  CheckCircle2,
  Download,
  Loader2,
  IndianRupee,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  FileCheck2,
  PenLine,
} from "lucide-react";
import {
  AuditReport,
  CompanyProfile,
  DocType,
  TenderSpec,
  VaultDocument,
} from "@/lib/types";
import { buildBidReadyPacketPdf } from "@/lib/packetBuilder";
import { formatDisplayDate } from "@/lib/rulesEngine";
import { evaluateVaultDoc } from "@/lib/vaultStatus";

interface PacketBuilderViewProps {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  tender: TenderSpec;
  report: AuditReport;
  paidAndGenerated: boolean;
  onPacketGenerated: () => void;
  onBackToAudit: () => void;
  onGoToVault: () => void;
  onJumpToVaultDoc: (docType: DocType) => void;
  onJumpToAuditRule: (ruleId: string) => void;
}

type DeclKey = "bid_security" | "non_blacklisting" | "mii_declaration";

export default function PacketBuilderView({
  company,
  vaultDocs,
  tender,
  report,
  paidAndGenerated,
  onPacketGenerated,
  onBackToAudit,
  onGoToVault,
  onJumpToVaultDoc,
  onJumpToAuditRule,
}: PacketBuilderViewProps) {
  const [selectedOrder, setSelectedOrder] = useState<number>(8);
  const [paymentTier, setPaymentTier] = useState<"packet_699" | "pro_1999">(
    "packet_699"
  );
  const [reviewedDeclarations, setReviewedDeclarations] = useState(false);
  const [eSignConfirmed, setESignConfirmed] = useState(false);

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

  const docMap = useMemo(
    () => new Map(vaultDocs.map((d) => [d.doc_type, d])),
    [vaultDocs]
  );

  // Evaluate each of the 10 items in the ordered packet sequence
  const evaluatedSequence = useMemo(() => {
    return tender.packet_sequence.map((item) => {
      if (item.source_type === "vault" && item.doc_type) {
        const vDoc = docMap.get(item.doc_type);
        if (!vDoc) {
          return {
            ...item,
            vaultDoc: null,
            status: "blocker" as const,
            statusLabel: "Missing",
            warningText: "Upload missing document in Vault",
          };
        }
        const ev = evaluateVaultDoc(
          vDoc,
          report.required_cert_valid_until,
          tender.gem_bid_number
        );
        if (ev.status === "blocker") {
          return {
            ...item,
            vaultDoc: vDoc,
            status: "blocker" as const,
            statusLabel: "Expires before cutoff",
            warningText: ev.riskMessage,
          };
        }
        if (ev.status === "pending" || ev.status === "expiring") {
          return {
            ...item,
            vaultDoc: vDoc,
            status: "pending" as const,
            statusLabel:
              ev.status === "pending" ? "Pending CRAC" : ev.label,
            warningText: ev.riskMessage,
          };
        }
        return {
          ...item,
          vaultDoc: vDoc,
          status: "ready" as const,
          statusLabel: "Ready",
          warningText: null,
        };
      }

      // Generated drafts (Cover Index + Declarations)
      const isDecl =
        item.declaration_id === "bid_security" ||
        item.declaration_id === "non_blacklisting" ||
        item.declaration_id === "mii_declaration";

      if (isDecl && (!reviewedDeclarations || !eSignConfirmed)) {
        return {
          ...item,
          vaultDoc: null,
          status: "pending" as const,
          statusLabel: "Needs review",
          warningText: "Review declaration and confirm e-sign before assembly.",
        };
      }

      return {
        ...item,
        vaultDoc: null,
        status: "ready" as const,
        statusLabel: "Ready",
        warningText: null,
      };
    });
  }, [
    tender.packet_sequence,
    tender.gem_bid_number,
    docMap,
    report.required_cert_valid_until,
    reviewedDeclarations,
    eSignConfirmed,
  ]);

  const readyItemCount = evaluatedSequence.filter(
    (s) => s.status === "ready"
  ).length;
  const totalItems = evaluatedSequence.length;

  // Estimate combined packet size in MB from vault doc sizes + generated sheets
  const totalVaultKb = vaultDocs.reduce((acc, d) => acc + d.file_size_kb, 0);
  const estimatedMb = Math.min(
    9.8,
    Math.max(1.2, Number(((totalVaultKb + 420) / 1024).toFixed(1)))
  );
  const sizePct = Math.min(100, (estimatedMb / 10) * 100);

  const selectedItem =
    evaluatedSequence.find((i) => i.order === selectedOrder) ??
    evaluatedSequence[0];

  const activeDeclKey: DeclKey =
    selectedItem?.declaration_id === "non_blacklisting"
      ? "non_blacklisting"
      : selectedItem?.declaration_id === "mii_declaration"
      ? "mii_declaration"
      : "bid_security";

  const selectDeclTab = (key: DeclKey) => {
    const match = evaluatedSequence.find((i) => i.declaration_id === key);
    if (match) setSelectedOrder(match.order);
  };

  const blockers = report.checks.filter((c) => c.status === "FAIL_FATAL");
  const hasBlockers = blockers.length > 0;
  const canBuildPacket =
    !hasBlockers && reviewedDeclarations && eSignConfirmed;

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
    if (!canBuildPacket) return;
    if (paidAndGenerated) {
      await generatePacketNow();
      return;
    }
    setProcessingPayment(true);
    if (paymentTimerRef.current) clearTimeout(paymentTimerRef.current);
    paymentTimerRef.current = setTimeout(async () => {
      setProcessingPayment(false);
      await generatePacketNow();
    }, 750);
  };

  const declarationTexts: Record<DeclKey, string> = {
    bid_security: `We, ${company.legal_name} (PAN: ${company.pan}, GSTIN: ${company.gstin}, Udyam: ${company.udyam_number}), submit this Bid Security Declaration in lieu of EMD (₹${tender.emd_amount_inr.toLocaleString("en-IN")}) for GeM Bid ${tender.gem_bid_number}. We accept 1-year suspension if we withdraw during the ${tender.bid_validity_days}-day validity period.`,
    non_blacklisting: `We, ${company.legal_name}, solemnly declare that our enterprise (PAN: ${company.pan}) is not blacklisted or debarred by any Central/State PSU, Defence organisation, or GeM portal as of ${formatDisplayDate(tender.bid_end_date)}.`,
    mii_declaration: `We certify that items offered under ${tender.gem_bid_number} qualify as Class-I Local Content (>50% local value addition) manufactured at our unit (${company.udyam_number}).`,
  };

  const blockerPrimary = blockers[0];

  const handleResolveBlockerLink = () => {
    if (!blockerPrimary) {
      onGoToVault();
      return;
    }
    if (blockerPrimary.rule_id === "RULE_ISO_EXPIRY_WINDOW") {
      onJumpToVaultDoc("iso");
    } else if (blockerPrimary.rule_id === "RULE_PAST_WORK_ORDER") {
      onJumpToVaultDoc("work_order");
    } else {
      onJumpToAuditRule(blockerPrimary.rule_id);
    }
  };

  const flowSteps = [
    {
      label: "Audit",
      done: !hasBlockers,
      active: false,
      onClick: onBackToAudit,
    },
    {
      label: "Vault",
      done: readyItemCount >= 6,
      active: false,
      onClick: onGoToVault,
    },
    {
      label: "Declarations",
      done: reviewedDeclarations && eSignConfirmed,
      active: !reviewedDeclarations || !eSignConfirmed,
      onClick: () => selectDeclTab("bid_security"),
    },
    {
      label: "Packet",
      done: Boolean(downloadReady),
      active: reviewedDeclarations && eSignConfirmed,
      onClick: undefined,
    },
  ];

  const disabledReason = hasBlockers
    ? `Resolve ${blockers.length} audit blocker${blockers.length > 1 ? "s" : ""} before payment and final assembly.`
    : !reviewedDeclarations || !eSignConfirmed
    ? "Check the declaration review box and confirm digital sign-off above."
    : null;

  return (
    <div className="space-y-4">
      {/* 4-Step Flow Strip + Editorial Title */}
      <div className="space-y-2.5">
        <nav
          aria-label="Workflow progress"
          className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums-ui"
        >
          {flowSteps.map((st, idx) => (
            <React.Fragment key={st.label}>
              {idx > 0 && (
                <ChevronRight className="h-3.5 w-3.5 text-[#8C7E71]" />
              )}
              <button
                type="button"
                disabled={!st.onClick}
                onClick={st.onClick}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  st.active
                    ? "bg-[#3B2A20] text-[#FAF6EE]"
                    : st.done
                    ? "bg-[#EBF5EF] text-[#166534] border border-[#B7DFC7]"
                    : "bg-[#ECE3D3] text-[#6B5B4E] hover:text-[#2A211B]"
                }`}
              >
                {st.done && <Check className="h-3 w-3" />}
                <span>{st.label}</span>
              </button>
            </React.Fragment>
          ))}
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-[#6B5B4E] tabular-nums-ui">
              {tender.gem_bid_number} · {tender.buyer_name}
            </div>
            <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-[#2A211B]">
              Ordered Technical Bid Packet
            </h1>
          </div>

          <div className="rounded-full border border-[#DDD2C0] bg-[#FAF6EE] px-3.5 py-1.5 text-xs tabular-nums-ui font-semibold text-[#2A211B]">
            Ready for{" "}
            <span className="text-[#166534]">
              {readyItemCount} of {totalItems}
            </span>{" "}
            items
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Linked 10-Item Sequence Checklist */}
        <section className="lg:col-span-5 rounded-2xl border border-[#DDD2C0] bg-[#FAF6EE] p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B5B4E]">
                Required Document Order · Page{" "}
                {tender.clauses.packet_order.source_page}
              </h2>
              <span className="text-xs tabular-nums-ui font-semibold text-[#2A211B]">
                {readyItemCount} of {totalItems} ready
              </span>
            </div>

            {/* Total Size Meter next to File List */}
            <div className="rounded-xl border border-[#DDD2C0] bg-[#F5EFE4] px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] tabular-nums-ui">
                <span className="font-medium text-[#6B5B4E]">
                  Estimated bundle size (GeM limit 10 MB)
                </span>
                <span className="font-semibold text-[#2A211B]">
                  {estimatedMb.toFixed(1)} MB of 10 MB
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DDD2C0]">
                <div
                  className="h-full rounded-full bg-[#1B4332] transition-all"
                  style={{ width: `${sizePct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Specific Blocker Alert Naming Check & Direct Link */}
          {hasBlockers && blockerPrimary && (
            <div className="rounded-xl border border-[#F2CACA] bg-[#FDF2F2] p-3.5 text-xs text-[#B93829] space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    Blocked by: {blockerPrimary.title}
                  </div>
                  <div className="text-[11px] text-[#8E2A20]">
                    Source: Page {blockerPrimary.source_page} (
                    {blockerPrimary.clause_ref}) · {blockerPrimary.evaluated_values}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={handleResolveBlockerLink}
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:text-[#2A211B] transition"
                >
                  Resolve in{" "}
                  {blockerPrimary.rule_id === "RULE_ISO_EXPIRY_WINDOW"
                    ? "Vault"
                    : "Audit"}{" "}
                  <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToAuditRule(blockerPrimary.rule_id)}
                  className="inline-flex items-center gap-1 font-medium text-[#6B5B4E] hover:text-[#2A211B]"
                >
                  Inspect clause on p.{blockerPrimary.source_page}
                </button>
              </div>
            </div>
          )}

          {/* Selectable 10-Item Sequence Rows */}
          <ol className="space-y-2">
            {evaluatedSequence.map((item) => {
              const isSelected = selectedOrder === item.order;
              const statusPill =
                item.status === "ready"
                  ? "border-[#B7DFC7] bg-[#EBF5EF] text-[#166534]"
                  : item.status === "blocker"
                  ? "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]"
                  : "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]";

              return (
                <li key={item.order}>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(item.order)}
                    aria-current={isSelected ? "step" : undefined}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                      isSelected
                        ? "border-[#1B4332] bg-[#EFE8DC] ring-2 ring-[#1B4332]/15"
                        : "border-[#DDD2C0] bg-[#F5EFE4]/75 hover:border-[#6B5B4E]/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] tabular-nums-ui font-semibold ${
                          isSelected
                            ? "bg-[#1B4332] text-[#FAF6EE]"
                            : "bg-[#3B2A20] text-[#FAF6EE]"
                        }`}
                      >
                        {item.order}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#2A211B] leading-snug">
                          {item.label}
                        </div>
                        <div className="text-[10px] font-medium text-[#6B5B4E]">
                          Origin:{" "}
                          {item.source_type === "generated"
                            ? "Auto-drafted"
                            : "Master Vault"}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${statusPill}`}
                    >
                      {item.statusLabel}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Right: Linked Document/Declaration Preview + Review/E-Sign + Coffee Brown Fee Card */}
        <section className="lg:col-span-7 space-y-4">
          {/* Linked Preview Card */}
          <div className="rounded-2xl border border-[#DDD2C0] bg-[#FAF6EE] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B5B4E]">
                  Item {selectedItem.order} of {totalItems} ·{" "}
                  {selectedItem.source_type === "generated"
                    ? "Draft Preview"
                    : "Vault Attachment"}
                </span>
                <h2 className="font-display text-lg font-semibold text-[#2A211B]">
                  {selectedItem.label}
                </h2>
              </div>

              {/* Plain-English Declaration Filter Tabs */}
              <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 sand-neo-well rounded-2xl sm:rounded-full p-1">
                {[
                  {
                    key: "bid_security" as const,
                    title: "Bid Security",
                    code: "Ann-A",
                  },
                  {
                    key: "non_blacklisting" as const,
                    title: "Non-Blacklisting",
                    code: "Ann-B",
                  },
                  {
                    key: "mii_declaration" as const,
                    title: "Local Content",
                    code: "Ann-C",
                  },
                ].map((t) => {
                  const isTabActive =
                    selectedItem.declaration_id === t.key ||
                    (selectedItem.source_type === "vault" &&
                      t.key === activeDeclKey &&
                      false);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => selectDeclTab(t.key)}
                      className={`rounded-xl sm:rounded-full px-2.5 sm:px-3 py-1.5 text-center transition ${
                        isTabActive
                          ? "sand-neo-pill-active"
                          : "text-[#6B5B4E] hover:text-[#2A211B]"
                      }`}
                    >
                      <span className="block text-[11px] font-semibold leading-tight">
                        {t.title}
                      </span>
                      <span className="block text-[9px] font-medium opacity-75">
                        {t.code}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Preview Body: Either Vault Doc Sheet (items 2-7) OR Declaration/Cover Sheet (items 1, 8-10) */}
            {selectedItem.source_type === "vault" && selectedItem.doc_type ? (
              <div className="rounded-2xl border border-[#DDD2C0] bg-[#F5EFE4] p-4 sm:p-5 space-y-3 text-xs tabular-nums-ui">
                {selectedItem.vaultDoc ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD2C0] pb-2.5">
                      <div className="flex items-center gap-2 font-semibold text-[#2A211B]">
                        <FileCheck2 className="h-4 w-4 text-[#1B4332]" />
                        <span>{selectedItem.vaultDoc.title}</span>
                      </div>
                      <span className="text-[#6B5B4E]">
                        {selectedItem.vaultDoc.file_name} (
                        {selectedItem.vaultDoc.file_size_kb} KB)
                      </span>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#6B5B4E]">
                          Issued
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[#2A211B] whitespace-nowrap">
                          {formatDisplayDate(selectedItem.vaultDoc.issue_date)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#6B5B4E]">
                          Valid Through
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[#2A211B] whitespace-nowrap">
                          {selectedItem.vaultDoc.expiry_date
                            ? formatDisplayDate(
                                selectedItem.vaultDoc.expiry_date
                              )
                            : "No expiry"}
                        </dd>
                      </div>
                    </dl>

                    <div className="rounded-xl border border-[#DDD2C0] bg-[#FAF6EE] p-3 text-[#2A211B] leading-relaxed">
                      {selectedItem.vaultDoc.extracted_summary}
                    </div>

                    {selectedItem.warningText && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F2CACA] bg-[#FDF2F2] px-3 py-2 text-[#B93829]">
                        <span>{selectedItem.warningText}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onJumpToVaultDoc(selectedItem.doc_type!)
                          }
                          className="shrink-0 font-semibold underline"
                        >
                          Update in Vault
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[#B93829]">
                    Document missing from Vault. Upload it before assembling.
                  </p>
                )}
              </div>
            ) : selectedItem.declaration_id === "cover_index" ? (
              <div className="rounded-2xl border border-[#DDD2C0] bg-[#F5EFE4] p-4 sm:p-5 space-y-3 text-xs tabular-nums-ui">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD2C0] pb-2">
                  <span className="font-semibold text-[#2A211B]">
                    {company.legal_name.toUpperCase()}
                  </span>
                  <span className="text-[#6B5B4E]">
                    Bid {tender.gem_bid_number}
                  </span>
                </div>
                <p className="text-[#2A211B] leading-relaxed">
                  Generated Page 1 Covering Index listing all {totalItems}{" "}
                  ATC-ordered sections, entity PAN ({company.pan}), GSTIN (
                  {company.gstin}), and Udyam ({company.udyam_number}) for{" "}
                  {tender.buyer_name}.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#DDD2C0] bg-[#F5EFE4] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD2C0] pb-2.5 text-[11px] tabular-nums-ui text-[#6B5B4E]">
                  <span className="font-semibold text-[#2A211B]">
                    {company.legal_name.toUpperCase()}
                  </span>
                  <span>
                    PAN {company.pan} · GSTIN {company.gstin}
                  </span>
                </div>

                <p className="text-[13px] leading-relaxed text-[#2A211B] tabular-nums-ui">
                  {declarationTexts[activeDeclKey]}
                </p>

                <div className="pt-2.5 border-t border-[#DDD2C0] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#2A211B]">
                      {company.signatory_name}
                    </div>
                    <div className="text-[11px] text-[#6B5B4E]">
                      {company.signatory_designation} · Authorised Signatory
                    </div>
                  </div>

                  <span className="rounded-full border border-[#DDD2C0] bg-[#EAE5DA] px-2.5 py-1 text-[11px] font-medium text-[#4A554E]">
                    Populated from Vault
                  </span>
                </div>
              </div>
            )}

            {/* Mandatory Declaration Review & E-Sign Confirmation Step */}
            <div className="rounded-2xl border border-[#DDD2C0] bg-[#F5EFE4]/70 p-3.5 space-y-2.5 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reviewedDeclarations}
                  onChange={(e) => setReviewedDeclarations(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#6B5B4E] accent-[#1B4332]"
                />
                <span className="text-[#2A211B] leading-snug">
                  I have reviewed the statutory declarations and verified that
                  PAN ({company.pan}), GSTIN ({company.gstin}), and Udyam match
                  our tender submission.
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#DDD2C0]">
                <div className="flex items-center gap-2 text-[#6B5B4E]">
                  <PenLine className="h-3.5 w-3.5 text-[#3B2A20]" />
                  <span>
                    {eSignConfirmed
                      ? `Digital sign-off confirmed by ${company.signatory_name}`
                      : "Confirm authorised DSC / Aadhaar e-sign before export"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setESignConfirmed((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    eSignConfirmed
                      ? "border border-[#B7DFC7] bg-[#EBF5EF] text-[#166534]"
                      : "border border-[#DDD2C0] bg-[#FAF6EE] text-[#2A211B] hover:border-[#1B4332]"
                  }`}
                >
                  {eSignConfirmed ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      e-Sign Confirmed
                    </>
                  ) : (
                    "Confirm e-Sign"
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Readiness Summary Bridge (No Empty Dead Zone) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DDD2C0] bg-[#FAF6EE] px-4 py-3 text-xs tabular-nums-ui">
            <div className="flex items-center gap-2 font-semibold text-[#2A211B]">
              <ShieldCheck
                className={`h-4 w-4 ${
                  hasBlockers ? "text-[#B93829]" : "text-[#166534]"
                }`}
              />
              <span>
                Packet ready for {readyItemCount} of {totalItems} items
              </span>
            </div>
            <span className="text-[#6B5B4E]">
              {hasBlockers
                ? `${blockers.length} blocker must be cleared first`
                : reviewedDeclarations && eSignConfirmed
                ? "Declarations reviewed & digitally signed"
                : "Review & confirm e-sign above"}
            </span>
          </div>

          {/* Checkout or Download Ready Card (Deep Coffee Brown #3B2A20 + Forest Green CTA) */}
          {downloadReady ? (
            <div className="rounded-2xl border border-[#1B4332] bg-[#1B4332] p-5 text-[#FAF6EE] space-y-4 shadow-md">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-[#B7DFC7] shrink-0 mt-0.5" />
                <div>
                  <div className="font-display text-xl font-semibold">
                    Packet Ready for Download
                  </div>
                  <div className="mt-0.5 text-xs tabular-nums-ui text-[#DCECE3]">
                    {downloadReady.fileName} · {downloadReady.pageCount} pages ·{" "}
                    {downloadReady.sizeKb} KB
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={downloadReady.url}
                  download={downloadReady.fileName}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#FAF6EE] px-5 py-2.5 text-xs font-semibold text-[#2A211B] hover:bg-[#EFE8DC] transition"
                >
                  <Download className="h-4 w-4 text-[#1B4332]" />
                  Download PDF
                </a>
                <button
                  type="button"
                  onClick={onBackToAudit}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-white/30 px-4 py-2.5 text-xs font-semibold text-[#FAF6EE] hover:bg-white/10 transition"
                >
                  Return to Audit
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#3B2A20] p-5 text-[#FAF6EE] space-y-4 shadow-md border border-[#563F31]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-[#FAF6EE]">
                  <IndianRupee className="h-3.5 w-3.5 text-[#D8C5B4]" />
                  Packet Assembly Fee
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#EFE8DC]">
                  PDF Export · Included
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 tabular-nums-ui">
                <button
                  type="button"
                  onClick={() => setPaymentTier("packet_699")}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    paymentTier === "packet_699"
                      ? "border-[#FAF6EE] bg-[#523B2D] text-[#FAF6EE] ring-1 ring-[#FAF6EE]/40"
                      : "border-white/15 bg-white/5 text-[#D8C5B4] hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      ₹699 · Single Bid Packet
                    </span>
                    {paymentTier === "packet_699" && (
                      <span className="rounded-full bg-[#1B4332] px-2 py-0.5 text-[10px] font-semibold text-[#FAF6EE]">
                        Selected
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] opacity-85">
                    3 signed annexures + ordered PDF
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentTier("pro_1999")}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    paymentTier === "pro_1999"
                      ? "border-[#FAF6EE] bg-[#523B2D] text-[#FAF6EE] ring-1 ring-[#FAF6EE]/40"
                      : "border-white/15 bg-white/5 text-[#D8C5B4] hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      ₹1,999 / mo · MSME Pro
                    </span>
                    {paymentTier === "pro_1999" && (
                      <span className="rounded-full bg-[#1B4332] px-2 py-0.5 text-[10px] font-semibold text-[#FAF6EE]">
                        Selected
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] opacity-85">
                    Pays off after 3 packets per month
                  </div>
                </button>
              </div>

              {buildError && (
                <div className="rounded-xl border border-[#F2CACA] bg-[#FDF2F2] px-3 py-2 text-xs text-[#B93829]">
                  {buildError}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!canBuildPacket || processingPayment || assembling}
                  onClick={handlePayAndAssemble}
                  title={disabledReason ?? "Proceed to UPI payment and build PDF"}
                  className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border px-5 py-3 text-xs font-semibold transition ${
                    canBuildPacket
                      ? "border-[#95D5B2]/45 bg-[#1B4332] text-[#FAF6EE] hover:bg-[#245942] shadow-sm"
                      : "border-white/15 bg-[#2A1D16] text-[#B8A596] cursor-not-allowed"
                  }`}
                >
                  {processingPayment ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#B7DFC7]" />
                      Confirming UPI payment...
                    </>
                  ) : assembling ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#B7DFC7]" />
                      Building PDF packet...
                    </>
                  ) : paidAndGenerated ? (
                    <>
                      <FileText className="h-4 w-4 text-[#B7DFC7]" />
                      Rebuild PDF Packet
                    </>
                  ) : (
                    <>
                      Pay {paymentTier === "packet_699" ? "₹699" : "₹1,999"}{" "}
                      (UPI) &amp; Build Packet
                    </>
                  )}
                </button>

                {disabledReason && (
                  <p className="text-center text-[11px] text-[#E6D6C7]">
                    {disabledReason}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
