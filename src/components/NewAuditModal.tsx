"use client";

import React, { useRef, useState } from "react";
import {
  X,
  UploadCloud,
  Cpu,
  CheckCircle2,
  Loader2,
  Sparkles,
  FileText,
} from "lucide-react";

interface NewAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuditComplete: (payload: {
    customPdfBytes?: Uint8Array;
    customFileName?: string;
    presetTenderId: string;
  }) => void;
}

const PIPELINE_STEPS = [
  "Waking compliance engine (/health check • Render 512MB safe)...",
  "PyMuPDF Pre-Check: Validating page count & stripping blank pages...",
  "Gemini Files API: Extracting TenderRequirements + exact page quotes...",
  "rules_engine.py: Running deterministic math, dates & ATC overrides...",
  "Vernacular Layer: Generating EN / ಕನ್ನಡ / हिंदी action items...",
];

export default function NewAuditModal({
  isOpen,
  onClose,
  onAuditComplete,
}: NewAuditModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    bytes: Uint8Array;
    sizeKb: number;
  } | null>(null);
  const [preset, setPreset] = useState<string>("tender-bhel-5489210");
  const [running, setRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    const buf = await file.arrayBuffer();
    setSelectedFile({
      name: file.name,
      bytes: new Uint8Array(buf),
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
    });
  };

  const startPipeline = () => {
    setRunning(true);
    setStepIndex(0);

    let current = 0;
    const interval = setInterval(() => {
      current += 1;
      if (current >= PIPELINE_STEPS.length) {
        clearInterval(interval);
        setTimeout(() => {
          setRunning(false);
          onAuditComplete({
            customPdfBytes: selectedFile?.bytes,
            customFileName: selectedFile?.name,
            presetTenderId: preset,
          });
          onClose();
        }, 350);
      } else {
        setStepIndex(current);
      }
    }, 520);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-bold">
              60-Second GeM Bid + ATC Pre-Flight Audit
            </h2>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!running ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />

              <div
                onClick={() => fileRef.current?.click()}
                className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center hover:border-amber-500 hover:bg-amber-50/30 transition"
              >
                <UploadCloud className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-xs font-bold text-slate-800">
                  {selectedFile
                    ? `Selected: ${selectedFile.name} (${selectedFile.sizeKb} KB)`
                    : "Drop any GeM Bid + ATC PDF here, or click to browse"}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Prototype renders your uploaded PDF in the live viewer alongside simulated Gemini + Python checks.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Or choose a pre-loaded GeM Tender Scenario:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPreset("tender-bhel-5489210")}
                    className={`rounded-xl border p-3 text-left transition ${
                      preset === "tender-bhel-5489210"
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <FileText className="h-3.5 w-3.5 text-amber-400" />
                      GEM/2026/B/5489210
                    </div>
                    <div className="mt-1 text-[11px] opacity-80">
                      BHEL Bengaluru • 45 pp • Has ATC Override &amp; ISO Trap
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPreset("tender-hal-5510384")}
                    className={`rounded-xl border p-3 text-left transition ${
                      preset === "tender-hal-5510384"
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <FileText className="h-3.5 w-3.5 text-emerald-400" />
                      GEM/2026/B/5510384
                    </div>
                    <div className="mt-1 text-[11px] opacity-80">
                      HAL Nashik • 22 pp • Clean GO Eligibility Demo
                    </div>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={startPipeline}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-xs font-bold text-slate-950 hover:bg-amber-400 transition shadow-sm"
              >
                <Cpu className="h-4 w-4" />
                Run Hybrid LLM + Deterministic Audit
              </button>
            </>
          ) : (
            <div className="py-3 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Executing Pre-Flight Pipeline...</span>
                <span className="font-mono-code text-amber-600">
                  {Math.round(((stepIndex + 1) / PIPELINE_STEPS.length) * 100)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-slate-900 transition-all duration-300"
                  style={{
                    width: `${((stepIndex + 1) / PIPELINE_STEPS.length) * 100}%`,
                  }}
                />
              </div>

              <div className="space-y-2 pt-2">
                {PIPELINE_STEPS.map((label, idx) => {
                  const done = idx < stepIndex;
                  const active = idx === stepIndex;
                  return (
                    <div
                      key={label}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs ${
                        active
                          ? "bg-amber-50 text-amber-950 font-semibold border border-amber-200"
                          : done
                          ? "bg-emerald-50/70 text-emerald-800"
                          : "text-slate-400"
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : active ? (
                        <Loader2 className="h-4 w-4 animate-spin text-amber-600 shrink-0" />
                      ) : (
                        <span className="h-4 w-4 rounded-full border border-slate-300 shrink-0" />
                      )}
                      <span>{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
