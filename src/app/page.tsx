"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ShieldCheck,
  FolderLock,
  ClipboardCheck,
  PackageCheck,
  Plus,
  HelpCircle,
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
  DocType,
  Language,
  VaultDocument,
} from "@/lib/types";
import ComplianceMatrix from "@/components/ComplianceMatrix";
import PdfViewerPane from "@/components/PdfViewerPane";
import MasterVaultView from "@/components/MasterVaultView";
import PacketBuilderView from "@/components/PacketBuilderView";
import NewAuditView from "@/components/NewAuditView";
import ArchitectureModal from "@/components/ArchitectureModal";

type ActiveTab = "audit" | "vault" | "packet" | "intake";

export default function GemReadyPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
  const [mobilePdfDrawerOpen, setMobilePdfDrawerOpen] = useState(false);
  const lastFocusRef = useRef<HTMLElement | null>(null);

  const [company, setCompany] = useState<CompanyProfile>(INITIAL_COMPANY);
  const [vaultDocs, setVaultDocs] =
    useState<VaultDocument[]>(INITIAL_VAULT_DOCS);
  const [highlightedVaultDoc, setHighlightedVaultDoc] =
    useState<DocType | null>(null);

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

  const openMobilePdfDrawer = () => {
    if (typeof document !== "undefined") {
      lastFocusRef.current = document.activeElement as HTMLElement | null;
    }
    setMobilePdfDrawerOpen(true);
  };

  const closeMobilePdfDrawer = () => {
    setMobilePdfDrawerOpen(false);
    setTimeout(() => {
      lastFocusRef.current?.focus();
    }, 0);
  };

  const handleJumpToClause = (check: AuditCheckResult) => {
    setActiveRuleId(check.rule_id);
    setTargetPage(check.source_page);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      openMobilePdfDrawer();
    }
  };

  const handleQuickFix = (
    action: NonNullable<AuditCheckResult["fix_action"]>
  ) => {
    if (action === "open_packet_builder") {
      setActiveTab("packet");
      return;
    }
    if (action === "renew_iso") {
      setHighlightedVaultDoc("iso");
    } else if (action === "verify_work_order") {
      setHighlightedVaultDoc("work_order");
    } else {
      setHighlightedVaultDoc(null);
    }
    setActiveTab("vault");
  };

  const handleUpdateVaultDoc = (updated: VaultDocument) => {
    setVaultDocs((prev) =>
      prev.map((d) => (d.id === updated.id ? updated : d))
    );
  };

  const vaultWarningCount = vaultDocs.filter(
    (d) =>
      !d.verified_by_user ||
      (d.doc_type === "iso" && d.expiry_date === "2027-03-20")
  ).length;

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof ClipboardCheck;
    badge?: number;
  }[] = [
    { id: "audit", label: "Audit", icon: ClipboardCheck },
    {
      id: "vault",
      label: "Vault",
      icon: FolderLock,
      badge: vaultWarningCount > 0 ? vaultWarningCount : undefined,
    },
    { id: "packet", label: "Packet", icon: PackageCheck },
    { id: "intake", label: "New Bid", icon: Plus },
  ];

  const switchTab = (tab: ActiveTab) => {
    if (tab !== "vault") {
      setHighlightedVaultDoc(null);
    }
    setActiveTab(tab);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F0] text-[#111312]">
      {/* Desktop Floating #111312 Vertical Rail */}
      <aside
        aria-label="Primary Navigation"
        className="hidden lg:flex fixed left-4 top-4 bottom-4 z-40 w-[72px] flex-col items-center justify-between rounded-[28px] bg-[#111312] py-4 text-[#FAF7F0] shadow-[0_18px_40px_-14px_rgba(17,19,18,0.45)] border border-white/10"
      >
        <div className="flex flex-col items-center gap-5 w-full px-2">
          <button
            type="button"
            onClick={() => switchTab("audit")}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1B4332] text-[#FAF7F0] font-display text-sm font-bold tracking-wide ring-1 ring-[#95D5B2]/25 hover:bg-[#2D6A4F] transition"
            title="GeM-Ready"
          >
            GR
          </button>

          <nav className="flex flex-col items-center gap-2 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex w-full flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-[10px] font-semibold tracking-wide transition ${
                    isActive
                      ? "bg-[#1B4332] text-[#FAF7F0] shadow-sm"
                      : "text-[#B5AEA0] hover:bg-white/8 hover:text-[#FAF7F0]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="absolute right-2 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#9B2C2C] px-1 text-[9px] font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setArchModalOpen(true)}
          aria-label="System Info"
          title="System Info"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-[#B5AEA0] hover:bg-white/10 hover:text-[#FAF7F0] transition"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </aside>

      {/* Slim Context Header */}
      <header className="border-b border-[#E2DACB] bg-[#FAF7F0]/90 backdrop-blur-xs lg:pl-[92px]">
        <div className="mx-auto flex max-w-[1520px] flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 px-4 sm:px-6 py-2.5 sm:py-3">
          <div className="flex items-center justify-between w-full sm:w-auto gap-3 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1B4332] text-[#FAF7F0] shrink-0 lg:hidden">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-display text-xl font-bold tracking-tight text-[#111312] whitespace-nowrap">
                    GeM-Ready
                  </span>
                  <span className="hidden md:inline text-xs font-medium text-[#5A574F] truncate">
                    {company.legal_name} ·{" "}
                    <span className="text-[#1B4332] font-semibold">
                      {company.seller_type === "manufacturer"
                        ? "MSE OEM"
                        : "Reseller"}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setArchModalOpen(true)}
              aria-label="System Info"
              title="System Info"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D7CEBC] bg-[#FDFBF7] text-[#5A574F] hover:text-[#111312] sm:hidden shrink-0"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>

          <div className="flex w-full sm:w-auto items-center gap-2 shrink-0">
            <select
              value={selectedTenderId}
              onChange={(e) => handleSelectTender(e.target.value)}
              aria-label="Select GeM Tender"
              className="w-full sm:w-auto sm:min-w-[260px] rounded-xl border border-[#D7CEBC] bg-[#FDFBF7] px-3 py-1.5 text-xs font-medium text-[#111312] shadow-2xs transition hover:border-[#1B4332]/50"
            >
              {SAMPLE_TENDERS.map((t) => {
                const orgShort =
                  t.buyer_name.match(/\(([^)]+)\)/)?.[1] ??
                  t.buyer_name.split("(")[0].trim();
                const city = t.buyer_location.split(",").pop()?.trim() ?? "";
                return (
                  <option key={t.id} value={t.id}>
                    {t.gem_bid_number} · {orgShort} {city}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={() => setArchModalOpen(true)}
              aria-label="System Info"
              title="System Info"
              className="hidden sm:inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-xl border border-[#D7CEBC] bg-[#FDFBF7] text-[#5A574F] hover:text-[#111312] shrink-0"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1520px] flex-1 flex-col px-3 sm:px-6 pt-3 pb-24 lg:pl-[108px] lg:pt-4 lg:pb-6">
        {activeTab === "audit" && (
          <>
            {/* Mobile Sticky Compact Verdict Strip + Checklist / Bid PDF Switcher (< 1024px) */}
            <div className="sticky top-0 z-20 -mx-3 px-3 py-2 mb-3 bg-[#FAF7F0]/95 backdrop-blur-xs border-b border-[#E2DACB] space-y-2 lg:hidden">
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#111312] px-3.5 py-2.5 text-[#FAF7F0] shadow-sm">
                <div className="flex items-center gap-2 min-w-0">
                  {auditReport.overall_verdict === "GO" ? (
                    <CheckCircle2 className="h-4 w-4 text-[#95D5B2] shrink-0" />
                  ) : auditReport.overall_verdict === "NO_GO" ? (
                    <AlertTriangle className="h-4 w-4 text-[#F8B4B4] shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-[#FCD34D] shrink-0" />
                  )}
                  <span className="text-xs font-semibold truncate">
                    {auditReport.overall_verdict === "NO_GO"
                      ? `NO-GO · ${auditReport.fail_count} Blocker(s)`
                      : auditReport.overall_verdict === "CONDITIONAL"
                      ? `CONDITIONAL · ${auditReport.verify_count} Pending`
                      : "GO · Eligible"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => switchTab("packet")}
                  className="rounded-lg bg-[#1B4332] px-2.5 py-1 text-[11px] font-semibold text-[#FAF7F0] shrink-0"
                >
                  Packet · ₹699
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-xl sand-neo-well p-1">
                <button
                  type="button"
                  aria-pressed={!mobilePdfDrawerOpen}
                  onClick={() => setMobilePdfDrawerOpen(false)}
                  className="rounded-lg py-2 text-xs font-semibold sand-neo-pill-active transition"
                >
                  Checklist ({auditReport.checks.length})
                </button>
                <button
                  type="button"
                  onClick={openMobilePdfDrawer}
                  className="rounded-lg py-2 text-xs font-semibold text-[#5A574F] hover:text-[#111312] transition"
                >
                  Bid PDF (p.{targetPage})
                </button>
              </div>
            </div>

            {/* Desktop 50/50 Split Screen (`lg:grid-cols-2`) */}
            <div className="grid flex-1 grid-cols-1 lg:grid-cols-2 gap-4 lg:h-[calc(100vh-92px)]">
              <div className="h-full min-h-[540px] lg:min-h-0">
                <ComplianceMatrix
                  tender={activeTender}
                  report={auditReport}
                  lang={lang}
                  onLangChange={setLang}
                  activeRuleId={activeRuleId}
                  onJumpToClause={handleJumpToClause}
                  onQuickFix={handleQuickFix}
                  onOpenPacketBuilder={() => switchTab("packet")}
                />
              </div>

              <div className="hidden lg:block h-full">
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
        )}

        {activeTab === "vault" && (
          <MasterVaultView
            company={company}
            onUpdateCompany={setCompany}
            vaultDocs={vaultDocs}
            onUpdateVaultDoc={handleUpdateVaultDoc}
            onGoToAudit={() => switchTab("audit")}
            highlightedDocType={highlightedVaultDoc}
          />
        )}

        {activeTab === "packet" && (
          <PacketBuilderView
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
            onBackToAudit={() => switchTab("audit")}
            onGoToVault={() => switchTab("vault")}
          />
        )}

        {activeTab === "intake" && (
          <NewAuditView
            onBackToAudit={() => switchTab("audit")}
            onAuditComplete={({
              customPdfBytes,
              customFileName,
              presetTenderId,
            }) => {
              setSelectedTenderId(presetTenderId);
              switchTab("audit");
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
        )}
      </main>

      {/* Mobile Floating #111312 Capsule Dock (hidden when PDF drawer is open) */}
      {!mobilePdfDrawerOpen && (
        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-md rounded-full bg-[#111312] px-2 py-1.5 text-[#FAF7F0] shadow-[0_14px_34px_-10px_rgba(17,19,18,0.55)] border border-white/10 lg:hidden"
        >
          <div className="grid grid-cols-4 gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[11px] font-semibold transition ${
                    isActive
                      ? "bg-[#1B4332] text-[#FAF7F0]"
                      : "text-[#B5AEA0] hover:text-[#FAF7F0]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="absolute right-3 top-1.5 h-2 w-2 rounded-full bg-[#F87171]" />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Mobile Full-Screen PDF Drawer */}
      {mobilePdfDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-[#EFE8DC] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Tender Document Viewer"
        >
          <PdfViewerPane
            pdfUrl={activeTender.pdf_url}
            customPdfBytes={customPdfByTender?.bytes ?? null}
            targetPage={targetPage}
            onPageChange={setTargetPage}
            quickBookmarks={quickBookmarks}
            mobileDrawerMode
            onCloseDrawer={closeMobilePdfDrawer}
            tenderLabel={
              customPdfByTender?.fileName ?? activeTender.gem_bid_number
            }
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
      )}

      <ArchitectureModal
        isOpen={archModalOpen}
        onClose={() => setArchModalOpen(false)}
      />
    </div>
  );
}
