"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  Bell,
  Building2,
  X,
  ChevronDown,
  Lock,
  RotateCcw,
  Database,
  LogOut,
  Loader2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PREVIEW_MODE } from "@/lib/previewMode";
import { withDemoFiles } from "@/lib/demoFiles";
import {
  INITIAL_COMPANY,
  INITIAL_VAULT_DOCS,
  REFERENCE_TODAY,
  SAMPLE_TENDERS,
} from "@/lib/mockData";
import { diffDaysISO, runDeterministicAudit } from "@/lib/rulesEngine";
import { evaluateVaultDoc } from "@/lib/vaultStatus";
import {
  AuditCheckResult,
  CompanyProfile,
  DocType,
  Language,
  TenderSpec,
  VaultDocument,
} from "@/lib/types";
import {
  clearFiles,
  clearState,
  getFile,
  loadState,
  putFile,
  saveState,
  type SavedState,
} from "@/lib/storage";
import {
  deleteRemoteWorkspace,
  deleteVaultDocInDb,
  fetchAuditRuns,
  fetchCatalog,
  fetchMe,
  fetchVaultFromDb,
  fetchWorkspace,
  postAuditRun,
  pushWorkspace,
  seedVaultInDb,
  setActiveCompanyId,
  workspaceId,
  type CompanyMembership,
  type MePayload,
  type SyncMode,
} from "@/lib/sync";
import type { AuditRun } from "@/lib/server/repo";
import ComplianceMatrix, {
  TenderSummaryOption,
} from "@/components/ComplianceMatrix";
import AuditSummaryBar, { BidSelectorPill } from "@/components/AuditSummaryBar";
import PdfViewerPane from "@/components/PdfViewerPane";
import MasterVaultView from "@/components/MasterVaultView";
import PacketBuilderView from "@/components/PacketBuilderView";
import NewAuditView from "@/components/NewAuditView";
import ArchitectureModal from "@/components/ArchitectureModal";
import { SellerTopBar, StepNav, type StepState } from "@/components/seller/SellerChrome";
import FixView from "@/components/seller/FixView";
import DocumentsView from "@/components/seller/DocumentsView";
import CheckBidView from "@/components/seller/CheckBidView";
import PacketView from "@/components/seller/PacketView";
import { closesIn, shortBuyer, type SellerStep } from "@/components/seller/sellerCopy";

type ActiveTab = "audit" | "vault" | "packet" | "intake";

const LANG_OPTIONS: { code: Language; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "kn", label: "ಕನ್ನಡ" },
  { code: "hi", label: "हिंदी" },
];

