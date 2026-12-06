"use client";

import React, { useEffect } from "react";
import { X, Layers, Database, Cpu, FileCheck2, CreditCard } from "lucide-react";

interface ArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ArchitectureModal({
  isOpen,
  onClose,
}: ArchitectureModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const layers = [
    {
      icon: <Layers className="h-4 w-4 text-[#1B4332]" />,
      title: "1. Responsive Client (Next.js App Router + PDF.js)",
      desc: "Desktop 50/50 split-screen (Compliance Matrix | Tender Document) and mobile checklist with full-screen PDF drawer and camera-assisted vault updates.",
    },
    {
      icon: <Database className="h-4 w-4 text-[#1B4332]" />,
      title: "2. Persistent Vault & RLS (PostgreSQL + Private Storage)",
      desc: "Structured entity records (companies, vault_documents, tenders, audit_results, transactions) with direct signed uploads.",
    },
    {
      icon: <Cpu className="h-4 w-4 text-[#1B4332]" />,
      title: "3. Hybrid Compliance Engine (Extraction + Deterministic Rules)",
      desc: "Clause extraction maps tender requirements with exact page numbers and quotes; deterministic rules evaluate turnover math, validity cutoffs, PAN/GST equality, and ATC overrides.",
    },
    {
      icon: <FileCheck2 className="h-4 w-4 text-[#1B4332]" />,
      title: "4. Ordered Packet Builder (pdf-lib / ReportLab + PyMuPDF)",
      desc: "Populates Annexure-A/B/C with verified entity strings, orders documents to match ATC sequence, and keeps packet size within GeM limits.",
    },
    {
      icon: <CreditCard className="h-4 w-4 text-[#1B4332]" />,
      title: "5. Stateless Compute & UPI Settlement",
      desc: "Stateless compliance evaluation paired with pay-per-bid or monthly MSME Pro packet generation.",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111312]/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-arch-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] shadow-2xl flex flex-col">
        <div className="flex items-center justify-between border-b border-[#2A2C2A] bg-[#111312] px-5 py-4 text-[#FAF7F0]">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#95D5B2]">
              System Specification
            </span>
            <h2
              id="system-arch-title"
              className="font-display text-lg font-semibold text-[#FAF7F0]"
            >
              System Architecture
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close system architecture"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#D4CBB9] hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-3 custom-scrollbar">
          <div className="rounded-xl border border-[#D7CEBC] bg-[#EFE8DC] p-3.5 text-xs leading-relaxed text-[#2C2E2B]">
            <strong className="font-semibold text-[#111312]">
              Environment Note:
            </strong>{" "}
            Client-side evaluation runs deterministic rules (
            <span className="font-mono-code">rulesEngine.ts</span>), PDF
            rendering (<span className="font-mono-code">pdfjs-dist</span>), and
            packet assembly (<span className="font-mono-code">pdf-lib</span>).
          </div>

          {layers.map((l) => (
            <div
              key={l.title}
              className="editorial-card rounded-xl p-3.5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111312]">
                {l.icon}
                <span>{l.title}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#5A574F]">
                {l.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
