"use client";

import React from "react";
import { FileText } from "lucide-react";
import type { AuditCheckResult, AuditReport, Language, TenderSpec } from "@/lib/types";
import { formatDisplayDate } from "@/lib/rulesEngine";
import { closesIn, fixTarget, plainHeadline, plural, shortBuyer, stampWords, type FixTarget } from "./sellerCopy";
import { StatusMark, btnLink, btnPrimary, btnSecondary } from "./ui";

interface FixViewProps {
  tender: TenderSpec;
  report: AuditReport;
  lang: Language;
  daysLeft: number;
  isUnlocked: boolean;
  onUnlock: (tier: "bid_299" | "pro_1999") => void;
  onFix: (target: FixTarget) => void;
  onShowInBid: (check: AuditCheckResult) => void;
  onGoToPacket: () => void;
  onChangeBid: () => void;
}

export default function FixView({
  tender,
  report,
  lang,
  daysLeft,
  isUnlocked,
  onUnlock,
  onFix,
  onShowInBid,
  onGoToPacket,
  onChangeBid,
}: FixViewProps) {
  const stops = report.checks.filter((c) => c.status === "FAIL_FATAL");
  const looks = report.checks.filter((c) => c.status === "VERIFY");
  const fine = report.checks.filter((c) => c.status === "PASS");

  const stampTone =
    report.overall_verdict === "NO_GO" ? "stamp-stop" : report.overall_verdict === "CONDITIONAL" ? "stamp-check" : "stamp-go";

  const summary =
    stops.length > 0
      ? `Fix ${plural(stops.length, "thing")} before you bid.${looks.length ? ` Then check ${looks.length} more.` : ""}`
      : looks.length > 0
      ? `Nothing blocks this bid. Check ${plural(looks.length, "thing")} before you bid.`
      : "Nothing blocks this bid. Make your packet, then sign and upload it on GeM yourself.";

  return (
    <div className="space-y-10">
      {/* Which bid */}
      <section aria-labelledby="bid-title" className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-[var(--muted)]">
          <span className="font-semibold text-[var(--ink)]">{shortBuyer(tender)}</span>
          {tender.source === "sample" && (
            <span className="rounded-md bg-[var(--quiet)] px-2 py-0.5 text-[13px] font-medium text-[var(--muted)]">
              Made-up demo bid
            </span>
          )}
        </div>
        <h1 id="bid-title" className="w-wide text-[26px] font-semibold leading-tight tracking-[-0.01em] sm:text-[30px]">
          {tender.title}
        </h1>
        <p className="text-[15px] text-[var(--muted)]">
          {closesIn(daysLeft)}, on {formatDisplayDate(tender.bid_end_date)}. Bid number{" "}
          <span className="tabular-nums">{tender.gem_bid_number}</span>.{" "}
          <button type="button" onClick={onChangeBid} className="font-semibold text-[var(--stamp)] underline underline-offset-4">
            Check another bid
          </button>
        </p>
      </section>

      {/* The verdict */}
      <section aria-labelledby="verdict" className="rounded-3xl bg-[var(--quiet)] px-6 py-8 sm:px-10 sm:py-10">
        <h2 id="verdict" className="sr-only">
          Result: {stampWords(report.overall_verdict)}
        </h2>
        <div aria-hidden key={`${tender.id}-${report.overall_verdict}`} className={`stamp stamp-press ${stampTone}`}>
          {stampWords(report.overall_verdict)}
        </div>
        <p className="mt-6 max-w-[38ch] text-balance text-[21px] font-medium leading-snug sm:text-[23px]">{summary}</p>
        {fine.length > 0 && (
          <p className="mt-2 text-[16px] text-[var(--muted)]">{plural(fine.length, "thing is", "things are")} already fine.</p>
        )}
      </section>

      {stops.length > 0 && (
        <CheckGroup
          title="Fix before you bid"
          checks={stops}
          tone="stop"
          lang={lang}
          isUnlocked={isUnlocked}
          onFix={onFix}
          onShowInBid={onShowInBid}
        />
      )}

      {looks.length > 0 && (
        <CheckGroup
          title="Take a quick look"
          checks={looks}
          tone="check"
          lang={lang}
          isUnlocked={isUnlocked}
          onFix={onFix}
          onShowInBid={onShowInBid}
        />
      )}

      {!isUnlocked && (stops.length > 0 || looks.length > 0) && <UnlockBox onUnlock={onUnlock} />}

      {fine.length > 0 && (
        <details className="group border-t border-[var(--line)] pt-5">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-3 text-[17px] font-semibold marker:hidden">
            <StatusMark tone="go" label="Fine" />
            {plural(fine.length, "thing is", "things are")} fine
            <span className="text-[15px] font-medium text-[var(--stamp)] group-open:hidden">Show</span>
            <span className="hidden text-[15px] font-medium text-[var(--stamp)] group-open:inline">Hide</span>
          </summary>
          <ul className="mt-3 space-y-3 pl-9">
            {fine.map((c) => (
              <li key={c.rule_id}>
                <div className="text-[16px]">{plainHeadline(c)}</div>
                {isUnlocked && c.vault_summary && (
                  <div className="text-[14px] text-[var(--muted)]">{c.vault_summary}</div>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <section className="border-t border-[var(--line)] pt-8">
        {stops.length === 0 ? (
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={onGoToPacket} className={btnPrimary} disabled={!isUnlocked}>
              Make your packet
            </button>
            <span className="text-[15px] text-[var(--muted)]">You sign and upload it on GeM yourself.</span>
          </div>
        ) : (
          <p className="text-[15px] text-[var(--muted)]">
            When the {stops.length === 1 ? "problem above is" : "problems above are"} fixed, you can make your packet in step 4.
          </p>
        )}
      </section>
    </div>
  );
}

function CheckGroup({
  title,
  checks,
  tone,
  lang,
  isUnlocked,
  onFix,
  onShowInBid,
}: {
  title: string;
  checks: AuditCheckResult[];
  tone: "stop" | "check";
  lang: Language;
  isUnlocked: boolean;
  onFix: (target: FixTarget) => void;
  onShowInBid: (check: AuditCheckResult) => void;
}) {
  return (
    <section aria-label={title}>
      <h2 className={`mb-1 text-[15px] font-semibold ${tone === "stop" ? "text-[var(--stop)]" : "text-[var(--check)]"}`}>
        {title}
      </h2>
      <ul>
        {checks.map((c) => {
          const target = fixTarget(c);
          const localText = lang === "kn" ? c.explanation_kn : lang === "hi" ? c.explanation_hi : null;
          return (
            <li key={c.rule_id} className="flex gap-3 border-t border-[var(--line)] py-5">
              <StatusMark tone={tone} label={tone === "stop" ? "Must fix" : "Check"} />
              <div className="min-w-0 flex-1">
                <h3 className="text-[18px] font-semibold leading-snug">{plainHeadline(c)}</h3>
                {isUnlocked ? (
                  <>
                    {localText ? (
                      <p lang={lang} className="mt-2 text-[16px] leading-relaxed">
                        {localText}
                      </p>
                    ) : c.requirement_summary || c.vault_summary ? (
                      <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-1 text-[16px] sm:grid-cols-[7.5rem_1fr]">
                        {c.requirement_summary && (
                          <>
                            <dt className="text-[var(--muted)]">The bid asks</dt>
                            <dd className="mb-1.5 sm:mb-0">{c.requirement_summary}</dd>
                          </>
                        )}
                        {c.vault_summary && (
                          <>
                            <dt className="text-[var(--muted)]">You have</dt>
                            <dd>{c.vault_summary}</dd>
                          </>
                        )}
                      </dl>
                    ) : (
                      <p className="mt-2 text-[16px] leading-relaxed">{c.explanation_en}</p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
                      {target && (
                        <button type="button" onClick={() => onFix(target)} className={tone === "stop" ? btnPrimary : btnSecondary}>
                          {target.label}
                        </button>
                      )}
                      <button type="button" onClick={() => onShowInBid(c)} className={btnLink}>
                        <FileText className="h-4 w-4" aria-hidden />
                        See it in the bid, page {c.source_page}
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function UnlockBox({ onUnlock }: { onUnlock: (tier: "bid_299" | "pro_1999") => void }) {
  return (
    <section aria-labelledby="unlock-title" className="rounded-3xl border-2 border-[var(--stamp)] px-6 py-6 sm:px-8">
      <h2 id="unlock-title" className="text-[20px] font-semibold">
        See how to fix each problem
      </h2>
      <p className="mt-1.5 max-w-[52ch] text-[16px] text-[var(--muted)]">
        Unlock this bid to see what each problem is, the exact page in the bid, and to make your packet.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => onUnlock("bid_299")} className={btnPrimary}>
          Unlock this bid for ₹299
        </button>
        <button type="button" onClick={() => onUnlock("pro_1999")} className={btnSecondary}>
          All bids, ₹1,999 a month
        </button>
      </div>
      <p className="mt-3 text-[13px] text-[var(--muted)]">Demo: no money is taken.</p>
    </section>
  );
}
