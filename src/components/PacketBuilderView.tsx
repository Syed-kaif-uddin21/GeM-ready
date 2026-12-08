"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  CheckCircle2,
  Download,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  FileCheck2,
  PenLine,
  Lock,
  Unlock,
} from "lucide-react";
import {
  AuditReport,
  CompanyProfile,
  DocType,
  TenderSpec,
  VaultDocument,
} from "@/lib/types";
import {
  buildBidReadyPacketPdf,
  declarationText,
  type PacketBuildResult,
} from "@/lib/packetBuilder";
import { formatDisplayDate } from "@/lib/rulesEngine";
import { evaluateVaultDoc } from "@/lib/vaultStatus";
import { miiClass } from "@/lib/docExtractor";
import { getFile } from "@/lib/storage";

interface PacketBuilderViewProps {
  company: CompanyProfile;
  onUpdateCompany: (c: CompanyProfile) => void;
  vaultDocs: VaultDocument[];
  tender: TenderSpec;
  report: AuditReport;
  isBidUnlocked: boolean;
  paidAndGenerated: boolean;
  onPacketGenerated: () => void;
  onBackToAudit: () => void;
  onGoToUnlockAudit: () => void;
  onGoToVault: () => void;
  onJumpToVaultDoc: (docType: DocType) => void;
  onJumpToAuditRule: (ruleId: string) => void;
}

type DeclKey = "bid_security" | "non_blacklisting" | "mii_declaration";

