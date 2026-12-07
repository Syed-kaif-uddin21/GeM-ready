"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  UploadCloud,
  CheckCircle2,
  Loader2,
  FileText,
  ArrowRight,
} from "lucide-react";

interface NewAuditViewProps {
  onAuditComplete: (payload: {
    customPdfBytes?: Uint8Array;
    customFileName?: string;
    presetTenderId: string;
  }) => void;
  onBackToAudit: () => void;
}

const PIPELINE_STEPS = [
  "Initializing compliance engine...",
  "Reading PDF structure and page count...",
  "Extracting tender clauses and page references...",
  "Evaluating eligibility, expiry dates, and ATC overrides...",
  "Preparing EN / ಕನ್ನಡ / हिंदी compliance summary...",
];

export default function NewAuditView({
  onAuditComplete,
  onBackToAudit,
}: NewAuditViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    bytes: Uint8Array;
    sizeKb: number;
  } | null>(null);
  const [preset, setPreset] = useState<string>("tender-bhel-5489210");
  const [isDragging, setIsDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState(-1);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, []);

  const handleFile = async (file: File) => {
    const buf = await file.arrayBuffer();
    setSelectedFile({
      name: file.name,
      bytes: new Uint8Array(buf),
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile && droppedFile.type === "application/pdf") {
      handleFile(droppedFile);
    }
  };

  const startPipeline = () => {
    if (running) return;
    setRunning(true);
    setStepIndex(0);

    let current = 0;
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      current += 1;
      if (current >= PIPELINE_STEPS.length) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        finishTimerRef.current = setTimeout(() => {
          setRunning(false);
          setStepIndex(-1);
          onAuditComplete({
            customPdfBytes: selectedFile?.bytes,
            customFileName: selectedFile?.name,
            presetTenderId: preset,
          });
        }, 350);
      } else {
        setStepIndex(current);
      }
    }, 480);
  };

  const progressPct =
    stepIndex < 0
      ? 0
      : Math.round(((stepIndex + 1) / PIPELINE_STEPS.length) * 100);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={running}
          onClick={onBackToAudit}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FDFBF7] px-3.5 py-1.5 text-xs font-semibold text-[#111312] hover:border-[#1B4332] hover:text-[#1B4332] transition disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Audit
        </button>
      </div>

      <div className="text-center space-y-2 pt-1">
        <span className="inline-block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1B4332]">
          GeM Bid Intake
        </span>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#111312]">
          New Tender Audit
        </h1>
        <p className="mx-auto max-w-lg text-xs sm:text-sm text-[#5A574F]">
          Audit runs across all pages. Unlock once per bid to inspect findings
          and build your packet for free.
        </p>
      </div>

      {/* Main Intake Card */}
      <div className="editorial-card rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Dropzone + Sample Tender Scenarios */}
          <div className="lg:col-span-6 space-y-4">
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

            <button
              type="button"
              disabled={running}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? "border-[#1B4332] bg-[#EBF5EF]"
                  : "border-[#C7BDA9] bg-[#EFE8DC]/55 hover:border-[#1B4332] hover:bg-[#EFE8DC]"
              } disabled:opacity-60`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FDFBF7] border border-[#E2DACB] text-[#1B4332]">
                <UploadCloud className="h-5 w-5" />
              </div>
              <p className="mt-3 text-xs font-semibold text-[#111312]">
                {selectedFile
                  ? `Selected: ${selectedFile.name} (${selectedFile.sizeKb} KB)`
                  : "Drop a GeM Bid PDF here, or select a file"}
              </p>
              <span className="mt-3 inline-flex items-center rounded-full bg-[#1B4332] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0]">
                {selectedFile ? "Replace PDF" : "Browse PDF"}
              </span>
            </button>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                Sample GeM Tenders
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={running}
                  onClick={() => setPreset("tender-bhel-5489210")}
                  className={`w-full rounded-2xl border p-3 text-left transition ${
                    preset === "tender-bhel-5489210"
                      ? "border-[#1B4332] bg-[#1B4332] text-[#FAF7F0]"
                      : "border-[#E2DACB] bg-[#FAF7F0] text-[#111312] hover:border-[#1B4332]/50"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-mono-code font-semibold">
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    GEM/2026/B/5489210
                  </div>
                  <div className="mt-1 text-[11px] opacity-85">
                    BHEL Bengaluru · 45 pp · ATC Override &amp; Validity Check
                  </div>
                </button>

                <button
                  type="button"
                  disabled={running}
                  onClick={() => setPreset("tender-hal-5510384")}
                  className={`w-full rounded-2xl border p-3 text-left transition ${
                    preset === "tender-hal-5510384"
                      ? "border-[#1B4332] bg-[#1B4332] text-[#FAF7F0]"
                      : "border-[#E2DACB] bg-[#FAF7F0] text-[#111312] hover:border-[#1B4332]/50"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-mono-code font-semibold">
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    GEM/2026/B/5510384
                  </div>
                  <div className="mt-1 text-[11px] opacity-85">
                    HAL Nashik · 22 pp · Standard Eligibility
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Right: 5-Stage Pipeline (visible before and during execution) */}
          <div className="lg:col-span-6 rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-4 sm:p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-[#111312]">
                  {running ? "Running compliance checks..." : "Compliance Pipeline"}
                </h2>
                <span className="rounded-full border border-[#E2DACB] bg-[#FDFBF7] px-2.5 py-0.5 text-[11px] font-mono-code font-semibold text-[#1B4332]">
                  {running ? `${progressPct}%` : "5 Stages"}
                </span>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                <div
                  className="h-full bg-[#1B4332] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <ol className="space-y-2 pt-1">
                {PIPELINE_STEPS.map((label, idx) => {
                  const done = running && idx < stepIndex;
                  const active = running && idx === stepIndex;
                  return (
                    <li
                      key={label}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition ${
                        active
                          ? "border border-[#B7DFC7] bg-[#EBF5EF] font-semibold text-[#1B4332]"
                          : done
                          ? "bg-[#FDFBF7] text-[#1B4332]"
                          : "bg-[#FDFBF7]/60 text-[#5A574F]"
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 text-[#1B4332] shrink-0" />
                      ) : active ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#1B4332] shrink-0" />
                      ) : (
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#D7CEBC] text-[9px] font-mono-code text-[#5A574F]">
                          {idx + 1}
                        </span>
                      )}
                      <span className="leading-snug">{label}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={startPipeline}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#111312] px-6 py-3 text-xs sm:text-sm font-semibold text-[#FAF7F0] hover:bg-[#1B4332] transition disabled:opacity-60"
        >
          {running ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-[#95D5B2]" />
              Running compliance checks...
            </>
          ) : (
            <>
              Run Compliance Audit
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
