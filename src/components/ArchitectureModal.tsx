"use client";

import React from "react";
import { X, Layers, Database, Cpu, FileCheck2, CreditCard } from "lucide-react";

interface ArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ArchitectureModal({
  isOpen,
  onClose,
}: ArchitectureModalProps) {
  if (!isOpen) return null;

  const layers = [
    {
      icon: <Layers className="h-4 w-4 text-amber-500" />,
      title: "1. Responsive Client (Next.js App Router + Tailwind + PDF.js)",
      desc: "Desktop 50/50 split-screen (Compliance Matrix | PDF.js Viewer) and Mobile (<768px) sticky banner + 2-tab view + camera capture vault uploads.",
    },
    {
      icon: <Database className="h-4 w-4 text-emerald-500" />,
      title: "2. Persistent Vault & RLS (Supabase PostgreSQL + Private Storage)",
      desc: "5 lean tables (companies, vault_documents, tenders, audit_results, transactions). Direct signed browser uploads avoid FastAPI RAM buffers.",
    },
    {
      icon: <Cpu className="h-4 w-4 text-indigo-500" />,
      title: "3. Hybrid Compliance Engine (Gemini Files API + Python Rules)",
      desc: "Gemini extracts structured Pydantic JSON + exact page numbers & quotes (skipping brittle RAG chunking); deterministic Python evaluates turnover math, cert_expiry >= bid_end + validity_days, PAN/GST equality, and Page 41 ATC overrides.",
    },
    {
      icon: <FileCheck2 className="h-4 w-4 text-sky-500" />,
      title: "4. Ordered Packet Builder (ReportLab + PyMuPDF)",
      desc: "Populates Annexure-A/B/C with verified Vault strings, stitches documents in exact ATC sequence, and compresses below GeM's upload cap.",
    },
    {
      icon: <CreditCard className="h-4 w-4 text-rose-500" />,
      title: "5. Zero-DevOps Hosting & Payments (Vercel + Render + Razorpay UPI)",
      desc: "Render 512MB-safe stateless compute with /health cold-start handling and native ₹299/₹699 UPI pay-per-bid monetization.",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div className="max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
              Prototype Blueprint Mapping
            </span>
            <h2 className="text-base font-bold">
              GeM-Ready Decoupled Architecture
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-3 custom-scrollbar">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <strong>Interactive Prototype Note:</strong> Database, FastAPI,
            Gemini, and Razorpay calls are simulated client-side with live
            deterministic rules (`src/lib/rulesEngine.ts`), real 45-page/22-page
            PDF rendering (`pdfjs-dist`), and real assembled PDF generation
            (`pdf-lib`).
          </div>

          {layers.map((l) => (
            <div
              key={l.title}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                {l.icon}
                <span>{l.title}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {l.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