export default function GemReadyPage() {
  const router = useRouter();
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<MePayload["user"] | null>(null);
  const [memberships, setMemberships] = useState<CompanyMembership[]>([]);
  const [activeMembership, setActiveMembership] = useState<CompanyMembership | null>(null);

  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
  const [pdfDrawerOpen, setPdfDrawerOpen] = useState(false);
  const lastFocusRef = useRef<HTMLElement | null>(null);

  const [company, setCompany] = useState<CompanyProfile>(INITIAL_COMPANY);
  // Strictly populated from the database (Supabase / SQLite); starts empty until loaded.
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>([]);
  const [vaultLoading, setVaultLoading] = useState<boolean>(true);
  const [highlightedVaultDoc, setHighlightedVaultDoc] =
    useState<DocType | null>(null);

  const [catalogTenders, setCatalogTenders] =
    useState<TenderSpec[]>(SAMPLE_TENDERS);
  const [selectedTenderId, setSelectedTenderId] = useState<string>(
    SAMPLE_TENDERS[0].id
  );
  // Tenders read from PDFs the seller uploaded (New Bid)
  const [uploadedTenders, setUploadedTenders] = useState<TenderSpec[]>([]);
  // Bytes of the active tender's PDF when it is an upload (kept in IndexedDB)
  const [activePdf, setActivePdf] = useState<{
    tenderId: string;
    bytes: Uint8Array;
    fileName: string;
  } | null>(null);

  // Per-bid permanent unlock state (persisted in browser localStorage)
  const [unlockedTenderIds, setUnlockedTenderIds] = useState<
    Record<string, boolean>
  >({});
  const [proUnlocked, setProUnlocked] = useState<boolean>(false);
  const [unlocksLoaded, setUnlocksLoaded] = useState<boolean>(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("gem-ready:unlocks:v1");
      if (raw) {
        const parsed = JSON.parse(raw) as {
          unlockedTenderIds?: Record<string, boolean>;
          proUnlocked?: boolean;
        };
        if (parsed.unlockedTenderIds) {
          setUnlockedTenderIds(parsed.unlockedTenderIds);
        }
        if (typeof parsed.proUnlocked === "boolean") {
          setProUnlocked(parsed.proUnlocked);
        }
      }
    } catch {
      // Ignore storage access errors
    } finally {
      setUnlocksLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!unlocksLoaded) return;
    try {
      window.localStorage.setItem(
        "gem-ready:unlocks:v1",
        JSON.stringify({ unlockedTenderIds, proUnlocked })
      );
    } catch {
      // Ignore storage errors
    }
  }, [unlockedTenderIds, proUnlocked, unlocksLoaded]);

  const [lang, setLang] = useState<Language>("en");
  // The detailed workspace by default; the simple seller view stays one click away.
  const [viewMode, setViewMode] = useState<"simple" | "detailed">("detailed");
  useEffect(() => {
    try {
      if (window.localStorage.getItem("gem-ready:view:v1") === "simple") setViewMode("simple");
    } catch {
      // Ignore storage access errors
    }
  }, []);
  const switchView = (mode: "simple" | "detailed") => {
    setViewMode(mode);
    setPdfDrawerOpen(false);
    try {
      window.localStorage.setItem("gem-ready:view:v1", mode);
    } catch {
      // Ignore storage errors
    }
  };
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [targetPage, setTargetPage] = useState<number>(1);
  const [activeRuleId, setActiveRuleId] = useState<string | null>(null);
  const lastAutoTenderIdRef = useRef<string | null>(null);

  // Track which tenders have generated declarations via Packet Builder
  const [generatedTenderIds, setGeneratedTenderIds] = useState<
    Record<string, boolean>
  >({});

  // Orders saved by the payment screen (removed 8 Dec 2026): not shown, but saved back unchanged so none are lost
  const storedOrders = useRef<NonNullable<SavedState["orders"]>>([]);
  // Where records are saved: the app's database, or this browser only
  const [syncMode, setSyncMode] = useState<SyncMode>("checking");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [auditRuns, setAuditRuns] = useState<AuditRun[]>([]);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applySaved = (saved: Partial<SavedState>, sampleList = catalogTenders) => {
    if (saved.company) setCompany({ ...INITIAL_COMPANY, ...saved.company });
    setVaultDocs(saved.vaultDocs ?? []);
    setUploadedTenders(saved.uploadedTenders ?? []);
    setGeneratedTenderIds(saved.generatedTenderIds ?? {});
    storedOrders.current = saved.orders ?? [];
    if (saved.unlockedTenderIds) setUnlockedTenderIds(saved.unlockedTenderIds);
    if (typeof saved.proUnlocked === "boolean") setProUnlocked(saved.proUnlocked);
    const all = [...sampleList, ...(saved.uploadedTenders ?? [])];
    if (saved.selectedTenderId && all.some((t) => t.id === saved.selectedTenderId)) {
      setSelectedTenderId(saved.selectedTenderId);
    }
  };

  const skipInitialSaveRef = useRef(false);

  // Verify authenticated Supabase session + active company, then hydrate strictly from database
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      if (PREVIEW_MODE) {
        // Local design preview: the made-up demo company, saved in this browser only.
        const preview: CompanyMembership = {
          companyId: "preview",
          companyName: INITIAL_COMPANY.legal_name,
          userId: "preview",
          jobTitle: null,
        };
        setAuthUser({ id: "preview", email: "preview@localhost", fullName: "Preview", emailConfirmed: true });
        setMemberships([preview]);
        setActiveMembership(preview);
        // Give each made-up demo record its made-up sample file, so a packet built here has real pages.
        const attachDemoFiles = (docs: VaultDocument[]) => {
          if (!docs.some((d) => !d.file_id)) return;
          void withDemoFiles(docs).then((withFiles) => {
            if (!cancelled) setVaultDocs(withFiles);
          });
        };
        const saved = loadState();
        if (saved?.company?.legal_name) {
          applySaved(saved, SAMPLE_TENDERS);
          if (!saved.vaultDocs?.length) {
            setVaultDocs(INITIAL_VAULT_DOCS);
            attachDemoFiles(INITIAL_VAULT_DOCS);
          } else {
            attachDemoFiles(saved.vaultDocs);
          }
        } else {
          setCompany(INITIAL_COMPANY);
          setVaultDocs(INITIAL_VAULT_DOCS);
          attachDemoFiles(INITIAL_VAULT_DOCS);
        }
        setSyncMode("browser");
        skipInitialSaveRef.current = true;
        setHydrated(true);
        setVaultLoading(false);
        setAuthChecking(false);
        return;
      }

      const me = await fetchMe();
      if (cancelled) return;

      if (me.status === "unauthenticated") {
        setActiveCompanyId(null);
        router.replace("/login");
        return;
      }

      if (me.status !== "ok") {
        setSyncMode("error");
        setVaultLoading(false);
        setAuthChecking(false);
        return;
      }

      if (!me.data.activeMembership || me.data.memberships.length === 0) {
        setActiveCompanyId(null);
        router.replace("/onboarding");
        return;
      }

      setAuthUser(me.data.user);
      setMemberships(me.data.memberships);
      setActiveMembership(me.data.activeMembership);
      setActiveCompanyId(me.data.activeMembership.companyId);

      const [catRes, wsRes] = await Promise.all([fetchCatalog(), fetchWorkspace()]);
      if (cancelled) return;

      if (wsRes.mode === "unauthorized") {
        setActiveCompanyId(null);
        router.replace("/login");
        return;
      }

      const cat = catRes?.catalog;
      const samples = cat?.sampleTenders?.length ? cat.sampleTenders : SAMPLE_TENDERS;
      if (cat?.sampleTenders?.length) setCatalogTenders(cat.sampleTenders);

      if (wsRes.mode === "database") {
        if (wsRes.state) {
          applySaved(wsRes.state, samples);
        } else if (cat?.initialCompany) {
          setCompany(cat.initialCompany);
        }

        const dbVault = await fetchVaultFromDb();
        if (cancelled) return;
        if (dbVault) {
          setVaultDocs(dbVault.docs);
        }
        setSyncMode("database");
      } else {
        const saved = loadState();
        const localMatchesRemote =
          Boolean(saved?.company?.legal_name) &&
          saved?.company?.legal_name === me.data.activeMembership.companyName;
        if (localMatchesRemote && saved) {
          applySaved({ ...saved, vaultDocs: [] }, samples);
        } else if (cat?.initialCompany) {
          setCompany(cat.initialCompany);
        }
        setSyncMode(wsRes.mode);
      }

      skipInitialSaveRef.current = true;
      setHydrated(true);
      setVaultLoading(false);
      setAuthChecking(false);
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save on every change: to this browser cache and to the company-scoped database
  useEffect(() => {
    if (authChecking || !activeMembership || !hydrated || vaultLoading) return;
    if (skipInitialSaveRef.current) {
      skipInitialSaveRef.current = false;
      return;
    }
    const savedAt = new Date().toISOString();
    const state = {
      company,
      vaultDocs,
      uploadedTenders,
      generatedTenderIds,
      unlockedTenderIds,
      proUnlocked,
      selectedTenderId,
      orders: storedOrders.current,
      savedAt,
    };
    saveState(state);
    if (syncMode !== "database") return;
    if (pushTimer.current) clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(() => {
      pushWorkspace(state).then((res) => {
        if (res.ok) {
          setLastSyncedAt(savedAt);
        } else if (res.status === 401) {
          setActiveCompanyId(null);
          router.replace("/login");
        } else if (res.status !== 403) {
          setSyncMode("error");
        }
      });
    }, 500);
  }, [
    authChecking,
    activeMembership,
    hydrated,
    vaultLoading,
    syncMode,
    company,
    vaultDocs,
    uploadedTenders,
    generatedTenderIds,
    unlockedTenderIds,
    proUnlocked,
    selectedTenderId,
    router,
  ]);

  const [archModalOpen, setArchModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notifOpen && !accountOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (
        accountRef.current &&
        !accountRef.current.contains(e.target as Node)
      ) {
        setAccountOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [notifOpen, accountOpen]);

  const allTenders = useMemo(
    () => [...catalogTenders, ...uploadedTenders],
    [catalogTenders, uploadedTenders]
  );

  const activeTender = useMemo(
    () =>
      allTenders.find((t) => t.id === selectedTenderId) ?? catalogTenders[0] ?? SAMPLE_TENDERS[0],
    [allTenders, selectedTenderId, catalogTenders]
  );

  const isActiveBidUnlocked =
    proUnlocked || Boolean(unlockedTenderIds[activeTender.id]);

  // Uploaded tender PDFs are stored in IndexedDB; load the bytes for the viewer
  useEffect(() => {
    let cancelled = false;
    const id = activeTender.pdf_file_id;
    if (!id) {
      setActivePdf(null);
      return;
    }
    if (activePdf?.tenderId === activeTender.id) return;
    getFile(id).then((f) => {
      if (!cancelled && f) {
        setActivePdf({ tenderId: activeTender.id, bytes: f.bytes, fileName: f.name });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTender.id, activeTender.pdf_file_id, activePdf?.tenderId]);

  const customPdfBytes =
    activePdf && activePdf.tenderId === activeTender.id ? activePdf.bytes : null;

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

  const tenderOptions: TenderSummaryOption[] = useMemo(
    () =>
      allTenders.map((t) => {
        const res = runDeterministicAudit(
          company,
          vaultDocs,
          t,
          Boolean(generatedTenderIds[t.id])
        );
        const orgShort =
          t.buyer_name.match(/\(([A-Za-z.&]{2,8})\)/)?.[1]?.toUpperCase() ??
          t.buyer_name.split("(")[0].trim();
        const city = t.buyer_location.split(",").pop()?.trim() ?? "";
        return {
          id: t.id,
          gem_bid_number: t.gem_bid_number,
          buyer_short: `${orgShort} ${city}`.trim(),
          verdict: res.overall_verdict,
          days_left: diffDaysISO(REFERENCE_TODAY, t.bid_end_date),
          bid_end_date: t.bid_end_date,
          is_unlocked: proUnlocked || Boolean(unlockedTenderIds[t.id]),
          from_pdf: t.source === "pdf",
        };
      }),
    [
      allTenders,
      company,
      vaultDocs,
      generatedTenderIds,
      proUnlocked,
      unlockedTenderIds,
    ]
  );

  const activeCheck = useMemo(
    () =>
      auditReport.checks.find((c) => c.rule_id === activeRuleId) ??
      auditReport.checks.find((c) => c.status === "FAIL_FATAL") ??
      auditReport.checks.find((c) => c.status === "VERIFY") ??
      auditReport.checks[0] ??
      null,
    [auditReport.checks, activeRuleId]
  );

  // Auto-select the highest-priority Blocker -> Review -> Check on initial load or tender switch,
  // while letting the user collapse all cards cleanly (`activeRuleId === null`).
  useEffect(() => {
    if (!hydrated || vaultLoading) return;

    if (lastAutoTenderIdRef.current !== activeTender.id) {
      lastAutoTenderIdRef.current = activeTender.id;
      const priority =
        auditReport.checks.find((c) => c.status === "FAIL_FATAL") ??
        auditReport.checks.find((c) => c.status === "VERIFY") ??
        auditReport.checks[0];
      if (priority) {
        setActiveRuleId(priority.rule_id);
        setTargetPage(priority.source_page);
      } else {
        setActiveRuleId(null);
        setTargetPage(1);
      }
      return;
    }

    if (
      activeRuleId &&
      !auditReport.checks.some((c) => c.rule_id === activeRuleId)
    ) {
      const fallback =
        auditReport.checks.find((c) => c.status === "FAIL_FATAL") ??
        auditReport.checks.find((c) => c.status === "VERIFY") ??
        auditReport.checks[0];
      if (fallback) {
        setActiveRuleId(fallback.rule_id);
        setTargetPage(fallback.source_page);
      }
    }
  }, [hydrated, vaultLoading, activeTender.id, auditReport, activeRuleId]);

  const handleSelectTender = (id: string) => {
    setSelectedTenderId(id);
    setPdfDrawerOpen(false);
    const chosen = allTenders.find((t) => t.id === id);
    if (chosen) {
      const nextReport = runDeterministicAudit(
        company,
        vaultDocs,
        chosen,
        Boolean(generatedTenderIds[chosen.id])
      );
      const priorityCheck =
        nextReport.checks.find((c) => c.status === "FAIL_FATAL") ??
        nextReport.checks.find((c) => c.status === "VERIFY") ??
        nextReport.checks[0];
      if (priorityCheck) {
        setTargetPage(priorityCheck.source_page);
        setActiveRuleId(priorityCheck.rule_id);
        return;
      }
    }
    setTargetPage(1);
    setActiveRuleId(null);
  };

  const handleUnlockBid = (tier: "bid_299" | "pro_1999") => {
    if (tier === "pro_1999") {
      setProUnlocked(true);
    } else {
      setUnlockedTenderIds((prev) => ({
        ...prev,
        [activeTender.id]: true,
      }));
    }
  };

  const handleResetLocks = () => {
    setUnlockedTenderIds({});
    setProUnlocked(false);
    setGeneratedTenderIds({});
    setPdfDrawerOpen(false);
    try {
      window.localStorage.removeItem("gem-ready:unlocks:v1");
    } catch {
      // Ignore storage errors
    }
  };

  const openPdfDrawer = () => {
    if (!pdfDrawerOpen && typeof document !== "undefined") {
      lastFocusRef.current = document.activeElement as HTMLElement | null;
    }
    setPdfDrawerOpen(true);
  };

  const closePdfDrawer = () => {
    setPdfDrawerOpen(false);
    setTimeout(() => {
      lastFocusRef.current?.focus();
    }, 0);
  };

  useEffect(() => {
    if (!pdfDrawerOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePdfDrawer();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [pdfDrawerOpen]);

  const handleToggleExpandRule = (ruleId: string) => {
    setActiveRuleId((prev) => (prev === ruleId ? null : ruleId));
    const check = auditReport.checks.find((c) => c.rule_id === ruleId);
    if (check && activeRuleId !== ruleId) {
      setTargetPage(check.source_page);
    }
  };

  const handleVerifyPage = (check: AuditCheckResult) => {
    setActiveRuleId(check.rule_id);
    setTargetPage(check.source_page);
    openPdfDrawer();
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
    } else if (action === "verify_work_order" || action === "upload_work_order") {
      setHighlightedVaultDoc("work_order");
    } else if (action === "update_udyam") {
      setHighlightedVaultDoc("udyam");
    } else if (action === "update_turnover" || action === "upload_udin") {
      setHighlightedVaultDoc("ca_turnover");
    } else if (action === "update_identity") {
      setHighlightedVaultDoc("gst");
    } else {
      setHighlightedVaultDoc(null);
    }
    setActiveTab("vault");
  };

  const handleUpdateVaultDoc = (updated: VaultDocument) => {
    setVaultDocs((prev) =>
      prev.some((d) => d.id === updated.id)
        ? prev.map((d) => (d.id === updated.id ? updated : d))
        : [...prev, updated]
    );
  };

  const handleSeedSampleVault = async () => {
    const docs = await seedVaultInDb();
    if (docs) {
      setVaultDocs(docs);
      setSyncMode("database");
    }
  };

  const handleDeleteVaultDoc = async (docId: string) => {
    if (syncMode === "database") {
      const docs = await deleteVaultDocInDb(docId);
      if (docs) {
        setVaultDocs(docs);
        return;
      }
    }
    setVaultDocs((prev) => prev.filter((d) => d.id !== docId));
  };

  const handleResetDemo = async () => {
    if (!window.confirm("Remove your uploads and edits from this browser and the app's database?")) return;
    clearState();
    await clearFiles().catch(() => undefined);
    await deleteRemoteWorkspace();
    storedOrders.current = [];
    setAuditRuns([]);
    setCompany(INITIAL_COMPANY);
    setVaultDocs([]);
    setUploadedTenders([]);
    setGeneratedTenderIds({});
    handleResetLocks();
    setActivePdf(null);
    handleSelectTender(SAMPLE_TENDERS[0].id);
    setAccountOpen(false);
    setActiveTab("audit");
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setActiveCompanyId(null);
    router.replace("/login");
    router.refresh();
  };

  const handleSwitchCompany = async (companyId: string) => {
    setActiveCompanyId(companyId);
    setAccountOpen(false);
    window.location.reload();
  };

  const handleBidRead = async ({ tender, pdfBytes }: { tender: TenderSpec; pdfBytes: Uint8Array }) => {
    if (tender.pdf_file_id) {
      await putFile(tender.pdf_file_id, {
        name: tender.file_name ?? "bid.pdf",
        mime: "application/pdf",
        bytes: pdfBytes,
      });
    }
    setUploadedTenders((prev) => [
      ...prev.filter(
        (t) => t.gem_bid_number !== tender.gem_bid_number && t.id !== tender.id
      ),
      tender,
    ]);
    setActivePdf({ tenderId: tender.id, bytes: pdfBytes, fileName: tender.file_name ?? "bid.pdf" });
    setSelectedTenderId(tender.id);
    const report = runDeterministicAudit(company, vaultDocs, tender, false);
    if (syncMode === "database") {
      // Give the workspace save a moment to land first (the run belongs to the workspace)
      setTimeout(() => {
        postAuditRun({
          tenderId: tender.id,
          gemBidNumber: tender.gem_bid_number,
          verdict: report.overall_verdict,
          passCount: report.pass_count,
          failCount: report.fail_count,
          verifyCount: report.verify_count,
          runAt: new Date().toISOString(),
        });
      }, 1200);
    }
    const first = report.checks.find((c) => c.status === "FAIL_FATAL") ??
      report.checks.find((c) => c.status === "VERIFY");
    setTargetPage(first?.source_page ?? 1);
    setActiveRuleId(first?.rule_id ?? null);
    switchTab("audit");
  };

  const vaultAlerts = useMemo(() => {
    const items: {
      id: string;
      docType: DocType;
      title: string;
      detail: string;
      severity: "blocker" | "pending";
    }[] = [];
    for (const doc of vaultDocs) {
      const ev = evaluateVaultDoc(
        doc,
        auditReport.required_cert_valid_until,
        activeTender.gem_bid_number
      );
      if (ev.needsAttention) {
        items.push({
          id: `alert-${doc.id}`,
          docType: doc.doc_type,
          title: `${doc.title} · ${ev.label}`,
          detail: ev.riskMessage ?? "Action required in Master Vault.",
          severity: ev.status === "blocker" ? "blocker" : "pending",
        });
      }
    }
    return items;
  }, [vaultDocs, auditReport.required_cert_valid_until, activeTender.gem_bid_number]);

  const vaultWarningCount = vaultAlerts.length;

  const navItems: {
    id: ActiveTab;
    label: string;
    tooltip: string;
    icon: typeof ClipboardCheck;
    badge?: number;
    badgeTooltip?: string;
  }[] = [
    {
      id: "intake",
      label: "New Bid",
      tooltip: "Start a new tender audit",
      icon: Plus,
    },
    {
      id: "audit",
      label: "Audit",
      tooltip: "Compliance checklist & source document",
      icon: ClipboardCheck,
    },
    {
      id: "vault",
      label: "Vault",
      tooltip:
        vaultWarningCount > 0
          ? `Master Vault · ${vaultWarningCount} need attention`
          : "Master Vault · All documents valid",
      icon: FolderLock,
      badge: vaultWarningCount > 0 ? vaultWarningCount : undefined,
      badgeTooltip: `${vaultWarningCount} need attention`,
    },
    {
      id: "packet",
      label: "Packet",
      tooltip: "Assemble ordered technical bid packet",
      icon: PackageCheck,
    },
  ];

  const switchTab = (tab: ActiveTab) => {
    if (tab !== "vault") {
      setHighlightedVaultDoc(null);
    }
    if (tab !== "audit") {
      setPdfDrawerOpen(false);
    }
    setActiveTab(tab);
  };

  if (!authChecking && !activeMembership) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F0] px-6 text-center">
        <div className="max-w-sm rounded-2xl border border-[#D8D0C0] bg-[#FDFBF7] p-6 shadow-sm">
          <p className="font-serif text-xl text-[#1B4332]">Session check interrupted</p>
          <p className="mt-2 text-xs leading-relaxed text-[#5A574F]">
            We could not verify your company workspace session. Please retry or sign in again.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg border border-[#D8D0C0] bg-white px-3.5 py-2 text-xs font-medium text-[#202422] hover:bg-[#FAF7F0]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => router.replace("/login")}
              className="rounded-lg bg-[#1B4332] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#143326]"
            >
              Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (authChecking || !hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-[#FAF7F0] text-xs text-[#5A574F]">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#1B4332]/25 border-t-[#1B4332]" />
        Verifying session…
      </div>
    );
  }

  if (viewMode === "simple") {
    const stops = auditReport.checks.filter((c) => c.status === "FAIL_FATAL").length;
    const looks = auditReport.checks.filter((c) => c.status === "VERIFY").length;
    const docStops = vaultAlerts.filter((a) => a.severity === "blocker").length;
    const stepStates: Record<SellerStep, StepState> = {
      vault:
        vaultDocs.length === 0
          ? { tone: "none", note: "Add your documents" }
          : vaultAlerts.length === 0
          ? { tone: "go", note: "All fine" }
          : { tone: docStops ? "stop" : "check", note: vaultAlerts.length === 1 ? "1 needs attention" : `${vaultAlerts.length} need attention` },
      intake: { tone: "go", note: shortBuyer(activeTender) },
      audit:
        stops > 0
          ? { tone: "stop", note: stops === 1 ? "1 to fix" : `${stops} to fix` }
          : looks > 0
          ? { tone: "check", note: looks === 1 ? "1 to check" : `${looks} to check` }
          : { tone: "go", note: "Nothing blocks" },
      packet: generatedTenderIds[activeTender.id]
        ? { tone: "go", note: "Made" }
        : { tone: "none", note: stops > 0 ? "After the fixes" : "Not made yet" },
    };
    const bidChoices = allTenders.map((t) => ({
      id: t.id,
      label: `${shortBuyer(t)}, bid ${t.gem_bid_number.split("/").pop()}${t.source === "sample" ? " (demo)" : ""}`,
    }));
    const bidRows = tenderOptions.map((o) => {
      const t = allTenders.find((x) => x.id === o.id)!;
      return {
        id: o.id,
        label: shortBuyer(t),
        bidNumber: t.gem_bid_number,
        verdict: o.verdict,
        daysLeft: o.days_left,
        isSample: t.source === "sample",
      };
    });
    const daysLeft = diffDaysISO(REFERENCE_TODAY, activeTender.bid_end_date);

    return (
      <div className="seller flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <SellerTopBar
          bids={bidChoices}
          activeBidId={activeTender.id}
          onSelectBid={(id) => {
            handleSelectTender(id);
            if (activeTab === "intake") setActiveTab("audit");
          }}
          lang={lang}
          onLang={setLang}
          companyName={company.legal_name}
          email={authUser?.email ?? ""}
          onDetailedView={() => switchView("detailed")}
          onResetDemo={() => void handleResetDemo()}
          onSignOut={PREVIEW_MODE ? undefined : () => void handleSignOut()}
        />
        <StepNav active={activeTab} states={stepStates} onStep={(s) => switchTab(s)} />

        <main id="main" className="mx-auto w-full max-w-[720px] flex-1 px-5 pb-24 pt-10 sm:pt-12">
          {activeTab === "audit" && (
            <FixView
              tender={activeTender}
              report={auditReport}
              lang={lang}
              daysLeft={daysLeft}
              isUnlocked={isActiveBidUnlocked}
              onUnlock={handleUnlockBid}
              onFix={(target) => {
                if (target.to === "packet") {
                  switchTab("packet");
                  return;
                }
                setHighlightedVaultDoc(target.docType ?? null);
                setActiveTab("vault");
              }}
              onShowInBid={(check) => {
                setActiveRuleId(check.rule_id);
                setTargetPage(check.source_page);
                openPdfDrawer();
              }}
              onGoToPacket={() => switchTab("packet")}
              onChangeBid={() => switchTab("intake")}
            />
          )}
          {activeTab === "vault" && (
            <DocumentsView
              company={company}
              onUpdateCompany={setCompany}
              vaultDocs={vaultDocs}
              onUpdateVaultDoc={handleUpdateVaultDoc}
              tender={activeTender}
              report={auditReport}
              syncMode={syncMode}
              highlightedDocType={highlightedVaultDoc}
              onSeeResult={() => switchTab("audit")}
            />
          )}
          {activeTab === "intake" && (
            <CheckBidView
              company={company}
              vaultDocs={vaultDocs}
              bids={bidRows}
              activeBidId={activeTender.id}
              onOpenBid={(id) => {
                handleSelectTender(id);
                switchTab("audit");
              }}
              onBidRead={handleBidRead}
            />
          )}
          {activeTab === "packet" && (
            <PacketView
              company={company}
              onUpdateCompany={setCompany}
              vaultDocs={vaultDocs}
              tender={activeTender}
              report={auditReport}
              isUnlocked={isActiveBidUnlocked}
              onPacketMade={() => setGeneratedTenderIds((prev) => ({ ...prev, [activeTender.id]: true }))}
              onGoToFix={() => switchTab("audit")}
              onGoToDocs={() => switchTab("vault")}
            />
          )}
        </main>

        <footer className="border-t border-[var(--line)] px-5 py-6 text-center text-[13px] text-[var(--muted)]">
          GeM-Ready checks your documents against the bid. The buyer, GeM or a court decides on any dispute. You sign and upload on GeM yourself.
        </footer>

        {pdfDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Bid PDF, page ${targetPage}`}>
            <button type="button" aria-label="Close the bid" onClick={closePdfDrawer} className="absolute inset-0 bg-[#1E2030]/35" />
            <div className="sheet-in relative flex h-full w-full flex-col bg-white shadow-2xl lg:w-[min(820px,60vw)]">
              <PdfViewerPane
                pdfUrl={activeTender.pdf_url}
                customPdfBytes={customPdfBytes}
                targetPage={targetPage}
                onPageChange={setTargetPage}
                mobileDrawerMode
                closeLabel="Back to the result"
                hideInlineBanner={false}
                onCloseDrawer={closePdfDrawer}
                tenderLabel={activeTender.file_name ?? activeTender.gem_bid_number}
                isLocked={!isActiveBidUnlocked}
                onUnlockClick={() => handleUnlockBid("bid_299")}
                activeHighlight={
                  activeCheck
                    ? {
                        page: activeCheck.source_page,
                        label: activeCheck.clause_ref,
                        quote: activeCheck.quote,
                        isAtcOverride: activeCheck.is_atc_override,
                        status: activeCheck.status,
                      }
                    : null
                }
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex min-h-screen flex-col bg-[#FAF7F0] text-[#111312] ${
        activeTab === "audit" && pdfDrawerOpen ? "lg:h-screen lg:overflow-hidden" : ""
      }`}
    >
      {/* Desktop Floating Refined Charcoal-Graphite Left Rail */}
      <aside
        aria-label="Primary Navigation"
        className="hidden lg:flex fixed left-4 top-4 bottom-4 z-50 w-[72px] flex-col items-center justify-between rounded-[26px] bg-[#202422] py-4 text-[#FAF7F0] shadow-[0_14px_32px_-12px_rgba(17,19,18,0.35)] border border-white/10"
      >
        <div className="flex flex-col items-center gap-4 w-full px-2">
          <button
            type="button"
            onClick={() => switchTab("audit")}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1B4332] text-[#FAF7F0] font-display text-sm font-bold tracking-wide ring-1 ring-[#95D5B2]/25 hover:bg-[#2D6A4F] transition"
            title="GeM-Ready Audit Workspace"
          >
            GR
          </button>

          <nav className="flex flex-col items-center gap-2 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const isNewBid = item.id === "intake";
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={item.tooltip}
                  title={item.tooltip}
                  className={`relative flex w-full flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-[10px] font-semibold tracking-wide transition ${
                    isActive
                      ? "bg-[#1B4332] text-[#FAF7F0] shadow-xs"
                      : isNewBid
                      ? "border border-[#95D5B2]/25 bg-white/8 text-[#FAF7F0] hover:bg-[#1B4332]/70"
                      : "text-[#B8B2A6] hover:bg-white/8 hover:text-[#FAF7F0]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      title={item.badgeTooltip}
                      className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B93829] px-1 text-[9px] tabular-nums-ui font-bold text-white"
                    >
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
          title="System Architecture & Info"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-[#B8B2A6] hover:bg-white/10 hover:text-[#FAF7F0] transition"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </aside>

      {/* Consolidated Global Header: Wordmark + Active Bid Selector | Language + Bell + Account */}
      <header className="relative z-40 border-b border-[#E2DACB] bg-[#FAF7F0] lg:pl-[92px]">
        <div className="mx-auto flex max-w-[1520px] flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-4 sm:px-6 py-2.5">
          {/* Left: Wordmark + Consolidated Bid Selector */}
          <div className="flex items-center justify-between w-full sm:w-auto gap-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1B4332] text-[#FAF7F0] shrink-0 lg:hidden">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <span className="font-display text-xl font-bold tracking-tight text-[#111312] whitespace-nowrap">
                GeM-Ready
              </span>
              <div className="hidden sm:block min-w-0">
                <BidSelectorPill
                  tender={activeTender}
                  tenderOptions={tenderOptions}
                  onSelectTender={handleSelectTender}
                  report={auditReport}
                />
              </div>
            </div>

            {/* Mobile Language + Utility Cluster */}
            <div className="flex items-center gap-1.5 sm:hidden">
              <button
                type="button"
                onClick={() => switchView("simple")}
                className="inline-flex h-8 items-center rounded-full border border-[#1B4332]/40 bg-[#FDFBF7] px-2.5 text-xs font-semibold text-[#1B4332] hover:bg-[#EBF5EF] transition"
              >
                Simple view
              </button>
              <div
                className="sand-neo-well inline-flex items-center rounded-full p-0.5"
                role="group"
                aria-label="Language toggle"
              >
                {LANG_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLang(opt.code)}
                    className={`rounded-full px-2 py-1 text-[11px] font-semibold transition ${
                      lang === opt.code
                        ? "sand-neo-pill-active"
                        : "text-[#5A574F]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setArchModalOpen(true)}
                aria-label="System Info"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FDFBF7] text-[#5A574F]"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Mobile Bid Selector Row */}
          <div className="w-full sm:hidden">
            <BidSelectorPill
              tender={activeTender}
              tenderOptions={tenderOptions}
              onSelectTender={handleSelectTender}
              report={auditReport}
            />
          </div>

          {/* Right Utilities: Language Switcher + Notifications + Account */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => switchView("simple")}
              className="inline-flex h-9 items-center rounded-full border border-[#1B4332]/40 bg-[#FDFBF7] px-3 text-xs font-semibold text-[#1B4332] hover:bg-[#EBF5EF] transition"
            >
              Simple view
            </button>
            {/* Uniform Language Toggle */}
            <div
              className="sand-neo-well inline-flex items-center rounded-full p-0.5"
              role="group"
              aria-label="Language toggle"
            >
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold leading-none transition ${
                    lang === opt.code
                      ? "sand-neo-pill-active"
                      : "text-[#5A574F] hover:text-[#111312]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Notifications Menu */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setAccountOpen(false);
                }}
                aria-label={`Notifications (${vaultAlerts.length})`}
                title="Compliance alerts"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FDFBF7] text-[#2C2E2B] hover:border-[#1B4332]/50 transition"
              >
                <Bell className="h-4 w-4" />
                {vaultAlerts.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#B93829]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 z-50 w-80 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-3 shadow-xl space-y-2">
                  <div className="flex items-center justify-between border-b border-[#EFE8DC] pb-2">
                    <span className="text-xs font-semibold text-[#111312]">
                      Compliance Alerts ({vaultAlerts.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[#5A574F] hover:text-[#111312]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {vaultAlerts.length === 0 ? (
                    <p className="py-2 text-xs text-[#5A574F]">
                      All Master Vault documents are verified and current.
                    </p>
                  ) : (
                    vaultAlerts.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setHighlightedVaultDoc(a.docType);
                          setActiveTab("vault");
                          setNotifOpen(false);
                        }}
                        className="flex w-full items-start gap-2.5 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-2.5 text-left hover:border-[#1B4332]/50 transition"
                      >
                        <span
                          className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                            a.severity === "blocker"
                              ? "bg-[#B93829]"
                              : "bg-[#D97706]"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#111312]">
                            {a.title}
                          </div>
                          <div className="text-[11px] text-[#5A574F]">
                            {a.detail}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Account Menu */}
            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((o) => !o);
                  setNotifOpen(false);
                  if (syncMode === "database") fetchAuditRuns().then(setAuditRuns);
                }}
                className="inline-flex items-center gap-2 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] py-1 pl-1.5 pr-3 text-xs font-semibold text-[#111312] hover:border-[#1B4332]/50 transition"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1B4332] text-[10px] font-bold text-[#FAF7F0]">
                  {(activeMembership?.companyName ?? company.legal_name)
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")
                    .toUpperCase() || "GR"}
                </span>
                <span className="hidden md:inline max-w-[140px] truncate">
                  {company.legal_name.split(" ").slice(0, 2).join(" ")}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#5A574F]" />
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 z-50 w-76 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-3.5 shadow-xl space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111312]">
                        {company.legal_name}
                      </div>
                      <div className="text-[11px] text-[#5A574F] tabular-nums-ui">
                        {authUser?.email ?? ""}
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#EBF5EF] px-2 py-0.5 text-[10px] font-semibold text-[#1B4332]">
                        PAN {company.pan}
                      </div>
                    </div>
                  </div>
                  {memberships.length > 1 && (
                    <div className="border-t border-[#EFE8DC] pt-2 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F]">
                        Switch Company
                      </div>
                      {memberships.map((m) => (
                        <button
                          key={m.companyId}
                          type="button"
                          onClick={() => void handleSwitchCompany(m.companyId)}
                          className={`w-full rounded-xl px-2.5 py-1.5 text-left text-xs transition flex items-center justify-between ${
                            m.companyId === activeMembership?.companyId
                              ? "bg-[#EBF5EF] font-semibold text-[#1B4332]"
                              : "hover:bg-[#EFE8DC] text-[#111312]"
                          }`}
                        >
                          <span className="truncate">{m.companyName}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="border-t border-[#EFE8DC] pt-2 space-y-1.5 text-[11px] text-[#5A574F]">
                    <div className="flex items-center gap-1.5 font-semibold text-[#111312]">
                      <Database className="h-3.5 w-3.5 text-[#1B4332]" />
                      {syncMode === "database" ? "Saved to the app's database" : "Saved in this browser only"}
                    </div>
                    <div>
                      Workspace <span className="tabular-nums-ui">{hydrated ? workspaceId().slice(0, 8) : ""}</span> · {uploadedTenders.length} bid{uploadedTenders.length === 1 ? "" : "s"} read
                    </div>
                    {syncMode === "database" && (
                      <div>
                        <div className="font-semibold text-[#111312]">Recent audits</div>
                        {auditRuns.length === 0 ? (
                          <div>None recorded yet. Each bid you read in New Bid is recorded here.</div>
                        ) : (
                          <ul className="mt-0.5 space-y-0.5">
                            {auditRuns.slice(0, 4).map((r) => (
                              <li key={r.runAt + r.tenderId} className="flex justify-between gap-2 tabular-nums-ui">
                                <span className="truncate">{r.gemBidNumber}</span>
                                <span className="shrink-0">
                                  {r.passCount} pass · {r.failCount} block · {r.verifyCount} check
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="border-t border-[#EFE8DC] pt-2 flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        switchTab("vault");
                        setAccountOpen(false);
                      }}
                      className="rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
                    >
                      Manage Entity &amp; Vault
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setArchModalOpen(true);
                        setAccountOpen(false);
                      }}
                      className="rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312] transition"
                    >
                      How it works
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDemo}
                      className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-[#B93829] hover:bg-[#FDF2F2] transition"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset workspace data
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleResetLocks();
                        setAccountOpen(false);
                      }}
                      className="rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-[#B93829] hover:bg-[#FDF2F2] transition"
                    >
                      Reset Demo Locks
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312] transition"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`mx-auto flex w-full max-w-[1520px] flex-1 flex-col px-3 sm:px-6 pt-3 pb-24 lg:pl-[108px] lg:pt-4 lg:pb-6 ${
          activeTab === "audit" && pdfDrawerOpen ? "lg:min-h-0 lg:overflow-hidden" : ""
        }`}
      >
        {activeTab === "audit" && (
          <div
            className={`mx-auto flex w-full flex-1 flex-col transition-all duration-300 ease-out ${
              pdfDrawerOpen
                ? "max-w-[1440px] lg:min-h-0 lg:overflow-hidden"
                : "max-w-3xl py-1 sm:py-3"
            }`}
          >
            {/* Slim Verdict & Neutral Source PDF Toggle Strip */}
            <AuditSummaryBar
              tender={activeTender}
              report={auditReport}
              isUnlocked={isActiveBidUnlocked}
              pdfDrawerOpen={pdfDrawerOpen}
              onTogglePdfDrawer={() => (pdfDrawerOpen ? closePdfDrawer() : openPdfDrawer())}
            />

            {/* Single Centered Column (Default Focus) <-> 50/50 Side-by-Side (PDF Verify Mode) */}
            <div
              className={`flex flex-1 flex-col lg:flex-row gap-5 transition-all duration-300 ease-out ${
                pdfDrawerOpen ? "lg:min-h-0 lg:overflow-hidden" : ""
              }`}
            >
              <div
                className={`w-full transition-all duration-300 ease-out ${
                  pdfDrawerOpen
                    ? "lg:w-1/2 lg:h-full lg:overflow-y-auto custom-scrollbar lg:pr-1"
                    : "w-full"
                }`}
              >
                <ComplianceMatrix
                  tender={activeTender}
                  report={auditReport}
                  lang={lang}
                  expandedRuleId={activeRuleId}
                  onToggleExpandRule={handleToggleExpandRule}
                  onVerifyPage={handleVerifyPage}
                  onQuickFix={handleQuickFix}
                  isUnlocked={isActiveBidUnlocked}
                  onUnlockBid={handleUnlockBid}
                  company={company}
                />
              </div>

              {/* Desktop Full-Height On-Demand Slide-Over PDF Drawer */}
              {pdfDrawerOpen && (
                <aside
                  aria-label="Source Bid PDF Drawer"
                  className="hidden lg:flex lg:w-1/2 lg:h-full lg:min-h-0 flex-col overflow-hidden transition-all duration-300 ease-out"
                >
                  <PdfViewerPane
                    pdfUrl={activeTender.pdf_url}
                    customPdfBytes={customPdfBytes}
                    targetPage={targetPage}
                    onPageChange={setTargetPage}
                    tenderLabel={
                      activeTender.file_name ?? activeTender.gem_bid_number
                    }
                    isLocked={!isActiveBidUnlocked}
                    darkChrome
                    hideInlineBanner={false}
                    onCloseDrawer={closePdfDrawer}
                    onUnlockClick={() => handleUnlockBid("bid_299")}
                    activeHighlight={
                      activeCheck
                        ? {
                            page: activeCheck.source_page,
                            label: activeCheck.clause_ref,
                            quote: activeCheck.quote,
                            isAtcOverride: activeCheck.is_atc_override,
                            status: activeCheck.status,
                          }
                        : null
                    }
                  />
                </aside>
              )}
            </div>
          </div>
        )}

        {activeTab === "vault" && (
          <MasterVaultView
            company={company}
            onUpdateCompany={setCompany}
            vaultDocs={vaultDocs}
            onUpdateVaultDoc={handleUpdateVaultDoc}
            onDeleteVaultDoc={handleDeleteVaultDoc}
            onSeedSampleVault={handleSeedSampleVault}
            vaultLoading={vaultLoading}
            syncMode={syncMode}
            tender={activeTender}
            report={auditReport}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery("")}
            onGoToAudit={() => switchTab("audit")}
            onJumpToAuditRule={(ruleId) => {
              const targetRule = auditReport.checks.find(
                (c) => c.rule_id === ruleId
              );
              if (targetRule) {
                setActiveRuleId(targetRule.rule_id);
                setTargetPage(targetRule.source_page);
              }
              switchTab("audit");
            }}
            highlightedDocType={highlightedVaultDoc}
          />
        )}

        {activeTab === "packet" && (
          <PacketBuilderView
            company={company}
            onUpdateCompany={setCompany}
            vaultDocs={vaultDocs}
            tender={activeTender}
            report={auditReport}
            isBidUnlocked={isActiveBidUnlocked}
            paidAndGenerated={Boolean(generatedTenderIds[activeTender.id])}
            onPacketGenerated={() =>
              setGeneratedTenderIds((prev) => ({
                ...prev,
                [activeTender.id]: true,
              }))
            }
            onBackToAudit={() => switchTab("audit")}
            onGoToUnlockAudit={() => switchTab("audit")}
            onGoToVault={() => switchTab("vault")}
            onJumpToVaultDoc={(docType) => {
              setHighlightedVaultDoc(docType);
              switchTab("vault");
            }}
            onJumpToAuditRule={(ruleId) => {
              const targetRule = auditReport.checks.find(
                (c) => c.rule_id === ruleId
              );
              if (targetRule) {
                setActiveRuleId(targetRule.rule_id);
                setTargetPage(targetRule.source_page);
              }
              switchTab("audit");
            }}
          />
        )}

        {activeTab === "intake" && (
          <NewAuditView
            company={company}
            vaultDocs={vaultDocs}
            onAuditComplete={handleBidRead}
          />
        )}
      </main>

      {/* Mobile Floating Capsule Dock (hidden when PDF drawer is open) */}
      {!pdfDrawerOpen && (
        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-md rounded-full bg-[#202422] px-2 py-1.5 text-[#FAF7F0] shadow-[0_14px_34px_-10px_rgba(17,19,18,0.45)] border border-white/10 lg:hidden"
        >
          <div className="grid grid-cols-4 gap-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] font-semibold transition ${
                    isActive
                      ? "bg-[#1B4332] text-[#FAF7F0]"
                      : "text-[#B8B2A6] hover:text-[#FAF7F0]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      title={item.badgeTooltip}
                      className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-[#B93829]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Mobile Full-Screen Slide-Over Bid PDF Drawer */}
      {pdfDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-[#EFE8DC] lg:hidden overflow-hidden transition-all duration-300 ease-out"
          role="dialog"
          aria-modal="true"
          aria-label="Source Bid PDF Drawer"
        >
          <div className="flex-1 min-h-0">
            <PdfViewerPane
              pdfUrl={activeTender.pdf_url}
              customPdfBytes={customPdfBytes}
              targetPage={targetPage}
              onPageChange={setTargetPage}
              mobileDrawerMode
              hideInlineBanner={false}
              onCloseDrawer={closePdfDrawer}
              tenderLabel={activeTender.file_name ?? activeTender.gem_bid_number}
              isLocked={!isActiveBidUnlocked}
              onUnlockClick={() => handleUnlockBid("bid_299")}
              activeHighlight={
                activeCheck
                  ? {
                      page: activeCheck.source_page,
                      label: activeCheck.clause_ref,
                      quote: activeCheck.quote,
                      isAtcOverride: activeCheck.is_atc_override,
                      status: activeCheck.status,
                    }
                  : null
              }
            />
          </div>
        </div>
      )}

      <ArchitectureModal
        isOpen={archModalOpen}
        onClose={() => setArchModalOpen(false)}
      />
    </div>
  );
}
