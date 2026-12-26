"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  FolderLock,
  ClipboardCheck,
  PackageCheck,
  Plus,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Bell,
  Building2,
  X,
  ChevronDown,
  Lock,
  LogOut,
  Loader2,
  Settings,
  CreditCard,
  FileCheck2,
  UserCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  INITIAL_COMPANY,
  INITIAL_VAULT_DOCS,
  REFERENCE_TODAY,
} from "@/lib/mockData";
import { diffDaysISO, runDeterministicAudit } from "@/lib/rulesEngine";
import {
  buildComplianceNotifications,
  type ComplianceNotification,
} from "@/lib/notifications";
import {
  loadSavedLanguage,
  saveLanguagePreference,
  tr,
} from "@/lib/i18n";
import {
  AuditCheckResult,
  CompanyProfile,
  DocType,
  Language,
  TenderSpec,
  VaultDocument,
} from "@/lib/types";
import {
  getFile,
  loadState,
  putFile,
  saveState,
  type SavedState,
} from "@/lib/storage";
import {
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
import BidResultCard from "@/components/BidResultCard";
import NewAuditView from "@/components/NewAuditView";
import WorkspaceSettingsModal, {
  type SettingsSection,
} from "@/components/WorkspaceSettingsModal";
import { PREVIEW_MODE } from "@/lib/previewMode";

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

  const [catalogTenders] = useState<TenderSpec[]>([]);
  const [selectedTenderId, setSelectedTenderId] = useState<string>("");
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
  const langInitializedRef = useRef(false);

  useEffect(() => {
    const saved = loadSavedLanguage();
    if (saved) setLang(saved);
    langInitializedRef.current = true;
  }, []);

  useEffect(() => {
    if (!langInitializedRef.current) return;
    saveLanguagePreference(lang);
  }, [lang]);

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
    const uploaded = saved.uploadedTenders ?? [];
    setUploadedTenders(uploaded);
    setGeneratedTenderIds(saved.generatedTenderIds ?? {});
    storedOrders.current = saved.orders ?? [];
    if (saved.unlockedTenderIds) setUnlockedTenderIds(saved.unlockedTenderIds);
    if (typeof saved.proUnlocked === "boolean") setProUnlocked(saved.proUnlocked);
    const all = [...sampleList, ...uploaded];
    if (saved.selectedTenderId && all.some((t) => t.id === saved.selectedTenderId)) {
      setSelectedTenderId(saved.selectedTenderId);
    } else if (all.length > 0) {
      setSelectedTenderId(all[0].id);
    } else {
      setActiveTab("intake");
    }
  };

  const skipInitialSaveRef = useRef(false);

  // Verify authenticated Supabase session + active company, then hydrate strictly from database
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      if (PREVIEW_MODE) {
        // Local preview (next dev only): the made-up demo company, saved in this browser only.
        const preview: CompanyMembership = {
          companyId: "preview",
          companyName: INITIAL_COMPANY.legal_name,
          userId: "preview",
          jobTitle: null,
        };
        setAuthUser({ id: "preview", email: "preview@localhost", fullName: "Preview", emailConfirmed: true });
        setMemberships([preview]);
        setActiveMembership(preview);
        const saved = loadState();
        if (saved?.company?.legal_name) {
          applySaved(saved, []);
        } else {
          setActiveTab("intake");
        }
        if (!saved?.vaultDocs?.length) setVaultDocs(INITIAL_VAULT_DOCS);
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

      if (wsRes.mode === "database") {
        if (wsRes.state) {
          applySaved(wsRes.state, []);
        } else {
          if (cat?.initialCompany) setCompany(cat.initialCompany);
          setActiveTab("intake");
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
          applySaved({ ...saved, vaultDocs: [] }, []);
        } else {
          if (cat?.initialCompany) setCompany(cat.initialCompany);
          setActiveTab("intake");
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

  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("company");
  const [dismissedNotifIds, setDismissedNotifIds] = useState<Record<string, boolean>>({});
  const notifRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const mobileClusterRef = useRef<HTMLDivElement | null>(null);
  const mobileNotifSheetRef = useRef<HTMLDivElement | null>(null);
  const mobileAccountSheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notifOpen && !accountOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (mobileClusterRef.current?.contains(target)) return;
      if (
        notifRef.current &&
        !notifRef.current.contains(target) &&
        !mobileNotifSheetRef.current?.contains(target)
      ) {
        setNotifOpen(false);
      }
      if (
        accountRef.current &&
        !accountRef.current.contains(target) &&
        !mobileAccountSheetRef.current?.contains(target)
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

  const allTenders = uploadedTenders;

  const activeTender = useMemo(
    () => allTenders.find((t) => t.id === selectedTenderId) ?? allTenders[0] ?? null,
    [allTenders, selectedTenderId]
  );

  const isActiveBidUnlocked = activeTender
    ? proUnlocked || Boolean(unlockedTenderIds[activeTender.id])
    : false;

  // Uploaded tender PDFs are stored in IndexedDB; load the bytes for the viewer
  useEffect(() => {
    let cancelled = false;
    const id = activeTender?.pdf_file_id;
    if (!activeTender || !id) {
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
  }, [activeTender, activePdf?.tenderId]);

  const customPdfBytes =
    activeTender && activePdf && activePdf.tenderId === activeTender.id
      ? activePdf.bytes
      : null;

  const auditReport = useMemo(
    () =>
      activeTender
        ? runDeterministicAudit(
            company,
            vaultDocs,
            activeTender,
            Boolean(generatedTenderIds[activeTender.id])
          )
        : null,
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
      auditReport
        ? auditReport.checks.find((c) => c.rule_id === activeRuleId) ??
          auditReport.checks.find((c) => c.status === "FAIL_FATAL") ??
          auditReport.checks.find((c) => c.status === "VERIFY") ??
          auditReport.checks[0] ??
          null
        : null,
    [auditReport, activeRuleId]
  );

  // Auto-select the highest-priority Blocker -> Review -> Check on initial load or tender switch,
  // while letting the user collapse all cards cleanly (`activeRuleId === null`).
  useEffect(() => {
    if (!hydrated || vaultLoading) return;
    if (!activeTender || !auditReport) {
      lastAutoTenderIdRef.current = null;
      setActiveRuleId(null);
      setTargetPage(1);
      return;
    }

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
  }, [hydrated, vaultLoading, activeTender, auditReport, activeRuleId]);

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
    } else if (activeTender) {
      setUnlockedTenderIds((prev) => ({
        ...prev,
        [activeTender.id]: true,
      }));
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
    const check = auditReport?.checks.find((c) => c.rule_id === ruleId);
    if (check && activeRuleId !== ruleId) {
      setTargetPage(check.source_page);
    }
  };

  const handleVerifyPage = (check: AuditCheckResult) => {
    setActiveRuleId(check.rule_id);
    setTargetPage(check.source_page);
    openPdfDrawer();
  };

  /** Ticks or unticks buyer clauses the seller has checked they meet; kept with the bid and saved with it. */
  const handleConfirmAtc = (ids: string[], confirmed: boolean) => {
    if (!activeTender) return;
    setUploadedTenders((prev) =>
      prev.map((t) => {
        if (t.id !== activeTender.id) return t;
        const set = new Set(t.atc_confirmed ?? []);
        for (const id of ids) {
          if (confirmed) set.add(id);
          else set.delete(id);
        }
        return { ...t, atc_confirmed: [...set] };
      })
    );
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

  const openSettings = (section: SettingsSection) => {
    setSettingsSection(section);
    setSettingsOpen(true);
    setAccountOpen(false);
    setNotifOpen(false);
    if (section === "billing" && syncMode === "database") {
      fetchAuditRuns().then(setAuditRuns);
    }
  };

  const allNotifications = useMemo(
    () =>
      buildComplianceNotifications({
        company,
        vaultDocs,
        activeTender,
        auditReport,
        packetGenerated: activeTender ? Boolean(generatedTenderIds[activeTender.id]) : false,
        lang,
      }),
    [company, vaultDocs, activeTender, auditReport, generatedTenderIds, lang]
  );

  const notifications = useMemo(
    () => allNotifications.filter((n) => !dismissedNotifIds[n.id]),
    [allNotifications, dismissedNotifIds]
  );

  const urgentNotificationCount = notifications.filter(
    (n) => n.severity === "critical" || n.severity === "warning"
  ).length;

  const handleNotificationClick = (n: ComplianceNotification) => {
    setNotifOpen(false);
    if (n.action.type === "audit_rule") {
      setActiveRuleId(n.action.ruleId);
      if (n.action.page) setTargetPage(n.action.page);
      setActiveTab("audit");
    } else if (n.action.type === "vault_doc") {
      setHighlightedVaultDoc(n.action.docType);
      setActiveTab("vault");
    } else if (n.action.type === "tab") {
      switchTab(n.action.tab);
    } else if (n.action.type === "settings") {
      openSettings(n.action.section);
    }
  };

  const vaultWarningCount = allNotifications.filter(
    (n) => n.category === "vault"
  ).length;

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
      label: tr(lang, "nav_new_bid"),
      tooltip: tr(lang, "nav_tooltip_new_bid"),
      icon: Plus,
    },
    {
      id: "audit",
      label: tr(lang, "nav_audit"),
      tooltip: tr(lang, "nav_tooltip_audit"),
      icon: ClipboardCheck,
    },
    {
      id: "vault",
      label: tr(lang, "nav_vault"),
      tooltip:
        vaultWarningCount > 0
          ? tr(lang, "vault_attention_need", { n: vaultWarningCount })
          : tr(lang, "vault_all_valid"),
      icon: FolderLock,
      badge: vaultWarningCount > 0 ? vaultWarningCount : undefined,
      badgeTooltip: tr(lang, "vault_attention_need", { n: vaultWarningCount }),
    },
    {
      id: "packet",
      label: tr(lang, "nav_packet"),
      tooltip: tr(lang, "nav_tooltip_packet"),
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
        {tr(lang, "loading_workspace")}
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
      </aside>

      {/* Consolidated Global Header: Wordmark + Active Bid Selector | Language + Bell + Account */}
      <header className="relative z-40 border-b border-[#E2DACB] bg-[#FAF7F0] lg:pl-[92px]">
        <div className="mx-auto flex max-w-[1520px] flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-2.5 px-3.5 sm:px-6 py-2 sm:py-2.5">
          {/* Left: Wordmark + Consolidated Bid Selector */}
          <div className="flex items-center justify-between w-full sm:w-auto gap-2 min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg sm:rounded-xl bg-[#1B4332] text-[#FAF7F0] shrink-0 lg:hidden">
                <ShieldCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </div>
              <span className="font-display text-[17px] sm:text-xl font-bold tracking-tight text-[#111312] whitespace-nowrap">
                GeM-Ready
              </span>
              <div className="hidden sm:block min-w-0">
                <BidSelectorPill
                  tender={activeTender}
                  tenderOptions={tenderOptions}
                  onSelectTender={handleSelectTender}
                  onNewBid={() => switchTab("intake")}
                  report={auditReport}
                  lang={lang}
                />
              </div>
            </div>

            {/* Mobile Compact Controls: Single-Chip Language Cycle + Bell + Account */}
            <div ref={mobileClusterRef} className="flex items-center gap-1.5 sm:hidden shrink-0">
              <button
                type="button"
                onClick={() => {
                  const order: Language[] = ["en", "kn", "hi"];
                  const next = order[(order.indexOf(lang) + 1) % order.length];
                  setLang(next);
                }}
                aria-label="Switch language"
                title="Tap to switch language (EN / ಕನ್ನಡ / हिंदी)"
                className="inline-flex h-8 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-2.5 text-[11px] font-semibold text-[#111312] hover:border-[#1B4332]/50 transition"
              >
                {LANG_OPTIONS.find((o) => o.code === lang)?.label ?? "EN"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setAccountOpen(false);
                }}
                aria-expanded={notifOpen}
                aria-label={`Notifications (${notifications.length})`}
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FDFBF7] text-[#2C2E2B]"
              >
                <Bell className="h-3.5 w-3.5" />
                {urgentNotificationCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B93829] px-1 text-[9px] font-bold text-white tabular-nums-ui">
                    {urgentNotificationCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountOpen((o) => !o);
                  setNotifOpen(false);
                }}
                aria-expanded={accountOpen}
                aria-label="Account menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1B4332] text-[10px] font-bold text-[#FAF7F0]"
              >
                {(activeMembership?.companyName ?? company.legal_name)
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase() || "GR"}
              </button>
            </div>
          </div>

          {/* Mobile Bid Selector Row (shown cleanly only on Audit/Packet when a bid is active) */}
          {activeTender && (activeTab === "audit" || activeTab === "packet") && (
            <div className="w-full sm:hidden pt-0.5">
              <BidSelectorPill
                tender={activeTender}
                tenderOptions={tenderOptions}
                onSelectTender={handleSelectTender}
                onNewBid={() => switchTab("intake")}
                report={auditReport}
                lang={lang}
              />
            </div>
          )}

          {/* Right Utilities: Language Switcher + Notifications + Account */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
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
                aria-label={`Notifications (${notifications.length})`}
                title={tr(lang, "compliance_alerts_sub")}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#D7CEBC] bg-[#FDFBF7] text-[#2C2E2B] hover:border-[#1B4332]/50 transition"
              >
                <Bell className="h-4 w-4" />
                {urgentNotificationCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B93829] px-1 text-[9px] font-bold text-white tabular-nums-ui">
                    {urgentNotificationCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 z-50 w-[340px] sm:w-[380px] rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] shadow-xl overflow-hidden">
                  <div className="flex items-start justify-between gap-2 border-b border-[#EFE8DC] px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#111312]">
                        <span>{tr(lang, "notifications")}</span>
                        {notifications.length > 0 && (
                          <span className="rounded-full bg-[#EFE8DC] px-2 py-0.5 text-[10px] font-bold text-[#111312] tabular-nums-ui">
                            {notifications.length}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#5A574F]">
                        {tr(lang, "compliance_alerts_sub")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[#5A574F] hover:text-[#111312] p-0.5"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="max-h-[380px] overflow-y-auto p-2.5 space-y-1.5 custom-scrollbar">
                    {notifications.length === 0 ? (
                      <div className="py-5 px-3 text-center space-y-2">
                        <CheckCircle2 className="h-6 w-6 text-[#1B4332] mx-auto" />
                        <p className="text-xs font-medium text-[#111312]">
                          {tr(lang, "all_vault_valid_msg")}
                        </p>
                        {Object.keys(dismissedNotifIds).length > 0 && (
                          <button
                            type="button"
                            onClick={() => setDismissedNotifIds({})}
                            className="text-[11px] font-semibold text-[#1B4332] hover:underline"
                          >
                            Show dismissed notifications
                          </button>
                        )}
                      </div>
                    ) : (
                      notifications.map((n) => {
                        const dotCls =
                          n.severity === "critical"
                            ? "bg-[#B93829]"
                            : n.severity === "warning"
                            ? "bg-[#D97706]"
                            : "bg-[#1B4332]";
                        const tagCls =
                          n.severity === "critical"
                            ? "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]"
                            : n.severity === "warning"
                            ? "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]"
                            : "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]";

                        return (
                          <div
                            key={n.id}
                            className="group flex items-start gap-2 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-2.5 hover:border-[#1B4332]/50 transition"
                          >
                            <button
                              type="button"
                              onClick={() => handleNotificationClick(n)}
                              className="flex flex-1 items-start gap-2.5 text-left min-w-0"
                            >
                              <span
                                className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${dotCls}`}
                              />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`inline-flex rounded-full border px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wide ${tagCls}`}
                                  >
                                    {n.tag}
                                  </span>
                                  <span className="text-xs font-semibold text-[#111312] leading-snug">
                                    {n.title}
                                  </span>
                                </div>
                                <div className="text-[11px] leading-snug text-[#5A574F]">
                                  {n.detail}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDismissedNotifIds((prev) => ({
                                  ...prev,
                                  [n.id]: true,
                                }))
                              }
                              title="Dismiss alert"
                              aria-label={`Dismiss ${n.title}`}
                              className="opacity-60 hover:opacity-100 text-[#5A574F] hover:text-[#111312] p-0.5 shrink-0"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Account & Workspace Menu (B2B SaaS Pattern) */}
            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((o) => !o);
                  setNotifOpen(false);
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
                <div className="absolute right-0 mt-2 z-50 w-80 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-3.5 shadow-xl space-y-2.5">
                  {/* Group 1: Company Identity, Signatory & Plan Pill */}
                  <div className="flex items-start gap-2.5 pb-1">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#111312] truncate">
                        {company.legal_name}
                      </div>
                      <div className="text-[11px] text-[#5A574F] tabular-nums-ui truncate">
                        {authUser?.email ?? ""}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-[#EBF5EF] px-2 py-0.5 text-[10px] font-semibold text-[#1B4332]">
                          PAN {company.pan}
                        </span>
                        <span className="inline-flex items-center rounded-full border border-[#E2DACB] bg-[#FAF7F0] px-2 py-0.5 text-[10px] font-semibold text-[#5A574F]">
                          {proUnlocked
                            ? "Pro Workspace"
                            : company.seller_type === "manufacturer"
                            ? "OEM · MSE"
                            : "Trader / Reseller"}
                        </span>
                      </div>
                      {company.signatory_name && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[#5A574F] truncate">
                          <UserCheck className="h-3 w-3 text-[#1B4332] shrink-0" />
                          <span className="truncate">
                            {company.signatory_name}
                            {company.signatory_designation
                              ? ` · ${company.signatory_designation}`
                              : ""}
                          </span>
                        </div>
                      )}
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

                  {/* Group 2: Production Workspace Navigation & Settings */}
                  <div className="border-t border-[#EFE8DC] pt-2 flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => openSettings("company")}
                      className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
                    >
                      <Settings className="h-3.5 w-3.5 text-[#5A574F]" />
                      {tr(lang, "company_signatory_settings")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        switchTab("vault");
                        setAccountOpen(false);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
                    >
                      <FolderLock className="h-3.5 w-3.5 text-[#5A574F]" />
                      {tr(lang, "manage_entity_vault")}
                    </button>
                    <button
                      type="button"
                      onClick={() => openSettings("billing")}
                      className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-[#5A574F]" />
                      {tr(lang, "plans_and_history")}
                    </button>
                    <button
                      type="button"
                      onClick={() => openSettings("data")}
                      className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
                    >
                      <FileCheck2 className="h-3.5 w-3.5 text-[#5A574F]" />
                      {tr(lang, "export_gem_guide")}
                    </button>
                  </div>

                  {/* Group 3: Sign Out */}
                  <div className="border-t border-[#EFE8DC] pt-2 flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312] transition"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      {tr(lang, "sign_out")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Notifications & Account Sheets (< sm, outside hidden desktop container) */}
      {(notifOpen || accountOpen) && (
        <div
          className="fixed inset-0 z-40 bg-[#111312]/30 backdrop-blur-[1px] sm:hidden"
          onClick={() => {
            setNotifOpen(false);
            setAccountOpen(false);
          }}
        />
      )}

      {notifOpen && (
        <div
          ref={mobileNotifSheetRef}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Notifications"
          className="sm:hidden fixed inset-x-3 top-[58px] z-50 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] shadow-2xl overflow-hidden"
        >
          <div className="flex items-start justify-between gap-2 border-b border-[#EFE8DC] px-4 py-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111312]">
                <span>{tr(lang, "notifications")}</span>
                {notifications.length > 0 && (
                  <span className="rounded-full bg-[#EFE8DC] px-2 py-0.5 text-[10px] font-bold text-[#111312] tabular-nums-ui">
                    {notifications.length}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-[#5A574F]">
                {tr(lang, "compliance_alerts_sub")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNotifOpen(false)}
              className="text-[#5A574F] hover:text-[#111312] p-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[68vh] overflow-y-auto p-3 space-y-2 custom-scrollbar">
            {notifications.length === 0 ? (
              <div className="py-6 px-3 text-center space-y-2">
                <CheckCircle2 className="h-6 w-6 text-[#1B4332] mx-auto" />
                <p className="text-xs font-medium text-[#111312]">
                  {tr(lang, "all_vault_valid_msg")}
                </p>
                {Object.keys(dismissedNotifIds).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDismissedNotifIds({})}
                    className="text-[11px] font-semibold text-[#1B4332] hover:underline"
                  >
                    Show dismissed notifications
                  </button>
                )}
              </div>
            ) : (
              notifications.map((n) => {
                const dotCls =
                  n.severity === "critical"
                    ? "bg-[#B93829]"
                    : n.severity === "warning"
                    ? "bg-[#D97706]"
                    : "bg-[#1B4332]";
                const tagCls =
                  n.severity === "critical"
                    ? "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]"
                    : n.severity === "warning"
                    ? "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]"
                    : "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]";

                return (
                  <div
                    key={n.id}
                    className="flex items-start gap-2 rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3"
                  >
                    <button
                      type="button"
                      onClick={() => handleNotificationClick(n)}
                      className="flex flex-1 items-start gap-2.5 text-left min-w-0"
                    >
                      <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${dotCls}`} />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex rounded-full border px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wide ${tagCls}`}
                          >
                            {n.tag}
                          </span>
                          <span className="text-xs font-semibold text-[#111312] leading-snug">
                            {n.title}
                          </span>
                        </div>
                        <div className="text-[11px] leading-snug text-[#5A574F]">
                          {n.detail}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedNotifIds((prev) => ({
                          ...prev,
                          [n.id]: true,
                        }))
                      }
                      aria-label={`Dismiss ${n.title}`}
                      className="text-[#5A574F] hover:text-[#111312] p-1 shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {accountOpen && (
        <div
          ref={mobileAccountSheetRef}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Account Menu"
          className="sm:hidden fixed inset-x-3 top-[58px] z-50 rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-4 shadow-2xl max-h-[78vh] overflow-y-auto space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFE8DC] text-[#1B4332] shrink-0">
                <Building2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#111312] truncate">
                  {company.legal_name}
                </div>
                <div className="text-[11px] text-[#5A574F] tabular-nums-ui truncate">
                  {authUser?.email ?? ""}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-full bg-[#EBF5EF] px-2 py-0.5 text-[10px] font-semibold text-[#1B4332]">
                    PAN {company.pan}
                  </span>
                  <span className="inline-flex items-center rounded-full border border-[#E2DACB] bg-[#FAF7F0] px-2 py-0.5 text-[10px] font-semibold text-[#5A574F]">
                    {proUnlocked
                      ? "Pro Workspace"
                      : company.seller_type === "manufacturer"
                      ? "OEM · MSE"
                      : "Trader / Reseller"}
                  </span>
                </div>
                {company.signatory_name && (
                  <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[#5A574F] truncate">
                    <UserCheck className="h-3 w-3 text-[#1B4332] shrink-0" />
                    <span className="truncate">
                      {company.signatory_name}
                      {company.signatory_designation
                        ? ` · ${company.signatory_designation}`
                        : ""}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAccountOpen(false)}
              aria-label="Close account menu"
              className="text-[#5A574F] hover:text-[#111312] p-1 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Full Language Switcher inside Mobile Profile Card */}
          <div className="border-t border-[#EFE8DC] pt-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#5A574F]">Language</span>
            <div className="sand-neo-well inline-flex items-center rounded-full p-0.5">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    lang === opt.code ? "sand-neo-pill-active" : "text-[#5A574F]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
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
                  className={`w-full rounded-xl px-2.5 py-2 text-left text-xs transition flex items-center justify-between ${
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

          <div className="border-t border-[#EFE8DC] pt-2 flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => openSettings("company")}
              className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
            >
              <Settings className="h-3.5 w-3.5 text-[#5A574F]" />
              {tr(lang, "company_signatory_settings")}
            </button>
            <button
              type="button"
              onClick={() => {
                switchTab("vault");
                setAccountOpen(false);
              }}
              className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
            >
              <FolderLock className="h-3.5 w-3.5 text-[#5A574F]" />
              {tr(lang, "manage_entity_vault")}
            </button>
            <button
              type="button"
              onClick={() => openSettings("billing")}
              className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
            >
              <CreditCard className="h-3.5 w-3.5 text-[#5A574F]" />
              {tr(lang, "plans_and_history")}
            </button>
            <button
              type="button"
              onClick={() => openSettings("data")}
              className="inline-flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-xs font-medium text-[#111312] hover:bg-[#EFE8DC] transition"
            >
              <FileCheck2 className="h-3.5 w-3.5 text-[#5A574F]" />
              {tr(lang, "export_gem_guide")}
            </button>
          </div>

          <div className="border-t border-[#EFE8DC] pt-2">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-xs font-semibold text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312] transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              {tr(lang, "sign_out")}
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        className={`mx-auto flex w-full max-w-[1520px] flex-1 flex-col px-3 sm:px-6 pt-3 pb-24 lg:pl-[108px] lg:pt-4 lg:pb-6 ${
          activeTab === "audit" && pdfDrawerOpen ? "lg:min-h-0 lg:overflow-hidden" : ""
        }`}
      >
        {activeTab === "audit" && (
          !activeTender || !auditReport ? (
            <div className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center py-12">
              <div className="editorial-card w-full rounded-3xl p-8 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFE8DC] text-[#1B4332]">
                  <ClipboardCheck className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl font-semibold text-[#111312]">
                    {tr(lang, "empty_audit_title")}
                  </h2>
                  <p className="mx-auto max-w-md text-xs sm:text-sm text-[#5A574F]">
                    {tr(lang, "empty_audit_desc")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchTab("intake")}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1B4332] px-6 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
                >
                  <Plus className="h-4 w-4" />
                  {tr(lang, "upload_bid_btn")}
                </button>
              </div>
            </div>
          ) : (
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
                lang={lang}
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
                    onConfirmAtc={handleConfirmAtc}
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
                      lang={lang}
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
          )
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
              const targetRule = auditReport?.checks.find(
                (c) => c.rule_id === ruleId
              );
              if (targetRule) {
                setActiveRuleId(targetRule.rule_id);
                setTargetPage(targetRule.source_page);
              }
              switchTab("audit");
            }}
            highlightedDocType={highlightedVaultDoc}
            lang={lang}
          />
        )}

        {activeTab === "packet" && (
          !activeTender || !auditReport ? (
            <div className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center py-12">
              <div className="editorial-card w-full rounded-3xl p-8 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFE8DC] text-[#1B4332]">
                  <PackageCheck className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl font-semibold text-[#111312]">
                    {tr(lang, "empty_packet_title")}
                  </h2>
                  <p className="mx-auto max-w-md text-xs sm:text-sm text-[#5A574F]">
                    {tr(lang, "empty_packet_desc")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchTab("intake")}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1B4332] px-6 py-2.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
                >
                  <Plus className="h-4 w-4" />
                  {tr(lang, "upload_bid_btn")}
                </button>
              </div>
            </div>
          ) : (
            <PacketBuilderView
              company={company}
              onUpdateCompany={setCompany}
              vaultDocs={vaultDocs}
              tender={activeTender}
              report={auditReport}
              lang={lang}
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
          )
        )}

        {activeTab === "packet" && activeTender && auditReport && (
          <div className="mx-auto w-full max-w-3xl">
            <BidResultCard tender={activeTender} report={auditReport} company={company} lang={lang} />
          </div>
        )}

        {activeTab === "intake" && (
          <NewAuditView
            company={company}
            vaultDocs={vaultDocs}
            lang={lang}
            onAuditComplete={async ({ tender, pdfBytes }) => {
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
            }}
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
      {pdfDrawerOpen && activeTender && (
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
              lang={lang}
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
      {/* Workspace Settings Modal (Company & Signatory, Plans & Audit History, Export & GeM Guide) */}
      <WorkspaceSettingsModal
        open={settingsOpen}
        initialSection={settingsSection}
        onClose={() => setSettingsOpen(false)}
        company={company}
        onSaveCompany={setCompany}
        userEmail={authUser?.email ?? null}
        vaultDocs={vaultDocs}
        uploadedTenders={uploadedTenders}
        unlockedTenderIds={unlockedTenderIds}
        proUnlocked={proUnlocked}
        auditRuns={auditRuns}
        lang={lang}
      />
    </div>
  );
}
