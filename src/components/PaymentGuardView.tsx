"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  IndianRupee,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { CompanyProfile, Language, TenderSpec, VaultDocument } from "@/lib/types";
import {
  BANK_RATES,
  SOURCES,
  afterWin,
  cashClockFor,
  evaluateOrder,
  ics,
  inr,
  newOrder,
  sampleOrder,
  type Activity,
  type BuyerKind,
  type EnterpriseSize,
  type PaymentMode,
  type PaymentOrder,
} from "@/lib/paymentGuard";

const STATE_PILL: Record<string, string> = {
  done: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
  soon: "border-[#E2DACB] bg-[#FAF7F0] text-[#5A574F]",
  late: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
  next: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
  ok: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
  risk: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
  no: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
  now: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
  ready: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
  wait: "border-[#E2DACB] bg-[#FAF7F0] text-[#5A574F]",
  check: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
  closed: "border-[#E2DACB] bg-[#FAF7F0] text-[#5A574F]",
  na: "border-[#E2DACB] bg-[#FAF7F0] text-[#5A574F]",
};
const STATE_WORD: Record<string, string> = {
  done: "Done",
  soon: "Coming",
  late: "Late",
  next: "Today",
  ok: "Passes",
  risk: "Check",
  no: "Blocks",
  now: "Use now",
  ready: "Ready",
  wait: "Not yet",
  check: "Check",
  closed: "Closed",
  na: "Not for this buyer",
};
/** Cash-clock step states shown with the same pills. */
const STEP_PILL: Record<string, string> = { done: "done", now: "next", next: "soon", late: "late" };
const STAGE_WORD: Record<string, string> = {
  pod: "Upload POD",
  crac: "Awaiting CRAC",
  bill: "Send bill",
  wait: "On time",
  paid: "Paid",
};

/** The payment term in the buyer's own terms of the bid this order was won from, if it has one. */
const atcPayDays = (o: PaymentOrder, tenders: TenderSpec[]) =>
  o.tenderId ? tenders.find((t) => t.id === o.tenderId)?.atc_review?.paymentTerm?.days ?? null : null;

const fmt = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Seller size, activity and Udyam date, read from the Udyam certificate in the Vault. */
function sellerFromVault(company: CompanyProfile, vaultDocs: VaultDocument[]) {
  const udyam = vaultDocs.find((d) => d.doc_type === "udyam");
  const t = (udyam?.enterprise_type ?? "").toLowerCase();
  const size: EnterpriseSize | undefined = t.includes("micro") && !t.includes("small") ? "micro" : t.includes("small") ? "small" : t.includes("medium") ? "medium" : undefined;
  const a = (udyam?.major_activity ?? "").toLowerCase();
  const activity: Activity | undefined = a.includes("manufactur")
    ? "manufacturer"
    : a.includes("servic")
    ? "services"
    : a.includes("trad")
    ? "trader"
    : company.seller_type === "reseller"
    ? "trader"
    : company.seller_type === "manufacturer"
    ? "manufacturer"
    : undefined;
  return {
    size,
    activity,
    udyamRegisteredOn: udyam?.issue_date ?? null,
    udyamNumber: company.udyam_number,
    name: company.legal_name,
    fromVault: Boolean(udyam),
  };
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          setCopied(false);
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-1.5 text-[11px] font-semibold text-[#111312] hover:border-[#1B4332]"
    >
      <Copy className="h-3.5 w-3.5" />
      {copied ? "Copied" : label}
    </button>
  );
}

function SourceLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-[#1B4332] underline">
      Source <ExternalLink className="h-3 w-3" />
    </a>
  );
}

