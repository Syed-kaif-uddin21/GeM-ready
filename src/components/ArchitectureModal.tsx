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
      icon: <FileCheck2 className="h-4 w-4 text-[#1B4332]" />,
      title: "1. Reads the bid PDF in your browser (pdfjs-dist)",
      desc: "Every page's text is read on your device. Deterministic patterns find the bid end date, validity, EMD and exemptions, turnover, experience, order value, ISO window, declarations and packet order, each with the page and the sentence it came from. A value that is not found is marked \"not found\" and you type it; nothing is guessed. Scanned bids with no text layer cannot be read yet (no OCR).",
    },
    {
      icon: <Cpu className="h-4 w-4 text-[#1B4332]" />,
      title: "2. Fixed rules, not AI (rulesEngine.ts)",
      desc: "Nine rules compare the bid with your profile and Vault: GSTIN check digit and PAN match, Udyam NIC, EMD exemption and trader exclusions in the ATC, turnover with MSE relaxation, UDIN, experience and past order, certificate validity through the offer window, declarations, and packet size. Each result cites the bid page. Unknown values give VERIFY, never a silent pass.",
    },
    {
      icon: <Database className="h-4 w-4 text-[#1B4332]" />,
      title: "3. Vault on this device only (localStorage + IndexedDB)",
      desc: "Your profile and records are kept in this browser's storage, and uploaded files in its IndexedDB. There is no server, no login and no cloud copy: clearing the browser or using \"Reset demo data\" removes them. Certificate PDFs are read the same way as bids; photos are stored but you type their details.",
    },
    {
      icon: <Layers className="h-4 w-4 text-[#1B4332]" />,
      title: "4. Packet builder (pdf-lib)",
      desc: "Merges your real Vault files in the bid's order, adds a cover index with page ranges, draft declarations to sign, and a footer on every page, then checks the size against the bid's limit. Missing files get a marked placeholder page. GeM-Ready does not sign, price or submit: you review, sign (letterhead or DSC) and upload on GeM yourself.",
    },
    {
      icon: <CreditCard className="h-4 w-4 text-[#1B4332]" />,
      title: "5. Not built yet",
      desc: "OCR for scanned bids and photos, accounts and sync across devices, payments (the plan prices shown are not charged), and the after-win payment guard (CRAC and MSMED 45-day clocks), which so far lives in the team's separate GeM-Ready v3 prototype.",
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
              How it works
            </span>
            <h2
              id="system-arch-title"
              className="font-display text-lg font-semibold text-[#FAF7F0]"
            >
              What runs where in this prototype
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close how it works"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#D4CBB9] hover:bg-white/10 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-3 custom-scrollbar">
          <div className="rounded-xl border border-[#D7CEBC] bg-[#EFE8DC] p-3.5 text-xs leading-relaxed text-[#2C2E2B]">
            <strong className="font-semibold text-[#111312]">
              Everything runs in your browser.
            </strong>{" "}
            No file or detail leaves this device. The two sample bids are made up
            for the demo; upload a real GeM bid PDF under New Bid to audit it.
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