export default function PacketBuilderView({
  company,
  onUpdateCompany,
  vaultDocs,
  tender,
  report,
  isBidUnlocked,
  paidAndGenerated,
  onPacketGenerated,
  onBackToAudit,
  onGoToUnlockAudit,
  onGoToVault,
  onJumpToVaultDoc,
  onJumpToAuditRule,
}: PacketBuilderViewProps) {
  const [selectedOrder, setSelectedOrder] = useState<number>(8);
  const [reviewedDeclarations, setReviewedDeclarations] = useState(false);
  const [eSignConfirmed, setESignConfirmed] = useState(false);

  const [assembling, setAssembling] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [downloadReady, setDownloadReady] = useState<{
    url: string;
    fileName: string;
    sizeKb: string;
    pageCount: number;
    result: PacketBuildResult;
  } | null>(null);

  const objectUrlRef = useRef<string | null>(null);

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
            status: "pending" as const,
            statusLabel: "Missing",
            warningText: "Not in your Vault yet. Upload it there; until then the packet gets a marked placeholder page.",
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
        if (!vDoc.file_id) {
          return {
            ...item,
            vaultDoc: vDoc,
            status: "pending" as const,
            statusLabel: "No file yet",
            warningText:
              "Demo record without a real file. Upload the document in Vault to merge it; until then the packet gets a marked placeholder page.",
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

      if (item.source_type === "manual") {
        return {
          ...item,
          vaultDoc: null,
          status: "pending" as const,
          statusLabel: "Attach yourself",
          warningText: "This item is specific to the bid. The packet gets a marked placeholder page for it.",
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
  const limitMb = tender.max_packet_mb ?? 10;
  const packetDocTypes = new Set(tender.packet_sequence.map((i) => i.doc_type).filter(Boolean));
  const totalVaultKb = vaultDocs
    .filter((d) => d.file_id && packetDocTypes.has(d.doc_type))
    .reduce((acc, d) => acc + d.file_size_kb, 0);
  const estimatedMb = downloadReady
    ? downloadReady.result.sizeMb
    : (totalVaultKb + 15 * tender.packet_sequence.length) / 1024;
  const sizePct = Math.min(100, (estimatedMb / limitMb) * 100);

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
    isBidUnlocked && !hasBlockers && reviewedDeclarations && eSignConfirmed;

  const generatePacketNow = async () => {
    if (!canBuildPacket) return;
    setAssembling(true);
    setBuildError(null);
    try {
      const result = await buildBidReadyPacketPdf(company, vaultDocs, tender, async (fileRef) => {
        if (fileRef.startsWith("/api/vault/files")) {
          const res = await fetch(fileRef, { cache: "no-store" });
          if (!res.ok) return null;
          const bytes = new Uint8Array(await res.arrayBuffer());
          const mime = res.headers.get("content-type") ?? "application/pdf";
          return { bytes, mime, name: "vault-document.pdf" };
        }
        return getFile(fileRef);
      });
      const { bytes, fileName, pageCount } = result;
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
        result,
      });
      onPacketGenerated();
    } catch (err: any) {
      console.error("Packet build failed:", err);
      setBuildError(err?.message ?? "Failed to assemble PDF packet.");
    } finally {
      setAssembling(false);
    }
  };

  const declarationTexts: Record<DeclKey, string> = {
    bid_security: declarationText("bid_security", company, tender),
    non_blacklisting: declarationText("non_blacklisting", company, tender),
    mii_declaration: declarationText("mii_declaration", company, tender),
  };
  const localContent = company.local_content_pct ?? 0;
  const supplierClass = miiClass(localContent);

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

  const disabledReason = !isBidUnlocked
    ? "Unlock this bid audit first to access free packet assembly."
    : hasBlockers
    ? `Resolve ${blockers.length} audit blocker${blockers.length > 1 ? "s" : ""} before building the packet.`
    : !reviewedDeclarations || !eSignConfirmed
    ? "Tick both boxes above: you reviewed the drafts, and you will sign them yourself."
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
                <ChevronRight className="h-3.5 w-3.5 text-[#8C877C]" />
              )}
              <button
                type="button"
                disabled={!st.onClick}
                onClick={st.onClick}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  st.active
                    ? "bg-[#202422] text-[#FAF7F0]"
                    : st.done
                    ? "bg-[#EBF5EF] text-[#1B4332] border border-[#B7DFC7]"
                    : "bg-[#EFE8DC] text-[#5A574F] hover:text-[#111312]"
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
            <div className="text-xs font-medium text-[#5A574F] tabular-nums-ui">
              {tender.gem_bid_number} · {tender.buyer_name}
            </div>
            <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-[#111312]">
              Ordered Technical Bid Packet
            </h1>
          </div>

          <div className="rounded-full border border-[#E2DACB] bg-[#FAF7F0] px-3.5 py-1.5 text-xs tabular-nums-ui font-semibold text-[#111312]">
            Ready for{" "}
            <span className="text-[#1B4332]">
              {readyItemCount} of {totalItems}
            </span>{" "}
            items
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Linked 10-Item Sequence Checklist */}
        <section className="lg:col-span-5 rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                {tender.packet_order_source === "standard"
                  ? "Standard document order · bid sets none"
                  : tender.packet_order_source === "gem_list"
                  ? `GeM's document list · Page ${tender.clauses.packet_order.source_page}`
                  : `Required Document Order · Page ${tender.clauses.packet_order.source_page}`}
              </h2>
              <span className="text-xs tabular-nums-ui font-semibold text-[#111312]">
                {readyItemCount} of {totalItems} ready
              </span>
            </div>

            {/* Total Size Meter next to File List */}
            <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] tabular-nums-ui">
                <span className="font-medium text-[#5A574F]">
                  {downloadReady ? "Actual packet size" : "Estimated size of real files"} (limit {limitMb} MB)
                </span>
                <span className={`font-semibold ${estimatedMb > limitMb ? "text-[#B93829]" : "text-[#111312]"}`}>
                  {estimatedMb.toFixed(1)} MB of {limitMb} MB
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2DACB]">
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
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:text-[#111312] transition"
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
                  className="inline-flex items-center gap-1 font-medium text-[#5A574F] hover:text-[#111312]"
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
                  ? "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]"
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
                        : "border-[#E2DACB] bg-[#FAF7F0]/75 hover:border-[#5A574F]/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] tabular-nums-ui font-semibold ${
                          isSelected
                            ? "bg-[#1B4332] text-[#FAF7F0]"
                            : "bg-[#202422] text-[#FAF7F0]"
                        }`}
                      >
                        {item.order}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#111312] leading-snug">
                          {item.label}
                        </div>
                        <div className="text-[10px] font-medium text-[#5A574F]">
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
          <div className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                  Item {selectedItem.order} of {totalItems} ·{" "}
                  {selectedItem.source_type === "generated"
                    ? "Draft Preview"
                    : "Vault Attachment"}
                </span>
                <h2 className="font-display text-lg font-semibold text-[#111312]">
                  {selectedItem.label}
                </h2>
              </div>

              {/* Plain-English Declaration Filter Tabs */}
              {/* Only the declarations this bid asks for get a tab */}
              {tender.packet_sequence.some((p) => p.declaration_id && p.declaration_id !== "cover_index") && (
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
                ]
                  .filter((t) => tender.packet_sequence.some((p) => p.declaration_id === t.key))
                  .map((t) => {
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
                          : "text-[#5A574F] hover:text-[#111312]"
                      }`}
                    >
                      <span className="block text-[11px] font-semibold leading-tight">
                        {t.title}
                      </span>
                      {/* Annexure letters belong to the sample bids; a real bid's PDF may not use them */}
                      {tender.source !== "pdf" && (
                        <span className="block text-[9px] font-medium opacity-75">
                          {t.code}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              )}
            </div>

            {/* Dynamic Preview Body: Either Vault Doc Sheet (items 2-7) OR Declaration/Cover Sheet (items 1, 8-10) */}
            {selectedItem.source_type === "vault" && selectedItem.doc_type ? (
              <div className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 space-y-3 text-xs tabular-nums-ui">
                {selectedItem.vaultDoc ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DACB] pb-2.5">
                      <div className="flex items-center gap-2 font-semibold text-[#111312]">
                        <FileCheck2 className="h-4 w-4 text-[#1B4332]" />
                        <span>{selectedItem.vaultDoc.title}</span>
                      </div>
                      <span className="text-[#5A574F]">
                        {selectedItem.vaultDoc.file_name} (
                        {selectedItem.vaultDoc.file_size_kb} KB)
                      </span>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                          Issued
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[#111312] whitespace-nowrap">
                          {formatDisplayDate(selectedItem.vaultDoc.issue_date)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                          Valid Through
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[#111312] whitespace-nowrap">
                          {selectedItem.vaultDoc.expiry_date
                            ? formatDisplayDate(
                                selectedItem.vaultDoc.expiry_date
                              )
                            : "No expiry"}
                        </dd>
                      </div>
                    </dl>

                    <div className="rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 text-[#111312] leading-relaxed">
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
              <div className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 space-y-3 text-xs tabular-nums-ui">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DACB] pb-2">
                  <span className="font-semibold text-[#111312]">
                    {company.legal_name.toUpperCase()}
                  </span>
                  <span className="text-[#5A574F]">
                    Bid {tender.gem_bid_number}
                  </span>
                </div>
                <p className="text-[#111312] leading-relaxed">
                  Generated Page 1 Covering Index listing all {totalItems}{" "}
                  {tender.packet_order_source === "standard" ? "" : "bid-ordered "}sections, entity PAN ({company.pan}), GSTIN (
                  {company.gstin}), and Udyam ({company.udyam_number}) for{" "}
                  {tender.buyer_name}.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DACB] pb-2.5 text-[11px] tabular-nums-ui text-[#5A574F]">
                  <span className="font-semibold text-[#111312]">
                    {company.legal_name.toUpperCase()}
                  </span>
                  <span>
                    PAN {company.pan} · GSTIN {company.gstin}
                  </span>
                </div>

                <p className="text-[13px] leading-relaxed text-[#111312] tabular-nums-ui">
                  {declarationTexts[activeDeclKey]}
                </p>

                {activeDeclKey === "mii_declaration" && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2DACB] bg-[#EFE8DC]/50 px-3 py-2 text-xs">
                    <label htmlFor="local-content" className="font-semibold text-[#111312]">
                      Local content of the goods offered
                    </label>
                    <input
                      id="local-content"
                      type="number"
                      min={0}
                      max={100}
                      value={localContent}
                      onChange={(e) =>
                        onUpdateCompany({
                          ...company,
                          local_content_pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-16 rounded-lg border border-[#D7CEBC] bg-white px-2 py-1 text-right tabular-nums-ui"
                    />
                    <span>%</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        supplierClass === "Non-local"
                          ? "bg-[#FDF2F2] text-[#B93829]"
                          : "bg-[#EBF5EF] text-[#1B4332]"
                      }`}
                    >
                      {supplierClass}
                    </span>
                    <span className="text-[11px] text-[#5A574F]">
                      Class-I at 50% or more, Class-II above 20%, Non-local at 20% or less (Make in India Order 2017, revised 16 Sep 2020).
                    </span>
                  </div>
                )}

                <div className="pt-2.5 border-t border-[#E2DACB] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#111312]">
                      {company.signatory_name}
                    </div>
                    <div className="text-[11px] text-[#5A574F]">
                      {company.signatory_designation} · Authorised Signatory
                    </div>
                  </div>

                  <span className="rounded-full border border-[#E2DACB] bg-[#EAE5DA] px-2.5 py-1 text-[11px] font-medium text-[#4A554E]">
                    Draft from Vault · unsigned
                  </span>
                </div>
              </div>
            )}

            {/* Mandatory Declaration Review & E-Sign Confirmation Step */}
            <div className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0]/70 p-3.5 space-y-2.5 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reviewedDeclarations}
                  onChange={(e) => setReviewedDeclarations(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#5A574F] accent-[#1B4332]"
                />
                <span className="text-[#111312] leading-snug">
                  I have read the declaration drafts and checked that PAN (
                  {company.pan}), GSTIN ({company.gstin}) and Udyam are correct
                  for this bid.
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E2DACB]">
                <div className="flex items-center gap-2 text-[#5A574F]">
                  <PenLine className="h-3.5 w-3.5 text-[#202422]" />
                  <span>
                    {eSignConfirmed
                      ? `${company.signatory_name} will sign before upload`
                      : "GeM-Ready does not sign. The authorised signatory signs (letterhead or DSC) before uploading on GeM."}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setESignConfirmed((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    eSignConfirmed
                      ? "border border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]"
                      : "border border-[#E2DACB] bg-[#FAF7F0] text-[#111312] hover:border-[#1B4332]"
                  }`}
                >
                  {eSignConfirmed ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      I will sign them
                    </>
                  ) : (
                    "I will sign them myself"
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Readiness Summary Bridge (No Empty Dead Zone) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] px-4 py-3 text-xs tabular-nums-ui">
            <div className="flex items-center gap-2 font-semibold text-[#111312]">
              <ShieldCheck
                className={`h-4 w-4 ${
                  hasBlockers ? "text-[#B93829]" : "text-[#1B4332]"
                }`}
              />
              <span>
                Packet ready for {readyItemCount} of {totalItems} items
              </span>
            </div>
            <span className="text-[#5A574F]">
              {hasBlockers
                ? `${blockers.length} blocker must be cleared first`
                : reviewedDeclarations && eSignConfirmed
                ? "Drafts reviewed · you sign before upload"
                : "Review the drafts above"}
            </span>
          </div>

          {/* Included Free Assembly (when unlocked) or Unlock Gate Card */}
          {!isBidUnlocked ? (
            <div className="rounded-2xl bg-[#202422] p-5 text-[#FAF7F0] space-y-4 shadow-md border border-[#2E3330]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-[#FAF7F0]">
                  <Lock className="h-3.5 w-3.5 text-[#D4CBB9]" />
                  Bid Audit Locked
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#EFE8DC]">
                  Unlock Required
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[#D4CBB9]">
                Unlock{" "}
                <strong className="font-semibold text-[#FAF7F0]">
                  {tender.gem_bid_number}
                </strong>{" "}
                once on the Audit screen (₹299) to inspect all compliance
                clauses, resolve blockers, and build this PDF packet for free.
              </p>

              <button
                type="button"
                onClick={onGoToUnlockAudit}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[#95D5B2]/45 bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition shadow-sm"
              >
                <Unlock className="h-3.5 w-3.5" />
                Go to Audit &amp; Unlock · ₹299
              </button>
            </div>
          ) : downloadReady ? (
            <div className="rounded-2xl border border-[#1B4332] bg-[#1B4332] p-5 text-[#FAF7F0] space-y-4 shadow-md">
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

              {downloadReady.result.overLimit && (
                <div className="rounded-xl bg-[#FDF2F2] px-3 py-2 text-xs text-[#B93829]">
                  The packet is {downloadReady.result.sizeMb.toFixed(1)} MB, over the {downloadReady.result.limitMb} MB limit. Compress the largest scans and rebuild.
                </div>
              )}
              {downloadReady.result.missing.length > 0 && (
                <div className="rounded-xl bg-white/10 px-3 py-2 text-xs text-[#FAF7F0]">
                  {downloadReady.result.missing.length} section
                  {downloadReady.result.missing.length > 1 ? "s have" : " has"} a placeholder page instead of a real file:{" "}
                  {downloadReady.result.missing.join(", ")}. Upload them in Vault and rebuild before you submit.
                </div>
              )}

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
                  className="inline-flex min-h-[44px] items-center rounded-full border border-white/30 px-4 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-white/10 transition"
                >
                  Return to Audit
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#202422] p-5 text-[#FAF7F0] space-y-4 shadow-md border border-[#2E3330]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-[#FAF7F0]">
                  <Unlock className="h-3.5 w-3.5 text-[#95D5B2]" />
                  Packet Assembly · Included
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#95D5B2]/35 bg-[#1B4332] px-2.5 py-0.5 text-[11px] font-semibold text-[#FAF7F0]">
                  ₹0 · Free with Bid Unlock
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[#D4CBB9]">
                <strong className="font-semibold text-[#FAF7F0]">
                  {tender.gem_bid_number}
                </strong>{" "}
                is permanently unlocked for your account. Review declarations
                above and build your ordered PDF packet as many times as needed
                at no extra charge.
              </p>

              {buildError && (
                <div className="rounded-xl border border-[#F2CACA] bg-[#FDF2F2] px-3 py-2 text-xs text-[#B93829]">
                  {buildError}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!canBuildPacket || assembling}
                  onClick={generatePacketNow}
                  title={disabledReason ?? "Assemble and download free PDF packet"}
                  className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border px-5 py-3 text-xs font-semibold transition ${
                    canBuildPacket
                      ? "border-[#95D5B2]/45 bg-[#1B4332] text-[#FAF7F0] hover:bg-[#2D6A4F] shadow-sm"
                      : "border-white/15 bg-[#2C302E] text-[#9E9A90] cursor-not-allowed"
                  }`}
                >
                  {assembling ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#B7DFC7]" />
                      Building PDF packet...
                    </>
                  ) : paidAndGenerated ? (
                    <>
                      <FileText className="h-4 w-4 text-[#B7DFC7]" />
                      Rebuild Free PDF Packet
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4 text-[#B7DFC7]" />
                      Build &amp; Download Free Packet
                    </>
                  )}
                </button>

                {disabledReason && (
                  <p className="text-center text-[11px] text-[#D4CBB9]">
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
