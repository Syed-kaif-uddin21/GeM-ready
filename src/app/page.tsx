"use client";

import React, { useMemo, useState } from "react";
import {
  ShieldCheck,
  FolderLock,
  ClipboardCheck,
  PackageCheck,
  Plus,
  Layers,
  X,
  FileText,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  INITIAL_COMPANY,
  INITIAL_VAULT_DOCS,
  SAMPLE_TENDERS,
} from "@/lib/mockData";
import { runDeterministicAudit } from "@/lib/rulesEngine";
import {
  AuditCheckResult,
  CompanyProfile,
  Language,
  VaultDocument,
} from "@/lib/types";
import ComplianceMatrix from "@/components/ComplianceMatrix";
import PdfViewerPane from "@/components/PdfViewerPane";
import MasterVaultView from "@/components/MasterVaultView";
import PacketBuilderModal from "@/components/PacketBuilderModal";
import NewAuditModal from "@/components/NewAuditModal";
import ArchitectureModal from "@/components/ArchitectureModal";

type ActiveTab = "audit" | "vault";
type MobileAuditSubTab = "checklist" | "pdf";

export default function GemReadyPrototypePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
  const [mobileSubTab, setMobileSubTab] =
    useState<MobileAuditSubTab>("checklist");
  const [mobilePdfDrawerOpen, setMobilePdfDrawerOpen] = useState(false);

  const [company, setCompany] = useState<CompanyProfile>(INITIAL_COMPANY);
  const [vaultDocs, setVaultDocs] =
    useState<VaultDocument[]>(INITIAL_VAULT_DOCS);
  const [selectedTenderId, setSelectedTenderId] = useState<string>(
    SAMPLE_TENDERS[0].id
  );
  const [customPdfByTender, setCustomPdfByTender] = useState<{
    bytes: Uint8Array;
    fileName: string;
  } | null>(null);

  const [lang, setLang] = useState<Language>("en");
  const [targetPage, setTargetPage] = useState<number>(41);
  const [activeRuleId, setActiveRuleId] = useState<string | null>(
    "RULE_ISO_EXPIRY_WINDOW"
  );

  // Track which tenders have generated declarations via Packet Builder
  const [generatedTenderIds, setGeneratedTenderIds] = useState<
    Record<string, boolean>
  >({});

  // Modals
  const [packetModalOpen, setPacketModalOpen] = useState(false);
  const [newAuditModalOpen, setNewAuditModalOpen] = useState(false);
  const [archModalOpen, setArchModalOpen] = useState(false);

  const activeTender = useMemo(
    () =>
      SAMPLE_TENDERS.find((t) => t.id === selectedTenderId) ??
      SAMPLE_TENDERS[0],
    [selectedTenderId]
  );

  const auditReport = useMemo(
    () =>
      runDeterministicAudit(
        company,
        vaultDocs,
        activeTender,
        Boolean(generatedTenderIds[activeTender.id])
      ),
    [company, vaultDocs, activeTender, generatedTenderIds]
  );

  const activeCheck = useMemo(
    () =>
      auditReport.checks.find((c) => c.rule_id === activeRuleId) ??
      auditReport.checks.find((c) => c.source_page === targetPage) ??
      null,
    [auditReport.checks, activeRuleId, targetPage]
  );

  const quickBookmarks = useMemo(() => {
    if (activeTender.id === "tender-bhel-5489210") {
      return [
        { page: 1, label: "Summary" },
        { page: 7, label: "Turnover" },
        { page: 12, label: "Work Order" },
        { page: 18, label: "PAN/GST/UDIN" },
        { page: 24, label: "ISO" },
        { page: 33, label: "Order" },
        { page: 41, label: "ATC Override", isAtc: true },
      ];
    }
    return [
      { page: 1, label: "Summary" },
      { page: 5, label: "Turnover" },
      { page: 11, label: "Statutory" },
      { page: 18, label: "ATC Sequence", isAtc: true },
    ];
  }, [activeTender.id]);

  const handleSelectTender = (id: string) => {
    setSelectedTenderId(id);
    setCustomPdfByTender(null);
    if (id === "tender-bhel-5489210") {
      setTargetPage(41);
      setActiveRuleId("RULE_ISO_EXPIRY_WINDOW");
    } else {
      setTargetPage(1);
      setActiveRuleId(null);
    }
  };

  const handleJumpToClause = (check: AuditCheckResult) => {
    setActiveRuleId(check.rule_id);
    setTargetPage(check.source_page);
    // On smaller viewports (<1024px), slide over the PDF drawer at that exact page
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobilePdfDrawerOpen(true);
    }
  };

  const handleQuickFix = (
    action: NonNullable<AuditCheckResult["fix_action"]>
  ) => {
    if (action === "open_packet_builder") {
      setPacketModalOpen(true);
      return;
    }
    setActiveTab("vault");
  };

  const handleUpdateVaultDoc = (updated: VaultDocument) => {
    setVaultDocs((prev) =>
      prev.map((d) => (d.id === updated.id ? updated : d))
    );
  };

  const vaultWarningCount = vaultDocs.filter(
    (d) => !d.verified_by_user || (d.doc_type === "iso" && d.expiry_date === "2027-03-20")
  ).length;

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f6f9]">
      {/* Top App Bar */}
      <header className="lg:sticky lg:top-0 z-30 border-b border-slate-800 bg-slate-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-[1600px] flex-wrap lg:flex-nowrap items-center justify-between gap-2 px-3 sm:px-4 py-2">
          {/* Brand + Prototype Badge */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shadow-sm shrink-0">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm sm:text-base font-extrabold tracking-tight whitespace-nowrap">
                  GeM-Ready
                </span>
                <span className="hidden sm:inline-block rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 whitespace-nowrap">
                  Prototype
                </span>
              </div>
              <p className="hidden xl:block text-[11px] text-slate-400 truncate max-w-[260px]">
                {company.legal_name} •{" "}
                <span className="text-slate-300">
                  {company.seller_type === "manufacturer"
                    ? "MSE OEM"
                    : "Reseller"}
                </span>
              </p>
            </div>
          </div>

          {/* Primary Navigation Tabs */}
          <nav className="flex items-center gap-1 rounded-xl bg-slate-900 p-1 border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === "audit"
                  ? "bg-amber-400 text-slate-950 shadow-2xs"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Audit Workspace
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("vault")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === "vault"
                  ? "bg-amber-400 text-slate-950 shadow-2xs"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <FolderLock className="h-3.5 w-3.5" />
              Master Vault
              {vaultWarningCount > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {vaultWarningCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setPacketModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition whitespace-nowrap"
            >
              <PackageCheck className="h-3.5 w-3.5 text-emerald-400" />
              Packet Builder
            </button>
          </nav>

          {/* Right Controls: Tender Switcher + New Audit + Architecture */}
          <div className="flex items-center gap-1.5 shrink-0">
            {activeTab === "audit" && (
              <select
                value={selectedTenderId}
                onChange={(e) => handleSelectTender(e.target.value)}
                aria-label="Select Sample GeM Tender"
                className="hidden md:block max-w-[215px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-200 focus:border-amber-400 focus:outline-none truncate"
              >
                {SAMPLE_TENDERS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.gem_bid_number} — {t.buyer_name.split("(")[0].trim()}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setNewAuditModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 transition shadow-2xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Bid Audit</span>
              <span className="sm:hidden">Audit</span>
            </button>

            <button
              type="button"
              onClick={() => setArchModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition"
              title="Architecture & Stack Blueprint"
            >
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden 2xl:inline">Blueprint</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col px-3 sm:px-4 py-3 sm:py-4">
        {activeTab === "audit" ? (
          <>
            {/* Mobile Sticky Go/No-Go Mini Banner + 2-Tab Switcher (< 1024px) */}
            <div className="sticky top-0 z-20 -mx-3 px-3 py-2 mb-2 bg-[#f4f6f9]/95 backdrop-blur-xs border-b border-slate-200/80 space-y-2 lg:hidden">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
                <div className="flex items-center gap-2 min-w-0">
                  {auditReport.overall_verdict === "GO" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : auditReport.overall_verdict === "NO_GO" ? (
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {auditReport.overall_verdict === "NO_GO"
                      ? `NO-GO (${auditReport.fail_count} Fatal)`
                      : auditReport.overall_verdict === "CONDITIONAL"
                      ? `CONDITIONAL (${auditReport.verify_count} Verify)`
                      : "GO — Ready to Bid"}
                  </span>
                </div>

                <select
                  value={selectedTenderId}
                  onChange={(e) => handleSelectTender(e.target.value)}
                  className="max-w-[175px] rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700"
                >
                  {SAMPLE_TENDERS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.gem_bid_number}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 p-1">
                <button
                  type="button"
                  onClick={() => setMobileSubTab("checklist")}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    mobileSubTab === "checklist"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600"
                  }`}
                >
                  Checklist ({auditReport.checks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMobileSubTab("pdf")}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    mobileSubTab === "pdf"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600"
                  }`}
                >
                  Bid PDF (p.{targetPage})
                </button>
              </div>
            </div>

            {/* Desktop 50/50 Split Screen (`lg:grid-cols-2`) / Mobile Tabbed View */}
            <div className="grid flex-1 grid-cols-1 lg:grid-cols-2 gap-4 lg:h-[calc(100vh-92px)]">
              {/* Left Pane: Interactive Compliance Matrix */}
              <div
                className={`h-full min-h-[540px] lg:min-h-0 ${
                  mobileSubTab === "checklist" ? "block" : "hidden lg:block"
                }`}
              >
                <ComplianceMatrix
                  tender={activeTender}
                  report={auditReport}
                  lang={lang}
                  onLangChange={setLang}
                  activeRuleId={activeRuleId}
                  onJumpToClause={handleJumpToClause}
                  onQuickFix={handleQuickFix}
                  onOpenPacketBuilder={() => setPacketModalOpen(true)}
                />
              </div>

              {/* Right Pane: Embedded PDF.js Viewer */}
              <div
                className={`h-[76vh] lg:h-full ${
                  mobileSubTab === "pdf" ? "block" : "hidden lg:block"
                }`}
              >
                <PdfViewerPane
                  pdfUrl={activeTender.pdf_url}
                  customPdfBytes={customPdfByTender?.bytes ?? null}
                  targetPage={targetPage}
                  onPageChange={setTargetPage}
                  quickBookmarks={quickBookmarks}
                  activeHighlight={
                    activeCheck
                      ? {
                          page: activeCheck.source_page,
                          label: activeCheck.clause_ref,
                          quote: activeCheck.quote,
                          isAtcOverride: activeCheck.is_atc_override,
                        }
                      : null
                  }
                />
              </div>
            </div>
          </>
        ) : (
          <MasterVaultView
            company={company}
            onUpdateCompany={setCompany}
            vaultDocs={vaultDocs}
            onUpdateVaultDoc={handleUpdateVaultDoc}
            onGoToAudit={() => setActiveTab("audit")}
          />
        )}
      </main>

      {/* Mobile Full-Screen Slide-Over PDF Drawer when tapping "Page X" on mobile */}
      {mobilePdfDrawerOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 lg:hidden">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-white">
            <div className="flex items-center gap-2 text-xs font-bold">
              <FileText className="h-4 w-4 text-amber-400" />
              <span>
                {customPdfByTender?.fileName ?? activeTender.gem_bid_number} •
                Page {targetPage}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobilePdfDrawerOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <X className="h-4 w-4" />
              Close
            </button>
          </div>
          <div className="flex-1 overflow-hidden p-2">
            <PdfViewerPane
              pdfUrl={activeTender.pdf_url}
              customPdfBytes={customPdfByTender?.bytes ?? null}
              targetPage={targetPage}
              onPageChange={setTargetPage}
              quickBookmarks={quickBookmarks}
              activeHighlight={
                activeCheck
                  ? {
                      page: activeCheck.source_page,
                      label: activeCheck.clause_ref,
                      quote: activeCheck.quote,
                      isAtcOverride: activeCheck.is_atc_override,
                    }
                  : null
              }
            />
          </div>
        </div>
      )}

      {/* Modals */}
      <PacketBuilderModal
        isOpen={packetModalOpen}
        onClose={() => setPacketModalOpen(false)}
        company={company}
        vaultDocs={vaultDocs}
        tender={activeTender}
        report={auditReport}
        paidAndGenerated={Boolean(generatedTenderIds[activeTender.id])}
        onPacketGenerated={() =>
          setGeneratedTenderIds((prev) => ({
            ...prev,
            [activeTender.id]: true,
          }))
        }
      />

      <NewAuditModal
        isOpen={newAuditModalOpen}
        onClose={() => setNewAuditModalOpen(false)}
        onAuditComplete={({ customPdfBytes, customFileName, presetTenderId }) => {
          setSelectedTenderId(presetTenderId);
          setActiveTab("audit");
          if (customPdfBytes && customFileName) {
            setCustomPdfByTender({
              bytes: customPdfBytes,
              fileName: customFileName,
            });
            setTargetPage(1);
            setActiveRuleId(null);
          } else {
            setCustomPdfByTender(null);
            if (presetTenderId === "tender-bhel-5489210") {
              setTargetPage(41);
              setActiveRuleId("RULE_ISO_EXPIRY_WINDOW");
            } else {
              setTargetPage(1);
              setActiveRuleId(null);
            }
          }
        }}
      />

      <ArchitectureModal
        isOpen={archModalOpen}
        onClose={() => setArchModalOpen(false)}
      />
    </div>
  );
}
