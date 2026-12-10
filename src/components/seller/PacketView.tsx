"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import type { AuditReport, CompanyProfile, TenderSpec, VaultDocument } from "@/lib/types";
import { buildBidReadyPacketPdf, declarationText, type PacketBuildResult } from "@/lib/packetBuilder";
import { evaluateVaultDoc } from "@/lib/vaultStatus";
import { miiClass } from "@/lib/docExtractor";
import { getFile } from "@/lib/storage";
import { plural, shortBuyer } from "./sellerCopy";
import { StatusMark, btnLink, btnPrimary, btnSecondary, type Tone } from "./ui";

interface PacketViewProps {
  company: CompanyProfile;
  onUpdateCompany: (c: CompanyProfile) => void;
  vaultDocs: VaultDocument[];
  tender: TenderSpec;
  report: AuditReport;
  isUnlocked: boolean;
  onPacketMade: () => void;
  onGoToFix: () => void;
  onGoToDocs: () => void;
}

const DECLARATIONS = ["bid_security", "non_blacklisting", "mii_declaration"];

export default function PacketView({
  company,
  onUpdateCompany,
  vaultDocs,
  tender,
  report,
  isUnlocked,
  onPacketMade,
  onGoToFix,
  onGoToDocs,
}: PacketViewProps) {
  const [readDecls, setReadDecls] = useState(false);
  const [willSign, setWillSign] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<{ url: string; result: PacketBuildResult } | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    setReady(null);
    setReadDecls(false);
    setWillSign(false);
  }, [tender.id]);
  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  const docByType = useMemo(() => new Map(vaultDocs.map((d) => [d.doc_type, d])), [vaultDocs]);

  const items = tender.packet_sequence.map((item) => {
    let tone: Tone = "go";
    let note = "Made for you by GeM-Ready";
    if (item.source_type === "vault" && item.doc_type) {
      const doc = docByType.get(item.doc_type);
      if (!doc) {
        tone = "check";
        note = "Not in your documents yet";
      } else {
        const ev = evaluateVaultDoc(doc, report.required_cert_valid_until);
        if (ev.status === "blocker") {
          tone = "stop";
          note = "Ends too early for this bid. Replace it first.";
        } else if (!doc.file_id && !doc.storage_url) {
          tone = "check";
          note = "No file yet";
        } else {
          note = "From your documents";
        }
      }
    } else if (item.source_type === "manual") {
      tone = "check";
      note = "Only for this bid. You attach it yourself.";
    } else if (item.declaration_id && DECLARATIONS.includes(item.declaration_id)) {
      note = "Made for you. Read it below before you sign.";
    }
    return { ...item, tone, note };
  });

  const declItems = items.filter((i) => i.declaration_id && DECLARATIONS.includes(i.declaration_id));
  const stops = report.checks.filter((c) => c.status === "FAIL_FATAL");
  const canMake = isUnlocked && stops.length === 0 && readDecls && willSign;
  const hasMii = declItems.some((i) => i.declaration_id === "mii_declaration");

  const make = async () => {
    if (!canMake) return;
    setBusy(true);
    setError(null);
    try {
      const result = await buildBidReadyPacketPdf(company, vaultDocs, tender, async (ref) => {
        if (ref.startsWith("/api/vault/files")) {
          const res = await fetch(ref, { cache: "no-store" });
          if (!res.ok) return null;
          return { bytes: new Uint8Array(await res.arrayBuffer()), mime: res.headers.get("content-type") ?? "application/pdf", name: "document.pdf" };
        }
        return getFile(ref);
      });
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(new Blob([new Uint8Array(result.bytes)], { type: "application/pdf" }));
      urlRef.current = url;
      setReady({ url, result });
      onPacketMade();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the packet.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-10">
      <section className="space-y-2">
        <h1 className="w-wide text-[30px] font-semibold leading-tight tracking-[-0.01em]">Your packet for {shortBuyer(tender).split(",")[0]}</h1>
        <p className="max-w-[58ch] text-[17px] text-[var(--muted)]">
          Your documents in the order this bid asks for, as one PDF. You sign it and upload it on GeM yourself.
        </p>
      </section>

      {!isUnlocked ? (
        <Notice tone="check" text="Unlock this bid in step 3 to make its packet." action="Go to step 3" onAction={onGoToFix} />
      ) : stops.length > 0 ? (
        <Notice
          tone="stop"
          text={`Fix ${plural(stops.length, "problem")} first. The buyer can reject a bid with ${stops.length === 1 ? "it" : "them"}.`}
          action="Go to the problems"
          onAction={onGoToFix}
        />
      ) : null}

      <section aria-labelledby="packet-order">
        <h2 id="packet-order" className="mb-1 text-[15px] font-semibold text-[var(--muted)]">
          In this order, as the bid asks
        </h2>
        {items.some((i) => i.tone === "check") && (
          <p className="mb-3 text-[14px] text-[var(--muted)]">
            Anything without a file gets a marked blank page, so the order stays right until you add it.
          </p>
        )}
        <ol>
          {items.map((i) => (
            <li key={i.order} className="flex items-start gap-4 border-t border-[var(--line)] py-4">
              <span className="w-6 shrink-0 pt-0.5 text-right text-[15px] font-semibold tabular-nums text-[var(--muted)]">{i.order}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[17px] font-semibold leading-snug">{i.label}</div>
                <div
                  className={`text-[15px] ${
                    i.tone === "stop" ? "text-[var(--stop)]" : i.tone === "check" ? "text-[var(--check)]" : "text-[var(--muted)]"
                  }`}
                >
                  {i.note}
                </div>
              </div>
              <StatusMark tone={i.tone} label={i.tone === "stop" ? "Problem" : i.tone === "check" ? "Placeholder page" : "Ready"} />
            </li>
          ))}
        </ol>
        {items.some((i) => i.source_type === "vault" && i.tone !== "go") && (
          <button type="button" onClick={onGoToDocs} className={`${btnLink} mt-2`}>
            Add the missing documents
          </button>
        )}
      </section>

      {declItems.length > 0 && (
        <section aria-labelledby="decls" className="space-y-4">
          <div>
            <h2 id="decls" className="text-[20px] font-semibold">
              Read the {declItems.length === 1 ? "declaration" : `${declItems.length} declarations`}
            </h2>
            <p className="text-[15px] text-[var(--muted)]">Written from your documents and the bid. Check every name and number.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[15px] font-semibold">Signed by</span>
              <input
                value={company.signatory_name}
                onChange={(e) => onUpdateCompany({ ...company, signatory_name: e.target.value })}
                className="seller-input"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[15px] font-semibold">Their role</span>
              <input
                value={company.signatory_designation}
                onChange={(e) => onUpdateCompany({ ...company, signatory_designation: e.target.value })}
                className="seller-input"
              />
            </label>
            {hasMii && (
              <label className="block">
                <span className="mb-1.5 block text-[15px] font-semibold">Local content in your product (%)</span>
                <input
                  inputMode="decimal"
                  value={String(company.local_content_pct ?? 0)}
                  onChange={(e) =>
                    onUpdateCompany({ ...company, local_content_pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                  }
                  className="seller-input"
                />
                <span className="mt-1 block text-[13px] text-[var(--muted)]">
                  This makes you a {miiClass(company.local_content_pct ?? 0)} supplier under Make in India.
                </span>
              </label>
            )}
          </div>

          <div className="space-y-2">
            {declItems.map((d) => (
              <details key={d.order} className="group rounded-2xl bg-[var(--quiet)] px-5 py-1">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 text-[16px] font-semibold">
                  {d.label}
                  <span className="text-[15px] font-medium text-[var(--stamp)] group-open:hidden">Read</span>
                  <span className="hidden text-[15px] font-medium text-[var(--stamp)] group-open:inline">Close</span>
                </summary>
                <p className="pb-4 text-[16px] leading-relaxed">{declarationText(d.declaration_id!, company, tender)}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4 border-t border-[var(--line)] pt-8">
        <Check checked={readDecls} onChange={setReadDecls}>
          I have read the {declItems.length === 1 ? "declaration" : "declarations"} and the details are correct.
        </Check>
        <Check checked={willSign} onChange={setWillSign}>
          {company.signatory_name || "Our signatory"} will sign the packet before it is uploaded on GeM. GeM-Ready does not sign or upload.
        </Check>

        {ready ? (
          <div className="rounded-3xl bg-[var(--go-bg)] px-6 py-6">
            <div className="text-[20px] font-semibold text-[var(--go)]">Your packet is ready</div>
            <p className="mt-1 text-[15px] text-[var(--ink)]">
              {ready.result.pageCount} pages,{" "}
              {ready.result.sizeMb < 0.1 ? `${Math.max(1, Math.round(ready.result.bytes.byteLength / 1024))} KB` : `${ready.result.sizeMb.toFixed(1)} MB`}, within the {ready.result.limitMb} MB GeM limit.
              {ready.result.missing.length > 0 && ` ${plural(ready.result.missing.length, "page is a placeholder", "pages are placeholders")} for what is still missing.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href={ready.url} download={ready.result.fileName} className={btnPrimary}>
                <Download className="h-4 w-4" aria-hidden />
                Download the packet
              </a>
              <button type="button" onClick={() => void make()} className={btnSecondary}>
                Make it again
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button type="button" onClick={() => void make()} disabled={!canMake || busy} className={btnPrimary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Make my packet
            </button>
            {!canMake && !busy && (
              <span className="text-[15px] text-[var(--muted)]">
                {!isUnlocked || stops.length > 0 ? "Finish step 3 first." : "Tick both boxes to continue."}
              </span>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-[var(--stop-bg)] px-5 py-4 text-[16px] text-[var(--stop)]">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}

function Notice({ tone, text, action, onAction }: { tone: "stop" | "check"; text: string; action: string; onAction: () => void }) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 ${
        tone === "stop" ? "bg-[var(--stop-bg)] text-[var(--stop)]" : "bg-[var(--check-bg)] text-[var(--check)]"
      }`}
    >
      <span className="text-[16px] font-medium">{text}</span>
      <button type="button" onClick={onAction} className="min-h-[44px] text-[15px] font-semibold underline underline-offset-4">
        {action}
      </button>
    </div>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-[16px]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-[var(--stamp)]"
      />
      <span>{children}</span>
    </label>
  );
}
