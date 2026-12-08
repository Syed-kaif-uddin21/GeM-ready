"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  FileText,
  AlertTriangle,
  Loader2,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Lock,
} from "lucide-react";
import { RuleStatus } from "@/lib/types";

interface ActiveHighlight {
  page: number;
  label: string;
  quote: string;
  isAtcOverride?: boolean;
  status?: RuleStatus;
}

interface PdfViewerPaneProps {
  pdfUrl: string;
  customPdfBytes?: Uint8Array | null;
  targetPage: number;
  onPageChange: (page: number) => void;
  activeHighlight?: ActiveHighlight | null;
  quickBookmarks?: { page: number; label: string; isAtc?: boolean }[];
  mobileDrawerMode?: boolean;
  onCloseDrawer?: () => void;
  tenderLabel?: string;
  isLocked?: boolean;
  onUnlockClick?: () => void;
  hideInlineBanner?: boolean;
  darkChrome?: boolean;
  compactLockOverlay?: boolean;
}

export default function PdfViewerPane({
  pdfUrl,
  customPdfBytes,
  targetPage,
  onPageChange,
  activeHighlight,
  quickBookmarks = [],
  mobileDrawerMode = false,
  onCloseDrawer,
  tenderLabel,
  isLocked = false,
  onUnlockClick,
  hideInlineBanner = false,
  darkChrome = false,
  compactLockOverlay = false,
}: PdfViewerPaneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportBoxRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<any>(null);
  const renderTaskRef = useRef<any>(null);

  const [numPages, setNumPages] = useState<number>(0);
  const [zoomMultiplier, setZoomMultiplier] = useState<number>(1.0);
  const [containerWidth, setContainerWidth] = useState<number>(600);
  const [loadingDoc, setLoadingDoc] = useState<boolean>(true);
  const [renderingPage, setRenderingPage] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [pageInput, setPageInput] = useState<string>(String(targetPage));
  const [pulseJump, setPulseJump] = useState<boolean>(false);

  // Track viewport container width so PDF fits cleanly on both 390px mobile & desktop split-screen
  useEffect(() => {
    const el = viewportBoxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 100) setContainerWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setPageInput(String(targetPage));
    setPulseJump(true);
    const t = setTimeout(() => setPulseJump(false), 650);
    return () => clearTimeout(t);
  }, [targetPage]);

  // Keyboard Left/Right paging inside the viewer
  useEffect(() => {
    if (!mobileDrawerMode) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && targetPage > 1) {
        onPageChange(targetPage - 1);
      } else if (e.key === "ArrowRight" && numPages > 0 && targetPage < numPages) {
        onPageChange(targetPage + 1);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [mobileDrawerMode, targetPage, numPages, onPageChange]);

  // Load PDF document via pdfjs-dist on client only
  useEffect(() => {
    let cancelled = false;
    async function loadPdf() {
      setLoadingDoc(true);
      setError(null);
      // An uploaded bid's bytes arrive from browser storage a moment later
      if (!customPdfBytes && !pdfUrl) return;
      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const source = customPdfBytes
          ? { data: customPdfBytes.slice() }
          : { url: pdfUrl };
        const loadingTask = pdfjsLib.getDocument(source);
        const doc = await loadingTask.promise;
        if (cancelled) {
          (doc as { destroy?: () => void }).destroy?.();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        if (targetPage > doc.numPages) {
          onPageChange(1);
        }
      } catch (err) {
        if (!cancelled) {
          console.error("PDF load error:", err);
          setError("Unable to load tender PDF.");
        }
      } finally {
        if (!cancelled) setLoadingDoc(false);
      }
    }
    loadPdf();
    return () => {
      cancelled = true;
    };
  }, [pdfUrl, customPdfBytes]);

  // Render active page to canvas
  useEffect(() => {
    let cancelled = false;
    async function renderPage() {
      const doc = pdfDocRef.current;
      const canvas = canvasRef.current;
      if (!doc || !canvas || loadingDoc) return;

      const safePage = Math.max(1, Math.min(targetPage, doc.numPages));
      setRenderingPage(true);

      try {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore cancel errors
          }
        }
        const page = await doc.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(240, containerWidth - 28);
        const fitScale = Math.min(1.12, availableWidth / baseViewport.width);
        const effectiveScale = Number((fitScale * zoomMultiplier).toFixed(3));
        const viewport = page.getViewport({ scale: effectiveScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const context = canvas.getContext("2d");
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        const renderTask = page.render({
          canvasContext: context,
          viewport,
        });
        renderTaskRef.current = renderTask;
        await renderTask.promise;
      } catch (err: any) {
        if (err?.name !== "RenderingCancelledException" && !cancelled) {
          console.error("Page render error:", err);
        }
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    }
    renderPage();
    return () => {
      cancelled = true;
    };
  }, [targetPage, zoomMultiplier, containerWidth, loadingDoc, numPages]);

  const handlePageJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed) && numPages > 0) {
      const clamped = Math.max(1, Math.min(parsed, numPages));
      onPageChange(clamped);
    }
  };

  const highlightMatchesCurrentPage =
    activeHighlight && activeHighlight.page === targetPage;

  const semanticStatus: RuleStatus =
    activeHighlight?.status ??
    (activeHighlight?.isAtcOverride ? "FAIL_FATAL" : "VERIFY");

  const semanticAccent =
    semanticStatus === "FAIL_FATAL"
      ? {
          borderLeft: "border-l-[#B93829]",
          cardBorder: "border-[#F2CACA]",
          bg: "bg-[#FDF2F2]/90",
          labelText: "text-[#B93829]",
          ring: "ring-[#B93829]/45",
          icon: <AlertTriangle className="h-3.5 w-3.5 text-[#B93829] shrink-0" />,
        }
      : semanticStatus === "PASS"
      ? {
          borderLeft: "border-l-[#1B4332]",
          cardBorder: "border-[#B7DFC7]",
          bg: "bg-[#EBF5EF]/90",
          labelText: "text-[#1B4332]",
          ring: "ring-[#1B4332]/40",
          icon: <CheckCircle2 className="h-3.5 w-3.5 text-[#1B4332] shrink-0" />,
        }
      : {
          borderLeft: "border-l-[#D97706]",
          cardBorder: "border-[#F0D19B]",
          bg: "bg-[#FEF6E7]/95",
          labelText: "text-[#B45309]",
          ring: "ring-[#D97706]/50",
          icon: <AlertCircle className="h-3.5 w-3.5 text-[#B45309] shrink-0" />,
        };

  return (
    <div
      className={`relative flex h-full flex-col overflow-hidden bg-[#EFE8DC] text-[#111312] ${
        mobileDrawerMode
          ? ""
          : "rounded-2xl border border-[#D7CEBC] shadow-xs"
      }`}
    >
      {/* Top Chrome Toolbar: Dark Obsidian header (matching desktop Audit) or Light Archival header */}
      <div
        className={`flex items-center justify-between gap-2 px-3 sm:px-4 py-2 shrink-0 ${
          !mobileDrawerMode && darkChrome
            ? "border-b border-white/10 bg-[#202422] text-[#FAF7F0]"
            : "border-b border-[#D7CEBC] bg-[#F2ECE1] text-[#1E2220]"
        }`}
      >
        {mobileDrawerMode && onCloseDrawer ? (
          <>
            <button
              type="button"
              onClick={onCloseDrawer}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3 py-1 text-xs font-semibold text-[#1E2220] hover:border-[#1B4332] transition shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Audit Table
            </button>
            <div className="min-w-0 text-center">
              <div className="truncate text-[11px] font-medium text-[#5A574F]">
                {tenderLabel ?? "Source Document"}
              </div>
              <div className="text-[11px] tabular-nums-ui font-semibold text-[#1B4332]">
                Page {targetPage} / {numPages || "--"}
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <FileText
              className={`h-4 w-4 shrink-0 ${
                darkChrome ? "text-[#95D5B2]" : "text-[#5A574F]"
              }`}
            />
            <span className="text-xs font-semibold tracking-wide truncate">
              {tenderLabel ? `Source Bid PDF · ${tenderLabel}` : "Source Bid PDF"}
            </span>
            {numPages > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums-ui font-medium ${
                  darkChrome
                    ? "bg-white/10 text-[#D4CBB9]"
                    : "border border-[#D7CEBC] bg-[#FDFBF7] text-[#5A574F]"
                }`}
              >
                {numPages} pp
              </span>
            )}
          </div>
        )}

        {/* Controls: Pager + Zoom */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!mobileDrawerMode && (
            <>
              <button
                type="button"
                onClick={() => onPageChange(Math.max(1, targetPage - 1))}
                disabled={targetPage <= 1 || loadingDoc}
                className={`rounded-lg p-1.5 disabled:opacity-35 transition ${
                  darkChrome
                    ? "text-[#D4CBB9] hover:bg-white/10 hover:text-white"
                    : "text-[#5A574F] hover:bg-[#E4DCCD] hover:text-[#111312]"
                }`}
                aria-label="Previous page"
                title="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <form
                onSubmit={handlePageJumpSubmit}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  className={`w-10 rounded-lg border px-1.5 py-0.5 text-center text-xs tabular-nums-ui font-semibold ${
                    darkChrome
                      ? "border-white/15 bg-white/10 text-[#FAF7F0] focus:border-[#95D5B2]"
                      : "border-[#D7CEBC] bg-[#FDFBF7] text-[#111312] focus:border-[#1B4332]"
                  }`}
                  aria-label="Page number"
                />
                <span
                  className={`text-xs tabular-nums-ui ${
                    darkChrome ? "text-[#B8B2A6]" : "text-[#5A574F]"
                  }`}
                >
                  / {numPages || "--"}
                </span>
              </form>

              <button
                type="button"
                onClick={() =>
                  onPageChange(Math.min(numPages || 1, targetPage + 1))
                }
                disabled={targetPage >= numPages || loadingDoc}
                className={`rounded-lg p-1.5 disabled:opacity-35 transition ${
                  darkChrome
                    ? "text-[#D4CBB9] hover:bg-white/10 hover:text-white"
                    : "text-[#5A574F] hover:bg-[#E4DCCD] hover:text-[#111312]"
                }`}
                aria-label="Next page"
                title="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div
                className={`mx-1 h-4 w-px ${
                  darkChrome ? "bg-white/15" : "bg-[#D7CEBC]"
                }`}
              />
            </>
          )}

          <div
            className={`flex items-center rounded-full border px-1 py-0.5 ${
              !mobileDrawerMode && darkChrome
                ? "border-white/15 bg-white/8"
                : "border-[#D7CEBC] bg-[#FDFBF7]"
            }`}
          >
            <button
              type="button"
              onClick={() =>
                setZoomMultiplier((s) =>
                  Math.max(0.7, Number((s - 0.15).toFixed(2)))
                )
              }
              className={`rounded-full p-1 transition ${
                !mobileDrawerMode && darkChrome
                  ? "text-[#D4CBB9] hover:bg-white/10 hover:text-white"
                  : "text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312]"
              }`}
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span
              className={`min-w-[40px] text-center text-[11px] tabular-nums-ui font-medium ${
                !mobileDrawerMode && darkChrome ? "text-[#FAF7F0]" : "text-[#1E2220]"
              }`}
            >
              {Math.round(zoomMultiplier * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setZoomMultiplier((s) =>
                  Math.min(1.8, Number((s + 0.15).toFixed(2)))
                )
              }
              className={`rounded-full p-1 transition ${
                !mobileDrawerMode && darkChrome
                  ? "text-[#D4CBB9] hover:bg-white/10 hover:text-white"
                  : "text-[#5A574F] hover:bg-[#EFE8DC] hover:text-[#111312]"
              }`}
              aria-label="Zoom in"
              title="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Key Clause Bookmarks */}
      {quickBookmarks.length > 0 && (
        <div
          className={`flex items-center gap-1.5 overflow-x-auto lg:flex-wrap lg:overflow-visible no-scrollbar border-b border-[#E2DACB] bg-[#FAF7F0] px-3 py-2 ${
            isLocked ? "opacity-50 pointer-events-none select-none" : ""
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] shrink-0 mr-1">
            Clauses:
          </span>
          {quickBookmarks.map((bm) => {
            const active = bm.page === targetPage;
            return (
              <button
                key={bm.page + bm.label}
                type="button"
                disabled={isLocked}
                onClick={() => onPageChange(bm.page)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] tabular-nums-ui font-semibold transition ${
                  active
                    ? bm.isAtc
                      ? "bg-[#B93829] text-white"
                      : "bg-[#1B4332] text-[#FAF7F0]"
                    : bm.isAtc
                    ? "border border-[#F0D19B] bg-[#FEF6E7] text-[#B45309] hover:bg-[#FDEBC8]"
                    : "border border-[#E2DACB] bg-[#FDFBF7] text-[#2C2E2B] hover:border-[#1B4332]/40"
                }`}
              >
                p.{bm.page} · {bm.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Semantic Linked Clause Highlight Banner (hidden when compact desktop inspector displays it above) */}
      {!isLocked && !hideInlineBanner && highlightMatchesCurrentPage && activeHighlight && (
        <div className="px-3 pt-3">
          <div
            className={`rounded-xl border border-l-[3px] ${semanticAccent.cardBorder} ${semanticAccent.borderLeft} ${semanticAccent.bg} px-3.5 py-2.5 text-xs shadow-2xs`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#111312]">
                {semanticAccent.icon}
                <span className={`tabular-nums-ui ${semanticAccent.labelText}`}>
                  Source · p.{activeHighlight.page} ({activeHighlight.label})
                </span>
              </div>
              {activeHighlight.isAtcOverride && (
                <span className="rounded-full bg-[#FDF2F2] border border-[#F2CACA] px-2 py-0.5 text-[10px] font-semibold text-[#B93829]">
                  ATC Override
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-[#1F2421]">
              &ldquo;{activeHighlight.quote}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* Canvas Viewport */}
      <div
        ref={viewportBoxRef}
        className={`relative flex-1 min-h-0 overflow-auto bg-[#E8E0D2] p-3 custom-scrollbar ${
          mobileDrawerMode ? "pb-24" : ""
        }`}
      >
        {loadingDoc ? (
          <div className="flex flex-col items-center justify-center py-24 text-[#5A574F] gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4332]" />
            <span className="text-xs font-medium">Loading document...</span>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-[#F2CACA] bg-[#FDF2F2] p-4 text-xs text-[#B93829]">
            {error}
          </div>
        ) : (
          <div
            className={`relative mx-auto w-fit rounded-lg shadow-[0_10px_28px_-10px_rgba(17,19,18,0.18)] bg-white transition-all duration-300 ${
              !isLocked && highlightMatchesCurrentPage
                ? `ring-3 ${semanticAccent.ring} ring-offset-2 ring-offset-[#E8E0D2]`
                : !isLocked && pulseJump
                ? "ring-3 ring-[#D97706]/55 ring-offset-2 ring-offset-[#E8E0D2]"
                : "ring-1 ring-[#D7CEBC]"
            }`}
          >
            <canvas
              ref={canvasRef}
              className={`block rounded-lg transition ${
                isLocked ? "blur-[7px] select-none pointer-events-none opacity-75" : ""
              }`}
            />
            {renderingPage && !isLocked && (
              <div className="absolute right-2.5 top-2.5 rounded-full border border-[#D7CEBC] bg-[#FDFBF7]/95 px-2.5 py-1 text-[10px] font-medium text-[#1E2220] shadow-xs">
                Loading page...
              </div>
            )}
          </div>
        )}

        {isLocked && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#EFE8DC]/45 backdrop-blur-[2px] p-4">
            {compactLockOverlay ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-4 py-2 text-xs font-semibold text-[#111312] shadow-lg">
                <Lock className="h-3.5 w-3.5 text-[#1B4332]" />
                Source pages unlocked upon audit payment
              </div>
            ) : (
              <div className="max-w-xs rounded-2xl border border-[#D7CEBC] bg-[#FDFBF7] p-5 text-center shadow-xl space-y-2.5">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#EFE8DC] text-[#1B4332]">
                  <Lock className="h-4 w-4" />
                </div>
                <div className="font-display text-base font-semibold text-[#111312]">
                  Source Pages Locked
                </div>
                <p className="text-xs leading-relaxed text-[#5A574F]">
                  Unlock this bid audit to inspect extracted clause pages and
                  linked ATC highlights.
                </p>
                {onUnlockClick && (
                  <button
                    type="button"
                    onClick={onUnlockClick}
                    className="inline-flex min-h-[38px] items-center justify-center rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#2D6A4F] transition"
                  >
                    Unlock Bid Audit · ₹299
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Floating Thumb Pager Capsule */}
      {mobileDrawerMode && (
        <div className="pointer-events-none fixed bottom-4 inset-x-0 z-50 flex justify-center px-4">
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-[#D7CEBC] bg-[#FDFBF7]/95 px-2.5 py-1.5 text-[#111312] shadow-xl backdrop-blur-xs">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, targetPage - 1))}
              disabled={targetPage <= 1 || loadingDoc}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 text-xs font-semibold text-[#111312] hover:bg-[#EFE8DC] disabled:opacity-35 transition"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <span className="px-2 text-xs tabular-nums-ui font-semibold text-[#1B4332]">
              {targetPage} / {numPages || "--"}
            </span>
            <button
              type="button"
              onClick={() =>
                onPageChange(Math.min(numPages || 1, targetPage + 1))
              }
              disabled={targetPage >= numPages || loadingDoc}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 text-xs font-semibold text-[#111312] hover:bg-[#EFE8DC] disabled:opacity-35 transition"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
