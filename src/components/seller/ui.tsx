"use client";

import React from "react";
import { Check, X, Minus } from "lucide-react";

export const btnPrimary =
  "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--stamp)] px-5 text-[16px] font-semibold text-white transition hover:bg-[var(--stamp-hover)] disabled:cursor-not-allowed disabled:opacity-45";

export const btnSecondary =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 text-[15px] font-semibold text-[var(--ink)] transition hover:border-[var(--stamp)] hover:text-[var(--stamp)] disabled:cursor-not-allowed disabled:opacity-45";

export const btnLink =
  "inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-[var(--stamp)] underline decoration-[var(--line)] decoration-2 underline-offset-4 transition hover:decoration-[var(--stamp)]";

export type Tone = "stop" | "check" | "go" | "none";

/** Status shape + colour, so status never depends on colour alone. */
export function StatusMark({ tone, label }: { tone: Tone; label: string }) {
  const cls =
    tone === "stop"
      ? "bg-[var(--stop)] text-white"
      : tone === "check"
      ? "bg-[var(--check-bg)] text-[var(--check)] ring-1 ring-inset ring-[var(--check)]/40"
      : tone === "go"
      ? "bg-[var(--go-bg)] text-[var(--go)]"
      : "bg-[var(--quiet)] text-[var(--muted)]";
  return (
    <span
      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${cls}`}
      role="img"
      aria-label={label}
    >
      {tone === "stop" ? (
        <X className="h-3.5 w-3.5" strokeWidth={3} />
      ) : tone === "check" ? (
        "!"
      ) : tone === "go" ? (
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      ) : (
        <Minus className="h-3.5 w-3.5" strokeWidth={3} />
      )}
    </span>
  );
}

export function Toast({
  message,
  actionLabel,
  onAction,
  onClose,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onClose: () => void;
}) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-lg items-center justify-between gap-3 rounded-2xl bg-[var(--ink)] px-5 py-3.5 text-[15px] text-white shadow-[0_18px_40px_-16px_rgba(30,32,48,0.6)] sheet-in"
    >
      <span>{message}</span>
      <div className="flex shrink-0 items-center gap-1">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="min-h-[40px] rounded-lg px-3 font-semibold text-white underline underline-offset-4"
          >
            {actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close message"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/80 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
