"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { Language } from "@/lib/types";
import { STEPS, type SellerStep } from "./sellerCopy";
import type { Tone } from "./ui";

export interface BidChoice {
  id: string;
  label: string;
}

const LANGS: { code: Language; label: string; name: string }[] = [
  { code: "en", label: "EN", name: "English" },
  { code: "kn", label: "ಕನ್ನಡ", name: "Kannada" },
  { code: "hi", label: "हिंदी", name: "Hindi" },
];

export function SellerTopBar({
  bids,
  activeBidId,
  onSelectBid,
  lang,
  onLang,
  companyName,
  email,
  onDetailedView,
  onResetDemo,
  onSignOut,
}: {
  bids: BidChoice[];
  activeBidId: string;
  onSelectBid: (id: string) => void;
  lang: Language;
  onLang: (l: Language) => void;
  companyName: string;
  email: string;
  onDetailedView: () => void;
  onResetDemo: () => void;
  onSignOut?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [menuOpen]);

  const initials =
    companyName
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "GR";

  return (
    <header className="border-b border-[var(--line)] bg-white">
      <div className="mx-auto flex max-w-[1080px] flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 sm:h-[68px] sm:flex-nowrap sm:gap-x-5 sm:px-5 sm:py-0">
        <span className="text-[20px] font-bold tracking-[-0.01em] text-[var(--ink)] [font-variation-settings:'wdth'_100] sm:text-[22px] sm:[font-variation-settings:'wdth'_122]">
          GeM-Ready
        </span>

        <label className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:max-w-[360px] sm:flex-1">
          <span className="sr-only">Bid you are working on</span>
          <span className="relative block">
            <select
              value={activeBidId}
              onChange={(e) => onSelectBid(e.target.value)}
              className="h-11 w-full appearance-none truncate rounded-xl border border-[var(--line)] bg-[var(--quiet)] pl-3.5 pr-9 text-[15px] font-medium text-[var(--ink)] hover:border-[var(--stamp)]"
            >
              {bids.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          </span>
        </label>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div role="group" aria-label="Language for explanations" className="flex rounded-xl bg-[var(--quiet)] p-1">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                lang={l.code}
                onClick={() => onLang(l.code)}
                aria-pressed={lang === l.code}
                title={l.name}
                className={`min-h-[36px] rounded-lg px-2 text-[14px] font-semibold transition sm:px-2.5 ${
                  lang === l.code ? "bg-white text-[var(--ink)] shadow-[0_1px_2px_rgba(30,32,48,0.12)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={`Account: ${companyName}`}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ink)] text-[14px] font-bold text-white sm:h-11 sm:w-11"
            >
              {initials}
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-[var(--line)] bg-white p-2 shadow-[0_24px_48px_-20px_rgba(30,32,48,0.35)]"
              >
                <div className="px-3 py-2.5">
                  <div className="text-[15px] font-semibold leading-snug">{companyName}</div>
                  {email && <div className="text-[13px] text-[var(--muted)]">{email}</div>}
                </div>
                <div className="my-1 h-px bg-[var(--line)]" />
                <MenuItem
                  onClick={() => {
                    setMenuOpen(false);
                    onDetailedView();
                  }}
                >
                  Open the detailed view
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setMenuOpen(false);
                    onResetDemo();
                  }}
                >
                  Start again with the demo data
                </MenuItem>
                {onSignOut && (
                  <MenuItem
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                  >
                    Sign out
                  </MenuItem>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex min-h-[44px] w-full items-center rounded-xl px-3 text-left text-[15px] text-[var(--ink)] hover:bg-[var(--quiet)]"
    >
      {children}
    </button>
  );
}

export interface StepState {
  tone: Tone;
  note: string;
}

export function StepNav({
  active,
  states,
  onStep,
}: {
  active: SellerStep;
  states: Record<SellerStep, StepState>;
  onStep: (s: SellerStep) => void;
}) {
  return (
    <nav aria-label="Steps" className="border-b border-[var(--line)] bg-white">
      <ol className="mx-auto grid max-w-[1080px] grid-cols-4 px-2 sm:px-5">
        {STEPS.map((s, i) => {
          const isActive = active === s.id;
          const st = states[s.id];
          const done = st.tone === "go";
          return (
            <li key={s.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onStep(s.id)}
                aria-current={isActive ? "step" : undefined}
                className={`group relative flex w-full min-w-0 flex-col items-center gap-1 px-1 pb-3 pt-3 text-center sm:flex-row sm:items-center sm:gap-3 sm:px-2 sm:text-left ${
                  isActive ? "text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <span
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${
                    isActive
                      ? "bg-[var(--stamp)] text-white"
                      : done
                      ? "bg-[var(--go-bg)] text-[var(--go)]"
                      : "bg-[var(--quiet)] text-[var(--muted)]"
                  }`}
                >
                  {done && !isActive ? <Check className="h-4 w-4" strokeWidth={3} aria-label="Done" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold sm:text-[15px]">
                    <span className="sm:hidden">{s.short}</span>
                    <span className="hidden sm:inline">{s.label}</span>
                  </span>
                  <span
                    className={`hidden truncate text-[13px] sm:block ${
                      st.tone === "stop"
                        ? "text-[var(--stop)]"
                        : st.tone === "check"
                        ? "text-[var(--check)]"
                        : "text-[var(--muted)]"
                    }`}
                  >
                    {st.note}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={`absolute inset-x-1 bottom-0 h-[3px] rounded-full ${
                    isActive ? "bg-[var(--stamp)]" : "bg-transparent group-hover:bg-[var(--line)]"
                  }`}
                />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
