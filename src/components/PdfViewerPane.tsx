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
}

export default function PdfViewerPane({
  pdfUrl,
  customPdfBytes,
  targetPage,
  onPageChange,
  activeHighlight,
  quickBookmarks = [],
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
          setError("Unable to load PDF preview.");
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
    <div className="flex h-full flex-col bg-slate-900 text-slate-100 rounded-xl overflow-hidden border border-slate-800 shadow-sm">
      {/* Viewer Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/80 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-amber-400 shrink-0" />
          <span className="text-xs font-semibold tracking-wide text-slate-200">
            GeM Bid &amp; ATC Viewer
          </span>
          {numPages > 0 && (
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-mono-code text-slate-300">
              {numPages} pp
            </span>
          )}
        </div>

        {/* Page Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, targetPage - 1))}
            disabled={targetPage <= 1 || loadingDoc}
            className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35 transition"
            title="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <form onSubmit={handlePageJumpSubmit} className="flex items-center gap-1">
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              className="w-10 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center text-xs font-mono-code text-white focus:border-amber-400 focus:outline-none"
              aria-label="Page number"
            />
            <span className="text-xs text-slate-400 font-mono-code">
              / {numPages || "--"}
            </span>
          </form>

          <button
            type="button"
            onClick={() => onPageChange(Math.min(numPages || 1, targetPage + 1))}
            disabled={targetPage >= numPages || loadingDoc}
            className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35 transition"
            title="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-800" />

          <button
            type="button"
            onClick={() =>
              setZoomMultiplier((s) => Math.max(0.7, Number((s - 0.15).toFixed(2))))
            }
            className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 transition"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[42px] text-center text-[11px] font-mono-code text-slate-300">
            {Math.round(zoomMultiplier * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoomMultiplier((s) => Math.min(1.8, Number((s + 0.15).toFixed(2))))
            }
            className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 transition"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick Clause Bookmark Strip */}
      {quickBookmarks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-900/90 px-3 py-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
            Key Clauses:
          </span>
          {quickBookmarks.map((bm) => {
            const active = bm.page === targetPage;
            return (
              <button
                key={bm.page + bm.label}
                type="button"
                onClick={() => onPageChange(bm.page)}
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? bm.isAtc
                      ? "bg-rose-500 text-white shadow-sm"
                      : "bg-amber-400 text-slate-950 font-semibold"
                    : bm.isAtc
                    ? "bg-rose-950/70 text-rose-200 border border-rose-800/70 hover:bg-rose-900"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                p.{bm.page} • {bm.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Extracted Clause Spotlight */}
      {highlightMatchesCurrentPage && activeHighlight && (
        <div
          className={`mx-3 mt-3 rounded-lg border px-3 py-2 text-xs transition ${
            activeHighlight.isAtcOverride
              ? "border-rose-500/50 bg-rose-950/60 text-rose-100"
              : "border-amber-400/50 bg-amber-950/50 text-amber-100"
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold mb-0.5">
            {activeHighlight.isAtcOverride ? (
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            )}
            <span>
              Extracted Clause Spotlight — Page {activeHighlight.page} (
              {activeHighlight.label})
            </span>
          </div>
          <p className="text-[11px] leading-relaxed opacity-90 italic">
            &ldquo;{activeHighlight.quote}&rdquo;
          </p>
        </div>
      )}

      {/* Canvas Viewport */}
      <div
        ref={viewportBoxRef}
        className="relative flex-1 overflow-auto bg-slate-800/70 p-3 custom-scrollbar"
      >
        {loadingDoc ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-400 gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
            <span className="text-xs">Rendering GeM Bid PDF...</span>
          </div>
        ) : error ? (
          <div className="rounded-lg border border-rose-700/60 bg-rose-950/50 p-4 text-xs text-rose-200">
            {error}
          </div>
        ) : (
          <div
            className={`relative mx-auto w-fit rounded shadow-2xl bg-white transition-all duration-300 ${
              pulseJump
                ? "ring-4 ring-amber-400/80 ring-offset-2 ring-offset-slate-900"
                : "ring-1 ring-slate-700"
            }`}
          >
            <canvas ref={canvasRef} className="block rounded" />
            {renderingPage && (
              <div className="absolute right-2 top-2 rounded bg-slate-900/80 px-2 py-1 text-[10px] text-slate-200">
                Rendering...
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