export default function PaymentGuardView({
  company,
  vaultDocs,
  tender,
  tenders,
  orders,
  onChangeOrders,
  lang,
}: {
  company: CompanyProfile;
  vaultDocs: VaultDocument[];
  /** The bid selected elsewhere in the app. */
  tender: TenderSpec;
  /** Every bid the app knows (samples and PDFs read), for linking an order to the bid it was won from. */
  tenders: TenderSpec[];
  orders: PaymentOrder[];
  onChangeOrders: (next: PaymentOrder[]) => void;
  lang: Language;
}) {
  const today = useMemo(() => new Date(), []);
  const sample = useMemo(() => sampleOrder(today), [today]);
  const [selectedId, setSelectedId] = useState<string>(() => orders[0]?.id ?? "sample");
  // With no saved orders, the made-up sample is shown (and never saved, so its dates move with today).
  const order = orders.find((o) => o.id === selectedId) ?? orders[0] ?? sample;

  const seller = useMemo(() => sellerFromVault(company, vaultDocs), [company, vaultDocs]);
  const r = useMemo(() => evaluateOrder(order, seller, today), [order, seller, today]);
  const linked = order.tenderId ? tenders.find((t) => t.id === order.tenderId) : undefined;
  const winTender = linked ?? tender;
  const winItems = useMemo(() => afterWin(winTender, order.amountInr), [winTender, order.amountInr]);
  const cash = useMemo(() => cashClockFor(order, today, atcPayDays(order, tenders)), [order, today, tenders]);
  const beforeCrac = Boolean(order.cracPending);
  const tredsBuyer = order.buyer === "cpse" || (order.buyer === "company" && order.big);
  const summaries = useMemo(
    () => orders.map((o) => ({ o, e: evaluateOrder(o, seller, today), c: cashClockFor(o, today, atcPayDays(o, tenders)) })),
    [orders, seller, today, tenders]
  );
  const owedTotal = summaries.reduce((n, x) => n + (x.e.claim && !x.o.cracPending ? x.e.msmed.interest : 0), 0);
  const unpaidTotal = summaries.filter((x) => !x.o.paidOn).reduce((n, x) => n + x.o.amountInr, 0);

  /** Editing the sample turns it into a real, saved order. */
  const set = (patch: Partial<PaymentOrder>) => {
    if (order.sample || !orders.some((o) => o.id === order.id)) {
      const created = { ...order, ...patch, id: newOrder(new Date()).id, sample: false };
      onChangeOrders([...orders, created]);
      setSelectedId(created.id);
      return;
    }
    onChangeOrders(orders.map((o) => (o.id === order.id ? { ...o, ...patch, sample: false } : o)));
  };
  const toggleDone = (id: string) => set({ done: order.done.includes(id) ? order.done.filter((x) => x !== id) : [...order.done, id] });
  const addOrder = () => {
    const created = newOrder(new Date(), tender.source === "pdf" ? tender : undefined);
    onChangeOrders([...orders, created]);
    setSelectedId(created.id);
  };
  const removeOrder = () => {
    if (order.sample) return;
    if (!window.confirm(`Remove order ${order.contract || "(no contract number)"}? This cannot be undone.`)) return;
    const rest = orders.filter((o) => o.id !== order.id);
    onChangeOrders(rest);
    setSelectedId(rest[0]?.id ?? "sample");
  };

  const downloadIcs = () => {
    const txt = ics(r.events, new Date());
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/calendar" }));
    a.download = `gem-ready-${order.contract || "order"}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const field = "w-full rounded-xl border border-[#D7CEBC] bg-[#FAF7F0] px-3 py-2 text-xs font-medium text-[#111312] tabular-nums-ui";
  const lbl = "block text-[10px] font-semibold uppercase tracking-wider text-[#5A574F] mb-1";

  const tiles = [
    r.gem.late
      ? { cls: "late", big: `${r.gem.late} days`, small: "past GeM's 10-day rule" }
      : { cls: "ok", big: `${r.gem.daysLeft}`, small: "days left under GeM's 10-day rule" },
    !r.claim
      ? { cls: "no", big: "₹0", small: "MSMED interest: not for medium enterprises" }
      : r.msmed.late
      ? { cls: "risk", big: inr(r.msmed.interest), small: "MSMED interest owed to you so far (estimate)" }
      : { cls: "ok", big: `${r.msmed.daysLeft}`, small: "days until MSMED interest starts" },
    {
      cls: r.entitlement.verdict,
      big: r.entitlement.verdict === "ok" ? "Yes" : r.entitlement.verdict === "risk" ? "Check" : "No",
      small: "can you claim interest?",
    },
  ];
  const TILE: Record<string, string> = {
    ok: "border-[#B7DFC7] bg-[#EBF5EF] text-[#1B4332]",
    late: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
    no: "border-[#F2CACA] bg-[#FDF2F2] text-[#B93829]",
    risk: "border-[#F0D19B] bg-[#FEF6E7] text-[#B45309]",
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pb-28 pt-4 sm:px-6 lg:pb-10">
      <header className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#1B4332]">After you win</p>
        <h1 className="font-display text-3xl font-semibold text-[#111312]">Payment guard</h1>
        <p className="max-w-3xl text-xs leading-relaxed text-[#5A574F]">
          Track each GeM order from delivery to cash: the day the money can arrive and what moves it, both legal clocks,
          the interest owed to you, and what to do next, each with its source. Estimates, not legal advice: check with your CA before filing. GeM-Ready never contacts the
          buyer; you send everything yourself.
        </p>
      </header>

      {/* After you win this bid */}
      <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
            {linked ? "Terms of the bid this order was won from" : "If you win this bid"}
          </h2>
          <span className="text-[11px] text-[#5A574F]">
            {winTender.gem_bid_number} · {winTender.buyer_name}
          </span>
        </div>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {winItems.map((w) => (
            <li key={w.label} className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-3 text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-[#111312]">{w.label}</span>
                <span className="font-semibold text-[#1B4332]">{w.value}</span>
              </div>
              <p className="mt-1 leading-relaxed text-[#5A574F]">{w.why}</p>
            </li>
          ))}
        </ul>
        {winTender.source !== "pdf" && (
          <p className="text-[11px] text-[#B45309]">This is a made-up sample bid. Drop a real bid PDF in New Bid to see its own terms here.</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4 self-start">
        {/* All orders */}
        <section className="editorial-card rounded-3xl p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">Orders ({orders.length})</h2>
            <button
              type="button"
              onClick={addOrder}
              className="inline-flex items-center gap-1 rounded-full bg-[#1B4332] px-2.5 py-1 text-[11px] font-semibold text-[#FAF7F0]"
            >
              <Plus className="h-3 w-3" /> New order
            </button>
          </div>
          {orders.length > 0 && (
            <p className="text-[11px] text-[#5A574F] tabular-nums-ui">
              Waiting for payment: <b className="text-[#111312]">{inr(unpaidTotal)}</b> · MSMED interest owed to you:{" "}
              <b className="text-[#111312]">{inr(owedTotal)}</b> (estimate)
            </p>
          )}
          <ul className="space-y-1.5">
            {orders.length === 0 && (
              <li className="rounded-xl border border-[#F0D19B] bg-[#FEF6E7] px-3 py-2 text-[11px] text-[#6B3F0A]">
                No orders yet, so a made-up sample is shown. Press New order, or edit the sample to make it yours.
              </li>
            )}
            {summaries.map(({ o, c }) => {
              const pill = c.stage === "paid" ? "done" : c.stage === "late" ? "late" : c.stage === "wait" ? "soon" : "next";
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(o.id)}
                    className={`w-full rounded-xl border px-3 py-2 text-left text-[11px] transition ${
                      o.id === order.id ? "border-[#1B4332] bg-[#EFE8DC] ring-2 ring-[#1B4332]/15" : "border-[#E2DACB] bg-[#FAF7F0] hover:border-[#1B4332]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-[#111312]">{o.contract || "(no contract number)"}</span>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATE_PILL[pill]}`}>
                        {c.stage === "late" ? `${c.lateDays}d late` : STAGE_WORD[c.stage]}
                      </span>
                    </div>
                    <div className="mt-0.5 flex justify-between gap-2 text-[#5A574F] tabular-nums-ui">
                      <span className="truncate">{o.buyerName || "Buyer not set"}</span>
                      <span className="shrink-0">{inr(o.amountInr)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Order details */}
        <section className="editorial-card rounded-3xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">{order.sample ? "Sample order" : "This order"}</h2>
            {!order.sample && (
              <button
                type="button"
                onClick={removeOrder}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B93829] hover:underline"
              >
                <Trash2 className="h-3 w-3" /> Remove
              </button>
            )}
          </div>
          {order.sample && (
            <p className="rounded-xl border border-[#F0D19B] bg-[#FEF6E7] px-3 py-2 text-[11px] text-[#6B3F0A]">
              Sample order (made up), with dates that move with today. Change any field and it becomes your own saved order.
            </p>
          )}
          <label className="block">
            <span className={lbl}>GeM contract number</span>
            <input className={field} value={order.contract} onChange={(e) => set({ contract: e.target.value })} />
          </label>
          <label className="block">
            <span className={lbl}>What you supplied</span>
            <input className={field} value={order.item} onChange={(e) => set({ item: e.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className={lbl}>Invoice</span>
              <input className={field} value={order.invoice} onChange={(e) => set({ invoice: e.target.value })} />
            </label>
            <label className="block">
              <span className={lbl}>Amount (₹)</span>
              <input
                className={field}
                inputMode="decimal"
                value={String(order.amountInr)}
                onChange={(e) => set({ amountInr: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["orderedOn", "Order placed"],
                ["deliveredOn", "Delivered"],
              ] as const
            ).map(([k, l]) => (
              <label key={k} className="block">
                <span className={lbl}>{l}</span>
                <input type="date" className={field} value={order[k]} onChange={(e) => e.target.value && set({ [k]: e.target.value })} />
              </label>
            ))}
          </div>
          {(
            [
              {
                label: "Proof of delivery uploaded on GeM",
                value: order.podOn ?? "",
                pending: !order.podOn && Boolean(order.cracPending),
                disabled: false,
                onDate: (v: string) => set({ podOn: v }),
                onPending: (p: boolean) =>
                  p ? set({ podOn: undefined, cracPending: true, invoicePending: true }) : set({ podOn: order.podOn ?? order.deliveredOn }),
              },
              {
                label: "CRAC issued",
                value: order.cracOn,
                pending: Boolean(order.cracPending),
                disabled: false,
                onDate: (v: string) => set({ cracOn: v, cracPending: false }),
                onPending: (p: boolean) => (p ? set({ cracPending: true, invoicePending: true }) : set({ cracPending: false, podOn: order.podOn ?? order.deliveredOn })),
              },
              {
                label: "Bill submitted on GeM",
                value: order.invoiceOn,
                pending: Boolean(order.invoicePending || order.cracPending),
                disabled: Boolean(order.cracPending),
                onDate: (v: string) => set({ invoiceOn: v, invoicePending: false }),
                onPending: (p: boolean) => set({ invoicePending: p }),
              },
            ] as const
          ).map((f) => (
            <div key={f.label} className="block">
              <span className={lbl}>{f.label}</span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  aria-label={f.label}
                  className={`${field} disabled:opacity-40`}
                  value={f.pending ? "" : f.value}
                  disabled={f.pending}
                  onChange={(e) => e.target.value && f.onDate(e.target.value)}
                />
                <label className="flex shrink-0 items-center gap-1 text-[11px] text-[#111312]">
                  <input type="checkbox" checked={f.pending} disabled={f.disabled} onChange={(e) => f.onPending(e.target.checked)} /> Not yet
                </label>
              </div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className={lbl}>Auto-CRAC days (contract)</span>
              <input
                className={field}
                inputMode="numeric"
                placeholder="blank = GeM's 10"
                value={order.autoCracDays === undefined || order.autoCracDays === "" ? "" : String(order.autoCracDays)}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9]/g, "");
                  set({ autoCracDays: v === "" ? "" : Number(v) });
                }}
              />
            </label>
            <label className="block">
              <span className={lbl}>Payment mode</span>
              <select className={field} value={order.paymentMode ?? "unknown"} onChange={(e) => set({ paymentMode: e.target.value as PaymentMode })}>
                <option value="unknown">Not checked yet</option>
                <option value="pfms">PFMS</option>
                <option value="gpa">GeM Pool Account</option>
                <option value="crpf">CRPF Online</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className={lbl}>Payment days agreed in writing</span>
            <input
              className={field}
              inputMode="numeric"
              placeholder="blank = nothing agreed (15 days)"
              value={order.agreedDays === "" ? "" : String(order.agreedDays)}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9]/g, "");
                set({ agreedDays: v === "" ? "" : Number(v) });
              }}
            />
          </label>
          <label className="block">
            <span className={lbl}>Won from bid</span>
            <select className={field} value={order.tenderId ?? ""} onChange={(e) => set({ tenderId: e.target.value || undefined })}>
              <option value="">Not linked</option>
              {tenders.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.gem_bid_number}
                  {t.source !== "pdf" ? " (sample)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={lbl}>Paid on (leave blank while unpaid)</span>
            <input
              type="date"
              className={field}
              value={order.paidOn ?? ""}
              onChange={(e) => set({ paidOn: e.target.value || undefined })}
            />
          </label>
          <label className="block">
            <span className={lbl}>Buyer</span>
            <input className={field} value={order.buyerName} onChange={(e) => set({ buyerName: e.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className={lbl}>Buyer type</span>
              <select className={field} value={order.buyer} onChange={(e) => set({ buyer: e.target.value as BuyerKind })}>
                <option value="dept">Government department</option>
                <option value="cpse">Central PSU</option>
                <option value="company">Company / state PSU</option>
              </select>
            </label>
            <label className="block">
              <span className={lbl}>Bank Rate %</span>
              <input
                className={field}
                inputMode="decimal"
                placeholder={`RBI: ${r.bankRate}`}
                value={order.bankRateOverride === null ? "" : String(order.bankRateOverride)}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9.]/g, "");
                  set({ bankRateOverride: v === "" ? null : Number(v) });
                }}
              />
            </label>
          </div>
          {order.buyer === "company" && (
            <label className="flex items-center gap-2 text-[11px] text-[#111312]">
              <input type="checkbox" checked={order.big} onChange={(e) => set({ big: e.target.checked })} />
              Buyer turnover over ₹250 crore (must be on TReDS)
            </label>
          )}
          {tredsBuyer && (
            <label className="block">
              <span className={lbl}>TReDS rate a financier bid (% a year)</span>
              <input
                className={field}
                inputMode="decimal"
                placeholder="blank = show the reported 7.5-10% range"
                value={order.tredsRatePct === null || order.tredsRatePct === undefined ? "" : String(order.tredsRatePct)}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9.]/g, "");
                  set({ tredsRatePct: v === "" ? null : Number(v) });
                }}
              />
            </label>
          )}
          <p className="text-[11px] leading-relaxed text-[#5A574F]">
            From your Vault: {seller.fromVault ? "Udyam" : "no Udyam certificate yet"}
            {seller.size ? ` · ${seller.size}` : ""}
            {seller.activity ? ` · ${seller.activity}` : ""}
            {seller.udyamRegisteredOn ? ` · registered ${fmt(new Date(seller.udyamRegisteredOn + "T00:00"))}` : ""}. Bank Rate
            {order.bankRateOverride === null ? ` ${r.bankRate}% is RBI's rate in force when interest starts` : " typed by you"}.
          </p>
        </section>
        </div>

        {/* Status */}
        <section className="space-y-4 lg:col-span-8">
          <div className="editorial-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
                <Banknote className="h-3.5 w-3.5" /> Cash clock
              </h2>
              <span className="text-[11px] text-[#5A574F]">When the money can arrive, and what moves it</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                cash.stage === "paid"
                  ? { cls: "ok", big: "Paid", small: `on ${fmt(cash.steps[3].date as Date)}` }
                  : cash.stage === "late"
                  ? { cls: "late", big: `${cash.lateDays} days`, small: `late: it was due on ${fmt(cash.dueOn)}` }
                  : { cls: "ok", big: fmt(cash.dueOn), small: cash.projected ? "money due, if each step happens on time" : "money due" },
                cash.stage === "late"
                  ? { cls: "late", big: `${cash.sinceDelivery} days`, small: "since delivery, still unpaid" }
                  : { cls: "risk", big: `${cash.deliveryToCash} days`, small: cash.stage === "paid" ? "from delivery to cash" : "from delivery to cash, as things stand" },
                {
                  cls: cash.stage === "late" ? "late" : cash.stage === "paid" || cash.stage === "wait" ? "ok" : "risk",
                  big: cash.stage === "late" ? "Chase" : STAGE_WORD[cash.stage],
                  small: cash.stage === "wait" || cash.stage === "paid" ? "nothing to do today" : "your move today",
                },
              ].map((t) => (
                <div key={t.small} className={`rounded-2xl border px-4 py-3 ${TILE[t.cls]}`}>
                  <div className="font-display text-2xl font-semibold tabular-nums-ui">{t.big}</div>
                  <div className="text-[11px] font-medium">{t.small}</div>
                </div>
              ))}
            </div>
            <div className="rounded-2xl border border-[#F0D19B] bg-[#FEF6E7]/60 p-3 text-xs">
              <p className="font-semibold text-[#111312]">
                {cash.stage === "pod" || cash.stage === "crac" || cash.stage === "bill" ? "Today: " : ""}
                {cash.action.title}
              </p>
              <p className="mt-1 leading-relaxed text-[#5A574F]">
                {cash.action.why} <SourceLink href={cash.action.src.u} />
              </p>
              {cash.action.warn && (
                <p className="mt-2 flex gap-1.5 leading-relaxed text-[#B93829]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {cash.action.warn} <SourceLink href={SOURCES.cracIncident.u} />
                </p>
              )}
            </div>
            <ul className="divide-y divide-[#EFE8DC]">
              {cash.steps.map((st) => (
                <li key={st.id} className="flex items-start gap-3 py-2 text-xs">
                  <time className="w-28 shrink-0 font-semibold tabular-nums-ui text-[#111312]">
                    {st.date ? `${st.projected ? "about " : ""}${fmt(st.date)}` : "date not entered"}
                  </time>
                  <span className="flex-1 text-[#111312]">{st.label}</span>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATE_PILL[STEP_PILL[st.state]]}`}>
                    {STATE_WORD[STEP_PILL[st.state]]}
                  </span>
                </li>
              ))}
            </ul>
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5A574F]">Cash sooner, at a cost</h3>
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {cash.levers.map((l) => (
                  <li key={l.id} className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] p-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="font-semibold text-[#111312]">{l.label}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATE_PILL[l.status]}`}>{STATE_WORD[l.status]}</span>
                    </div>
                    <p className="mt-1 leading-relaxed text-[#5A574F]">{l.why}</p>
                    {l.costNote && <p className="mt-1 font-semibold leading-relaxed text-[#111312] tabular-nums-ui">{l.costNote}</p>}
                    <p className="mt-1 flex flex-wrap gap-2">
                      {l.src.map((x) => (
                        <SourceLink key={x.u} href={x.u} />
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-[11px] leading-relaxed text-[#5A574F]">
              GeM-Ready counts the auto-CRAC days from the day the proof of delivery is uploaded, the later of the two readings in
              GeM&apos;s FAQ, so the real date can only be the same or earlier. Costs are estimates; the lender or financier sets the real figure.
            </p>
          </div>

          {beforeCrac ? (
            <p className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] px-4 py-3 text-xs leading-relaxed text-[#5A574F]">
              The legal clocks, the interest check and the claim drafts start once this order has a CRAC. Until then, the cash
              clock above is what moves your money.
            </p>
          ) : (
          <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {tiles.map((t) => (
              <div key={t.small} className={`rounded-2xl border px-4 py-3 ${TILE[t.cls]}`}>
                <div className="font-display text-2xl font-semibold tabular-nums-ui">{t.big}</div>
                <div className="text-[11px] font-medium">{t.small}</div>
              </div>
            ))}
          </div>
          <p className="rounded-2xl border border-[#E2DACB] bg-[#FAF7F0] px-4 py-3 text-sm leading-relaxed text-[#111312]">
            {r.headline}
            {r.claim && r.gem.late && r.entitlement.verdict === "risk" ? " Check the warnings below first." : ""}
            {lang !== "en" && <span className="mt-1 block text-[11px] text-[#5A574F]">This screen is in English for now.</span>}
          </p>

          <div className="editorial-card rounded-3xl p-5 space-y-2">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
              <Clock className="h-3.5 w-3.5" /> Timeline
            </h2>
            <ul className="divide-y divide-[#EFE8DC]">
              {r.rows.map((row, i) => (
                <li key={i} className="flex items-start gap-3 py-2 text-xs">
                  <time className="w-24 shrink-0 font-semibold tabular-nums-ui text-[#111312]">{fmt(row.date)}</time>
                  <span className="flex-1 text-[#111312]">{row.text}</span>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATE_PILL[row.state]}`}>{STATE_WORD[row.state]}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={downloadIcs}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1B4332] px-3 py-1.5 text-[11px] font-semibold text-[#FAF7F0]"
              >
                <CalendarPlus className="h-3.5 w-3.5" /> Add the 3 deadlines to my calendar
              </button>
              <span className="text-[11px] text-[#5A574F]">GeM day 10, GeM day 11, and the day MSMED interest starts, each with a 9 am alert.</span>
            </div>
          </div>

          <div className="editorial-card rounded-3xl p-5 space-y-2">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
              <ShieldCheck className="h-3.5 w-3.5" /> What to do, fastest first
            </h2>
            <ol className="space-y-2">
              {r.ladder.steps.map((s) => {
                const isNext = s.id === r.ladder.next;
                const state = s.done ? "done" : isNext ? "next" : s.status;
                return (
                  <li
                    key={s.id}
                    className={`rounded-2xl border p-3 text-xs ${isNext ? "border-[#F0D19B] bg-[#FEF6E7]/60" : "border-[#E2DACB] bg-[#FAF7F0]"}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="font-semibold text-[#111312]">
                        Step {s.step}. {s.label}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATE_PILL[state]}`}>
                        {s.done ? "Done" : isNext ? "Do this next" : STATE_WORD[s.status]}
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-[#5A574F]">
                      <i>{s.speed}.</i> {s.why} <SourceLink href={s.src.u} />
                    </p>
                    <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-[#111312]">
                      <input type="checkbox" checked={s.done} onChange={() => toggleDone(s.id)} /> Done
                    </label>
                  </li>
                );
              })}
            </ol>
            {r.ladder.notForBuyer.length > 0 && (
              <p className="text-[11px] text-[#5A574F]">
                Not for this buyer:{" "}
                {r.ladder.notForBuyer
                  .map((i) => ({ L2: "MSME ODR portal (micro and small only)", L3: "Form MSME-1", L4: "s.43B(h)", L5: "TReDS" } as Record<string, string>)[i] ?? i)
                  .join(", ")}
                .
              </p>
            )}
          </div>

          <div className="editorial-card rounded-3xl p-5 space-y-2">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A574F]">
              <IndianRupee className="h-3.5 w-3.5" /> Can you claim interest?
            </h2>
            <ul className="divide-y divide-[#EFE8DC]">
              {r.entitlement.checks.map((c) => (
                <li key={c.id} className="flex items-start gap-3 py-2 text-xs">
                  <span className="w-8 shrink-0 font-semibold text-[#111312]">{c.id}</span>
                  <span className="flex-1 leading-relaxed text-[#5A574F]">
                    <b className="text-[#111312]">{c.label}.</b> {c.why} <SourceLink href={c.src.u} />
                  </span>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATE_PILL[c.status]}`}>{STATE_WORD[c.status]}</span>
                </li>
              ))}
            </ul>
            <p className="rounded-xl bg-[#EFE8DC]/60 px-3 py-2 text-[11px] leading-relaxed text-[#111312] tabular-nums-ui">{r.calc}</p>
            {r.alt && (
              <p className="flex gap-2 rounded-xl border border-[#F0D19B] bg-[#FEF6E7] px-3 py-2 text-[11px] leading-relaxed text-[#6B3F0A]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <b>Which date applies?</b> GeM&apos;s terms (GTC v1.29, cl.12) say 10 days from CRAC and bill upload. If your CA agrees that
                  counts as the agreed date under s.15, interest runs from day {r.alt.dueDays + 1} after delivery: about {inr(r.alt.interest)} so
                  far, against {inr(r.msmed.interest)} on the {r.msmed.dueDays}-day limit. GeM-Ready shows the lower figure until your CA confirms.
                </span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="editorial-card rounded-3xl p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">Polite reminder to the buyer</h2>
                <CopyButton text={r.reminder} label="Copy reminder" />
              </div>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 font-sans text-[11px] leading-relaxed text-[#111312]">
                {r.reminder}
              </pre>
            </div>
            <div className="editorial-card rounded-3xl p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5A574F]">Summary for the MSME ODR portal</h2>
                <CopyButton text={r.odrSummary} label="Copy summary" />
              </div>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-[#E2DACB] bg-[#FAF7F0] p-3 font-sans text-[11px] leading-relaxed text-[#111312]">
                {r.odrSummary}
              </pre>
            </div>
          </div>
          </>
          )}

          <details className="editorial-card rounded-3xl p-5 text-xs">
            <summary className="cursor-pointer font-semibold text-[#111312]">
              <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-[#1B4332]" />
              Sources ({Object.keys(SOURCES).length + BANK_RATES.length - 1}) and RBI Bank Rate history
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[#5A574F]">
              {Object.values(SOURCES).map((s) => (
                <li key={s.u}>
                  <a href={s.u} target="_blank" rel="noopener noreferrer" className="underline">
                    {s.t}
                  </a>
                </li>
              ))}
              {BANK_RATES.slice(0, -1).map((b) => (
                <li key={b.from}>
                  <a href={b.src.u} target="_blank" rel="noopener noreferrer" className="underline">
                    {b.src.t}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        </section>
      </div>
    </div>
  );
}
