"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  FileText,
  Sparkles,
  AlertTriangle,
  Loader2,
  ArrowLeft,
} from "lucide-react";

interface ActiveHighlight {
  page: number;
  label: string;
  quote: string;
  isAtcOverride?: boolean;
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

  // Keyboard navigation: Left/Right arrows for paging, Escape in drawer mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "Escape" && mobileDrawerMode && onCloseDrawer) {
        onCloseDrawer();
        return;
      }
      if (loadingDoc || numPages <= 0) return;
      if (e.key === "ArrowLeft" && targetPage > 1) {
        onPageChange(targetPage - 1);
      } else if (e.key === "ArrowRight" && targetPage < numPages) {
        onPageChange(targetPage + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loadingDoc, numPages, targetPage, onPageChange, mobileDrawerMode, onCloseDrawer]);

  // Load PDF document via pdfjs-dist on client only
  useEffect(() => {
    let cancelled = false;
    async function loadPdf() {
      setLoadingDoc(true);
      setError(null);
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
        const fitScale = Math.min(1.15, availableWidth / baseViewport.width);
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

  return (
    <div
      className={`relative flex h-full flex-col overflow-hidden bg-[#EFE8DC] text-[#111312] ${
        mobileDrawerMode
          ? ""
          : "rounded-2xl border border-[#2A2C2A] shadow-sm"
      }`}
    >
      {/* #111312 Obsidian Bezel Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#2A2C2A] bg-[#111312] px-3 sm:px-4 py-2.5 text-[#FAF7F0]">
        {mobileDrawerMode && onCloseDrawer ? (
          <>
            <button
              type="button"
              onClick={onCloseDrawer}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#FAF7F0] hover:bg-white/20 transition shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Checklist
            </button>
            <div className="min-w-0 text-center">
              <div className="truncate text-[11px] font-medium text-[#D4CBB9]">
                {tenderLabel ?? "Tender Document"}
              </div>
              <div className="text-[11px] font-mono-code font-semibold text-[#95D5B2]">
                Page {targetPage} / {numPages || "--"}
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-[#95D5B2] shrink-0" />
            <span className="text-xs font-semibold tracking-wide text-[#FAF7F0] truncate">
              Tender Document
            </span>
            {numPages > 0 && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-mono-code text-[#D4CBB9]">
                {numPages} pp
              </span>
            )}
          </div>
        )}

        {/* Controls: Zoom + (Desktop Page Input) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!mobileDrawerMode && (
            <>
              <button
                type="button"
                onClick={() => onPageChange(Math.max(1, targetPage - 1))}
                disabled={targetPage <= 1 || loadingDoc}
                className="rounded-lg p-1.5 text-[#D4CBB9] hover:bg-white/10 disabled:opacity-35 transition"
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
                  className="w-10 rounded-lg border border-white/15 bg-white/10 px-1.5 py-0.5 text-center text-xs font-mono-code text-[#FAF7F0]"
                  aria-label="Page number"
                />
                <span className="text-xs text-[#B5AEA0] font-mono-code">
                  / {numPages || "--"}
                </span>
              </form>

              <button
                type="button"
                onClick={() =>
                  onPageChange(Math.min(numPages || 1, targetPage + 1))
                }
                disabled={targetPage >= numPages || loadingDoc}
                className="rounded-lg p-1.5 text-[#D4CBB9] hover:bg-white/10 disabled:opacity-35 transition"
                aria-label="Next page"
                title="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="mx-1 h-4 w-px bg-white/15" />
            </>
          )}

          <div className="flex items-center rounded-full border border-white/15 bg-white/8 px-1 py-0.5">
            <button
              type="button"
              onClick={() =>
                setZoomMultiplier((s) =>
                  Math.max(0.7, Number((s - 0.15).toFixed(2)))
                )
              }
              className="rounded-full p-1 text-[#D4CBB9] hover:bg-white/10 transition"
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[40px] text-center text-[11px] font-mono-code text-[#FAF7F0]">
              {Math.round(zoomMultiplier * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setZoomMultiplier((s) =>
                  Math.min(1.8, Number((s + 0.15).toFixed(2)))
                )
              }
              className="rounded-full p-1 text-[#D4CBB9] hover:bg-white/10 transition"
              aria-label="Zoom in"
              title="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Key Clause Bookmarks (Scrollable on Mobile, Wrapped on Desktop) */}
      {quickBookmarks.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto lg:flex-wrap lg:overflow-visible no-scrollbar border-b border-[#E2DACB] bg-[#FAF7F0] px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] shrink-0 mr-1">
            Clauses:
          </span>
          {quickBookmarks.map((bm) => {
            const active = bm.page === targetPage;
            return (
              <button
                key={bm.page + bm.label}
                type="button"
                onClick={() => onPageChange(bm.page)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  active
                    ? "bg-[#1B4332] text-[#FAF7F0] shadow-xs"
                    : bm.isAtc
                    ? "border border-[#F2CACA] bg-[#FDF2F2] text-[#9B2C2C] hover:bg-[#F9E1E1]"
                    : "border border-[#E2DACB] bg-[#FDFBF7] text-[#2C2E2B] hover:border-[#1B4332]/40"
                }`}
              >
                p.{bm.page} · {bm.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Floating Sand-Glass Clause Spotlight */}
      {highlightMatchesCurrentPage && activeHighlight && (
        <div className="px-3 pt-3">
          <div
            className={`sand-glass rounded-2xl px-3.5 py-2.5 text-xs ${
              activeHighlight.isAtcOverride
                ? "border-[#9B2C2C]/35"
                : "border-[#1B4332]/25"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#111312]">
                {activeHighlight.isAtcOverride ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-[#9B2C2C] shrink-0" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#1B4332] shrink-0" />
                )}
                <span>
                  Clause Reference · Page {activeHighlight.page} (
                  {activeHighlight.label})
                </span>
              </div>
              {activeHighlight.isAtcOverride && (
                <span className="rounded-full bg-[#FDF2F2] border border-[#F2CACA] px-2 py-0.5 text-[10px] font-semibold text-[#9B2C2C]">
                  ATC Override
                </span>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-[#2C2E2B] italic">
              &ldquo;{activeHighlight.quote}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* Canvas Viewport */}
      <div
        ref={viewportBoxRef}
        className={`relative flex-1 overflow-auto bg-[#EFE8DC] p-3 custom-scrollbar ${
          mobileDrawerMode ? "pb-24" : ""
        }`}
      >
        {loadingDoc ? (
          <div className="flex flex-col items-center justify-center py-24 text-[#5A574F] gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-[#1B4332]" />
            <span className="text-xs font-medium">Loading document...</span>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-[#F2CACA] bg-[#FDF2F2] p-4 text-xs text-[#9B2C2C]">
            {error}
          </div>
        ) : (
          <div
            className={`relative mx-auto w-fit rounded-lg shadow-[0_14px_34px_-12px_rgba(17,19,18,0.22)] bg-white transition-all duration-300 ${
              pulseJump
                ? "ring-4 ring-[#1B4332]/75 ring-offset-2 ring-offset-[#EFE8DC]"
                : "ring-1 ring-[#D7CEBC]"
            }`}
          >
            <canvas ref={canvasRef} className="block rounded-lg" />
            {renderingPage && (
              <div className="absolute right-2.5 top-2.5 rounded-full bg-[#111312]/85 px-2.5 py-1 text-[10px] font-medium text-[#FAF7F0]">
                Loading page...
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Floating #111312 Thumb Pager Capsule */}
      {mobileDrawerMode && (
        <div className="pointer-events-none fixed bottom-4 inset-x-0 z-50 flex justify-center px-4">
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-[#111312] px-2.5 py-1.5 text-[#FAF7F0] shadow-2xl border border-white/10">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, targetPage - 1))}
              disabled={targetPage <= 1 || loadingDoc}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 text-xs font-semibold text-[#FAF7F0] hover:bg-white/10 disabled:opacity-35 transition"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <span className="px-2 text-xs font-mono-code font-semibold text-[#95D5B2]">
              {targetPage} / {numPages || "--"}
            </span>
            <button
              type="button"
              onClick={() =>
                onPageChange(Math.min(numPages || 1, targetPage + 1))
              }
              disabled={targetPage >= numPages || loadingDoc}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 text-xs font-semibold text-[#FAF7F0] hover:bg-white/10 disabled:opacity-35 transition"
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
