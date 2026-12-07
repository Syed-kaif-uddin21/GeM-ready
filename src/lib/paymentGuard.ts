/*
 * GeM-Ready payment guard: what happens after you win.
 * Pure functions, no network calls. Every rule names its source; tests/paymentGuard.test.mjs checks the
 * maths against the worked example the Ministry of Finance itself published.
 * Ported from the GeM-Ready v3 prototype (paylaw.js). This is an estimate tool, not legal advice:
 * the seller checks with their CA or lawyer before filing anything. GeM-Ready never contacts the buyer.
 */
import type { TenderSpec } from "./types";

export interface Source {
  t: string;
  u: string;
}

export const SOURCES = {
  gemOM: {
    t: "Ministry of Finance (Dept of Expenditure) OM No. F.6/18/2019-PPD, 3 Jul 2020",
    u: "https://www.staffnews.in/2020/07/charging-of-interest-on-delayed-payments-in-government-e-marketplace-gem.html",
  },
  gemIncident: {
    t: 'GeM Incident Management policy v14.10 (applies from 9 Jun 2026): item 23 "Delay in payment post CRAC generation" is raised by the seller against the buyer; clause 3.2(v) allows it from CRAC until payment shows "Completed", once that function is live',
    u: "https://assets-bg.gem.gov.in/resources/upload/shared_doc/im-policy_1785130926.pdf",
  },
  gtc: {
    t: "GeM General Terms and Conditions v1.29 (25 Mar 2026), cl.12(A)(i): goods are paid within 10 days of CRAC and online bill submission, unless the bid's own terms say otherwise",
    u: "https://assets-bg.gem.gov.in/resources/upload/shared_doc/gtc/new-GTC-on-1774431996.pdf",
  },
  msmed: {
    t: "MSMED Act 2006: s.2(a)-(b) acceptance is the delivery day unless the buyer objects in writing within 15 days; s.2(n) supplier; s.15 agreed period at most 45 days from acceptance; s.16 interest",
    u: "https://prsindia.org/files/bills_acts/acts_parliament/2006/the-micro-small-and-medium-enterprises-development-act-2006.pdf",
  },
  traders: {
    t: "MSME Ministry OM, 2 Jul 2021: Udyam benefits for retail and wholesale traders limited to priority-sector lending (RBI circular, 7 Jul 2021)",
    u: "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12126&Mode=0",
  },
  silpi: {
    t: "Silpi Industries (SC 2021) and Mahakali Foods (SC 2023): register before the contract. NBCC (SC 2025) referred this to a larger bench",
    u: "https://www.livelaw.in/articles/register-msmes-arbitration-act-287903",
  },
  odrPortal: {
    t: "MSME ODR portal: the only route for new delayed-payment cases since 15 Oct 2025, replacing MSME Samadhaan for new filings",
    u: "https://odr.msme.gov.in/",
  },
  msme1: {
    t: "MCA order, 22 Jan 2019 (Companies Act s.405): companies report dues to micro and small enterprises pending over 45 days in half-yearly Form MSME-1",
    u: "https://taxguru.in/company-law/form-msme-1-furnishing-return-roc.html/",
  },
  s43bh: {
    t: "Income-tax Act s.43B(h), from FY 2023-24 (s.37(2)(g) of the Income-tax Act 2025 from 1 Apr 2026, per a Rajya Sabha reply of Jul 2026): a buyer may deduct a payment to a micro or small enterprise only in the year it is paid, if paid after the MSMED limit",
    u: "https://taxguru.in/income-tax/finance-ministry-clarifies-section-43bh-45-day-msme-payment-rule.html",
  },
  treds: {
    t: "MSME Ministry notification, Nov 2024: all CPSEs and companies with turnover over Rs 250 crore must be on TReDS invoice-discounting platforms (by 31 Mar 2025)",
    u: "https://taxmann.com/post/blog/companies-with-turnover-above-rs-250-crore-must-get-onboarded-on-trade-receivables-discounting-platforms",
  },
  tredsCpse: {
    t: "MSME Ministry notification, 30 Jun 2026 (PIB, 10 Jul 2026): every operating CPSE must settle invoices from MSMEs through RBI-authorised TReDS platforms",
    u: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2283195",
  },
  odr: {
    t: "Rajya Sabha reply, reported by KNN on 31 Mar 2026: 26 of 14,814 cases on the MSME ODR portal resolved by 10 Mar 2026; CPSEs owed MSEs Rs 2,406 crore in Feb 2026",
    u: "https://knnindia.co.in/news/newsdetails/msme/over-rs-2400-crore-msme-dues-pending-from-cpses",
  },
  bankRate: {
    t: "RBI Monetary Policy Statement, 4 Dec 2026: repo 6.00%, so the Bank Rate is 6.25%. Check rbi.org.in before filing",
    u: "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64116",
  },
} satisfies Record<string, Source>;

const whole = (n: unknown): number => Math.max(0, Math.floor(Number(n) || 0));
const hasValue = (v: unknown): boolean => v !== null && v !== undefined && v !== "";

/*
 * RBI Bank Rate history since Aug 2026, so a claim can use the rate in force on a given date.
 * Which date's rate s.16 uses (the day interest starts, or each month's rate) is not settled: confirm with a CA.
 */
export const BANK_RATES: { from: string; rate: number; src: Source }[] = [
  {
    from: "2026-08-05",
    rate: 5.5,
    src: {
      t: "RBI policy, 5 Aug 2026: repo 5.25%, Bank Rate 5.50%",
      u: "https://www.business-standard.com/finance/news/rbi-mpc-repo-rate-unchanged-neutral-stance-inflation-growth-126080500325_1.html",
    },
  },
  {
    from: "2026-10-07",
    rate: 5.75,
    src: {
      t: "RBI Monetary Policy Statement, 7 Oct 2026: repo 5.50%, Bank Rate 5.75%",
      u: "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=63742",
    },
  },
  { from: "2026-12-04", rate: 6.25, src: SOURCES.bankRate },
];

const isoOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The Bank Rate in force on a date, or null before Aug 2026 (look it up on rbi.org.in). */
export function bankRateOn(date: Date | string): { from: string; rate: number; src: Source } | null {
  const key = typeof date === "string" ? date.slice(0, 10) : isoOf(date);
  let hit: (typeof BANK_RATES)[number] | null = null;
  for (const r of BANK_RATES) if (r.from <= key) hit = r;
  return hit;
}

/*
 * GeM rule (MoF OM, 3 Jul 2020): the buyer pays within 10 calendar days of CRAC.
 * The OM's own example: CRAC on day 1, payment on day 20 means 10 days of interest at 10/30 x 1% = 0.33%.
 * So the CRAC day counts as day 1 of the 10. daysSinceCrac is the difference in dates
 * (paid on day 20 with CRAC on day 1 gives 19), so the buyer is late after 9 elapsed days.
 * The 1% a month is penal interest that GeM keeps in its own account: it is NOT paid to the seller.
 */
export function gemClock(daysSinceCrac: number) {
  const d = whole(daysSinceCrac);
  const late = Math.max(0, d - 9);
  return { dueAfterDays: 9, late, daysLeft: Math.max(0, 9 - d), penalPct: late / 30, paidToSeller: false as const };
}

/* MSMED Act s.15: the agreed period cannot exceed 45 days. With no written agreement, s.2(b) sets 15 days. */
export function msmedDueDays(agreedDays: number | "" | null | undefined): number {
  if (!hasValue(agreedDays)) return 15;
  return Math.min(45, whole(agreedDays));
}

/*
 * MSMED Act s.16: compound interest with monthly rests at three times the RBI Bank Rate.
 * Convention used here (to confirm with a CA): a month is 30 days, and a part month is pro-rated.
 */
export function msmedInterest(amount: number, lateDays: number, bankRatePct: number): number {
  const P = Math.max(0, Number(amount) || 0);
  const late = whole(lateDays);
  const m = (3 * (Number(bankRatePct) || 0)) / 100 / 12;
  const full = Math.floor(late / 30);
  const rem = late % 30;
  return P * (Math.pow(1 + m, full) * (1 + (m * rem) / 30) - 1);
}

/*
 * The MSMED clock runs from acceptance, which s.2(a) defines as the DELIVERY day unless the buyer objected
 * in writing within 15 days. GeM's CRAC usually comes later, after inspection.
 * opts.cracLag: days from delivery to CRAC. opts.agreedFromCrac: the agreed days count from CRAC, as GeM's
 * 10-day term does; the 45-day cap still runs from delivery. Our reading of s.2(a) and s.15; confirm with a CA.
 */
export function msmedClock(
  amount: number,
  daysSinceCrac: number,
  agreedDays: number | "" | null | undefined,
  bankRatePct: number,
  opts?: { cracLag?: number; agreedFromCrac?: boolean }
) {
  const lag = whole(opts?.cracLag);
  const fromCrac = Boolean(opts?.agreedFromCrac) && hasValue(agreedDays);
  const due = fromCrac ? Math.min(45, lag + whole(agreedDays)) : msmedDueDays(agreedDays);
  const d = whole(daysSinceCrac) + lag;
  const late = Math.max(0, d - due);
  return {
    dueDays: due,
    sinceDelivery: d,
    cracLag: lag,
    late,
    daysLeft: Math.max(0, due - d),
    monthlyRate: (3 * (Number(bankRatePct) || 0)) / 100 / 12,
    interest: msmedInterest(amount, late, bankRatePct),
  };
}

export type CheckStatus = "ok" | "no" | "risk";
export type EnterpriseSize = "micro" | "small" | "medium";
export type Activity = "manufacturer" | "services" | "trader";

/* Can this seller claim MSMED interest at all? Three checks, each tied to a source. */
export function entitlement(input: { size?: EnterpriseSize; activity?: Activity; udyamBeforeOrder?: boolean }) {
  const before = Boolean(input.udyamBeforeOrder);
  const checks: { id: string; label: string; status: CheckStatus; why: string; src: Source }[] = [
    {
      id: "E1",
      label: "Micro or small enterprise",
      status: input.size === "medium" ? "no" : "ok",
      why:
        input.size === "medium"
          ? 'Only micro and small enterprises count as a "supplier" under s.2(n). A medium enterprise cannot claim MSMED interest.'
          : 'Micro and small enterprises count as a "supplier" under s.2(n).',
      src: SOURCES.msmed,
    },
    {
      id: "E2",
      label: "Manufacturer or service provider, not a trader",
      status: input.activity === "trader" ? "risk" : "ok",
      why:
        input.activity === "trader"
          ? "Retail and wholesale traders on Udyam get priority-sector lending benefits only. Check with a lawyer before claiming interest."
          : "Manufacturing and services enterprises get the full MSMED benefits.",
      src: SOURCES.traders,
    },
    {
      id: "E3",
      label: "Udyam registration dated before the order",
      status: before ? "ok" : "risk",
      why: before
        ? "Registered before the contract, which is what Silpi Industries requires."
        : "Registered after the contract: the Supreme Court has said this can bar the claim, and a larger bench is reviewing that. See a lawyer.",
      src: SOURCES.silpi,
    },
  ];
  const verdict: CheckStatus = checks.some((c) => c.status === "no")
    ? "no"
    : checks.some((c) => c.status === "risk")
    ? "risk"
    : "ok";
  return { verdict, checks };
}

export type BuyerKind = "dept" | "cpse" | "company";
export type LeverStatus = "now" | "ready" | "wait" | "na";
export interface Lever {
  id: string;
  label: string;
  status: LeverStatus;
  why: string;
  src: Source;
}

export interface LeverInput {
  buyer?: BuyerKind;
  /** Buyer's turnover is over Rs 250 crore (decides TReDS for a non-CPSE company). */
  big?: boolean;
  /** The seller is micro or small (E1 passes). */
  covered?: boolean;
  daysSinceAcceptance?: number;
  cracLag?: number;
  msmedLate?: boolean;
  done?: string[];
}

/* Which levers does the seller have against THIS buyer? It depends on who the buyer is. */
export function buyerLevers(input: LeverInput): Lever[] {
  const buyer = input.buyer;
  const company = buyer === "cpse" || buyer === "company";
  const covered = Boolean(input.covered);
  const d = whole(input.daysSinceAcceptance);
  const sinceDelivery = d + whole(input.cracLag);
  const gemLate = gemClock(d).late > 0;
  const msmedLate = Boolean(input.msmedLate);
  const L: Lever[] = [];
  L.push({
    id: "L1",
    label: 'GeM incident: "Delay in payment post CRAC generation"',
    status: gemLate ? "now" : "wait",
    why: "You raise it inside GeM against the buyer, and it goes on the buyer's GeM record. GeM's policy allows it from CRAC once that function is live; GeM-Ready suggests it after the 10-day deadline, when the payment is actually late.",
    src: SOURCES.gemIncident,
  });
  L.push({
    id: "L2",
    label: "MSME ODR portal claim (with MSMED interest)",
    status: !covered ? "na" : msmedLate ? "now" : "wait",
    why: covered
      ? "Free to file on odr.msme.gov.in, which replaced MSME Samadhaan for new cases from 15 Oct 2025. Interest keeps running until payment. But it is slow: by 10 Mar 2026 the portal had resolved 26 of 14,814 cases. Use the faster levers too."
      : "Only micro and small enterprises can file.",
    src: SOURCES.odr,
  });
  L.push({
    id: "L3",
    label: "Buyer must report the dues to MCA (Form MSME-1)",
    status: !company || !covered ? "na" : sinceDelivery > 45 ? "now" : "wait",
    why: company
      ? "A company buyer reports dues to micro and small enterprises pending over 45 days every half year. A polite mention in your reminder is legitimate."
      : "Applies to companies, not government departments.",
    src: SOURCES.msme1,
  });
  L.push({
    id: "L4",
    label: "Buyer's tax deduction is deferred (Income-tax s.43B(h), now s.37(2)(g))",
    status: !company || !covered ? "na" : msmedLate ? "now" : "wait",
    why: company
      ? "If a company pays you after the MSMED limit, it can deduct the expense only in the year it pays. Our reading; confirm with a CA."
      : "Affects buyers that claim business deductions, such as companies. Our reading: not a government department.",
    src: SOURCES.s43bh,
  });
  const tredsBuyer = buyer === "cpse" || (buyer === "company" && Boolean(input.big));
  L.push({
    id: "L5",
    label: "Get paid now: discount the invoice on TReDS",
    status: tredsBuyer ? "ready" : "na",
    why:
      buyer === "cpse"
        ? "Since 30 Jun 2026 every CPSE must settle invoices from MSMEs through TReDS. Best done when you raise the invoice: ask which TReDS platform the buyer uses, then you can take cash early at a discount."
        : tredsBuyer
        ? "This buyer should be on a TReDS platform, so you can sell the accepted invoice for cash now, at a discount."
        : "TReDS registration is mandatory only for CPSEs and companies with turnover over Rs 250 crore.",
    src: buyer === "cpse" ? SOURCES.tredsCpse : SOURCES.treds,
  });
  return L;
}

/*
 * The escalation ladder: every lever that applies to this buyer, fastest and cheapest first.
 * The formal claim (L2) comes last because it is slow. input.done lists step ids the seller has ticked.
 */
const LADDER_ORDER = ["R0", "L1", "L3", "L4", "L5", "L2"];
const SPEED: Record<string, string> = {
  R0: "Today, free",
  L1: "Inside GeM, free",
  L3: "Mentioned in your reminder",
  L4: "Mentioned in your reminder",
  L5: "Cash in days, at a discount",
  L2: "Free, but slow",
};
export function ladder(input: LeverInput) {
  const gemLate = gemClock(input.daysSinceAcceptance ?? 0).late > 0;
  const reminder: Lever = {
    id: "R0",
    label: "Send the polite reminder (draft below)",
    status: gemLate ? "now" : "wait",
    why: "The fastest, cheapest step. It cites the GeM 10-day rule and starts your written record.",
    src: SOURCES.gemOM,
  };
  const all = [reminder, ...buyerLevers(input)];
  const notForBuyer = all.filter((s) => s.status === "na").map((s) => s.id);
  const done = new Set(input.done ?? []);
  const steps = all
    .filter((s) => s.status !== "na")
    .sort((a, b) => LADDER_ORDER.indexOf(a.id) - LADDER_ORDER.indexOf(b.id))
    .map((s, i) => ({ ...s, step: i + 1, speed: SPEED[s.id], done: done.has(s.id) }));
  const next = steps.find((s) => s.status === "now" && !s.done);
  return { steps, next: next ? next.id : null, notForBuyer };
}

/* ---------- Dates ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
export const plusDays = (d: Date, n: number): Date => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
};
/** "2026-10-06" as a local date (no time-zone shift). */
export const parseISO = (iso: string): Date => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
export const toISO = isoOf;
/** Whole calendar days from a to b (b later gives a positive number). */
export const daysBetween = (a: Date, b: Date): number =>
  Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

/* ---------- Calendar file (RFC 5545) with a 9 am alert per deadline ---------- */

const icsEsc = (s: string) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const octets = (ch: string) => {
  const c = ch.codePointAt(0) ?? 0;
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
};
function fold(line: string): string {
  const out: string[] = [];
  let cur = "";
  let n = 0;
  for (const ch of line) {
    const b = octets(ch);
    if (n + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      n = 0;
    }
    cur += ch;
    n += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export interface CalEvent {
  uid: string;
  date: Date;
  title: string;
  note: string;
}

export function paymentEvents(input: { acceptedOn: Date; agreedDays: number | "" | null; contract?: string; cracLag?: number }): CalEvent[] {
  const acc = input.acceptedOn;
  const ref = input.contract || "contract";
  const due = msmedDueDays(input.agreedDays) - whole(input.cracLag); // the MSMED limit counts from delivery, before CRAC
  const g = plusDays(acc, 9);
  return [
    {
      uid: `gemready-${ref}-gem-due`,
      date: g,
      title: `GeM: payment due today for ${ref} (10-day rule)`,
      note: "The buyer must pay within 10 days of CRAC (Ministry of Finance OM F.6/18/2019-PPD, 3 Jul 2020). Nothing to do yet.",
    },
    {
      uid: `gemready-${ref}-gem-late`,
      date: plusDays(g, 1),
      title: `If unpaid: remind the buyer or raise a GeM incident (${ref})`,
      note: 'Send the polite reminder from GeM-Ready, or raise a "Delay in payment post CRAC generation" incident on GeM. You send it; GeM-Ready never contacts the buyer.',
    },
    {
      uid: `gemready-${ref}-msmed`,
      date: plusDays(acc, due + 1),
      title: `If unpaid: MSMED interest has started (${ref})`,
      note: `Compound interest at 3 x RBI Bank Rate runs from today (MSMED Act s.16; limit ${msmedDueDays(input.agreedDays)} days from delivery). Check your claim in GeM-Ready, then file on odr.msme.gov.in yourself.`,
    },
  ];
}

export function ics(events: CalEvent[], stamp?: Date): string {
  const t = stamp ?? new Date(0);
  const dtstamp =
    t.getUTCFullYear() + pad(t.getUTCMonth() + 1) + pad(t.getUTCDate()) + "T" + pad(t.getUTCHours()) + pad(t.getUTCMinutes()) + pad(t.getUTCSeconds()) + "Z";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GeM-Ready//Payment guard//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + e.uid + "@gem-ready",
      "DTSTAMP:" + dtstamp,
      "DTSTART;VALUE=DATE:" + ymd(e.date),
      "DTEND;VALUE=DATE:" + ymd(plusDays(e.date, 1)),
      "SUMMARY:" + icsEsc(e.title),
      "DESCRIPTION:" + icsEsc(e.note),
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:PT9H",
      "DESCRIPTION:" + icsEsc(e.title),
      "END:VALARM",
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/* ---------- One order, start to finish ---------- */

export interface PaymentOrder {
  id: string;
  /** The bid this order was won from (a TenderSpec id), if known. */
  tenderId?: string;
  /** The day the buyer paid (YYYY-MM-DD). Both clocks stop here. */
  paidOn?: string;
  contract: string;
  invoice: string;
  item: string;
  amountInr: number;
  orderedOn: string; // YYYY-MM-DD
  deliveredOn: string;
  cracOn: string;
  invoiceOn: string;
  /** Days agreed in writing for payment; "" if nothing was agreed. */
  agreedDays: number | "";
  buyer: BuyerKind;
  buyerName: string;
  big: boolean;
  /** Ladder steps the seller has ticked. */
  done: string[];
  /** Bank Rate to use; null means the RBI rate in force on the day interest starts. */
  bankRateOverride: number | null;
  /** True for the made-up sample order. */
  sample?: boolean;
}

export const inr = (n: number): string =>
  "₹" + Math.round(n).toLocaleString("en-IN");
const longDate = (d: Date) =>
  d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Everything the payment screen shows, worked out from the order, the seller's Udyam and today's date. */
export function evaluateOrder(
  o: PaymentOrder,
  seller: { size?: EnterpriseSize; activity?: Activity; udyamRegisteredOn?: string | null; udyamNumber?: string; name: string },
  today: Date
) {
  const deliv = parseISO(o.deliveredOn);
  const crac = parseISO(o.cracOn);
  // Once paid, the clocks stop on the payment day: interest is owed up to then, not beyond.
  const paid = o.paidOn ? parseISO(o.paidOn) : null;
  const asOf = paid ?? today;
  const cracLag = Math.max(0, daysBetween(deliv, crac));
  const sinceCrac = Math.max(0, daysBetween(crac, asOf));
  const g = gemClock(sinceCrac);
  const due0 = msmedDueDays(o.agreedDays);
  const msmedLimit = plusDays(deliv, due0);
  const rateHit = bankRateOn(plusDays(msmedLimit, 1)) ?? BANK_RATES[BANK_RATES.length - 1];
  const bankRate = o.bankRateOverride ?? rateHit.rate;
  const m = msmedClock(o.amountInr, sinceCrac, o.agreedDays, bankRate, { cracLag });
  const udyamBeforeOrder = seller.udyamRegisteredOn ? seller.udyamRegisteredOn <= o.orderedOn : false;
  const ent = entitlement({ size: seller.size, activity: seller.activity, udyamBeforeOrder });
  const claim = ent.verdict !== "no";
  // GeM's own 10-day term, read as the agreed date: the earlier of the two readings (shown when it differs).
  const alt = msmedClock(o.amountInr, sinceCrac, 10, bankRate, { cracLag, agreedFromCrac: true });
  const lad = paid && !(claim && m.late)
    ? { steps: [], next: null, notForBuyer: [] as string[] }
    : ladder({
    buyer: o.buyer,
    big: o.big,
    covered: claim,
    daysSinceAcceptance: sinceCrac,
    cracLag,
    msmedLate: m.late > 0,
    done: o.done,
  });
  const gemDue = plusDays(crac, g.dueAfterDays);
  const events = paymentEvents({ acceptedOn: crac, agreedDays: o.agreedDays, contract: o.contract, cracLag });

  type Row = { date: Date; text: string; state: "done" | "soon" | "late" | "next" };
  const rows: Row[] = [
    { date: parseISO(o.orderedOn), text: `Order placed on GeM (${o.contract}${o.item ? `, ${o.item}` : ""})`, state: "done" },
    { date: deliv, text: "Goods delivered: the MSMED clock starts here (s.2(a))", state: "done" },
    { date: crac, text: "Goods accepted: CRAC issued", state: "done" },
    { date: parseISO(o.invoiceOn), text: `Invoice ${o.invoice} uploaded on GeM`, state: "done" },
    { date: gemDue, text: "GeM clock: the buyer pays within 10 days of CRAC (MoF OM, 3 Jul 2020)", state: g.late ? "late" : "soon" },
  ];
  if (g.late) rows.push({ date: plusDays(gemDue, 1), text: 'GeM penalty starts: 1% a month, kept by GeM, not paid to you. You can raise a "Delay in payment post CRAC generation" incident on GeM', state: "late" });
  rows.push({
    date: plusDays(deliv, m.dueDays),
    text: `MSMED clock: payment limit, ${m.dueDays} days after delivery${o.agreedDays === "" ? " (nothing agreed in writing, so 15 days)" : ""}`,
    state: m.late ? "late" : "soon",
  });
  if (m.late && claim) rows.push({ date: plusDays(deliv, m.dueDays + 1), text: "Your MSMED interest starts: compound, monthly rests, 3 × RBI Bank Rate", state: "late" });
  if (paid) rows.push({ date: paid, text: "Buyer paid: both clocks stop here", state: "done" });
  else if (g.late) rows.push({ date: today, text: m.late && claim ? "Today: send the reminder. If still unpaid, file on the MSME ODR portal yourself" : "Today: send the polite reminder, or raise the GeM incident", state: "next" });
  rows.sort((a, b) => a.date.getTime() - b.date.getTime());

  const headline = paid
    ? `Paid on ${longDate(paid)}, ${sinceCrac} days after CRAC.${
        g.late ? ` That was ${g.late} days past GeM's 10-day rule.` : " On time under GeM's 10-day rule."
      }${claim && m.late ? ` MSMED interest owed for the ${m.late} late days: about ${inr(m.interest)}. You can still claim it on the MSME ODR portal.` : ""}`
    : !g.late
    ? `Payment is not due yet. GeM's 10-day rule has ${g.daysLeft} day${g.daysLeft === 1 ? "" : "s"} left. Nothing to do.`
    : !claim
    ? "Payment is late, but a medium enterprise cannot claim MSMED interest. Send the reminder and raise a payment-delay incident on GeM."
    : !m.late
    ? `The buyer is ${g.late} days past GeM's 10-day rule. Send a polite reminder, or raise a payment-delay incident on GeM. Your MSMED interest starts in ${m.daysLeft} days.`
    : `Payment is ${m.late} days past the MSMED limit. About ${inr(m.interest)} of interest is building up for you. Send the reminder; if it is still unpaid, file on the MSME ODR portal.`;

  const full = Math.floor(m.late / 30);
  const rem = m.late % 30;
  const calc = !claim
    ? "No MSMED interest: medium enterprises are not covered by Chapter V of the Act."
    : m.late
    ? `${inr(o.amountInr)} × [(1 + ${(m.monthlyRate * 100).toFixed(3)}%)^${full} full month${full === 1 ? "" : "s"} × (1 + ${rem}/30 × ${(m.monthlyRate * 100).toFixed(3)}%) − 1] = ${inr(m.interest)}. Monthly rate = 3 × ${bankRate}% ÷ 12. Interest runs from the day after the MSMED limit (s.16). Courts have not settled which date's Bank Rate applies. Estimate only: check with your CA.`
    : "No MSMED interest yet: the payment limit has not passed.";

  const msLine =
    claim && m.late
      ? `\n\nAs a registered micro/small enterprise (Udyam: ${seller.udyamNumber ?? "your Udyam number"}), we also note that under Sections 15 and 16 of the MSMED Act, 2006, payment after ${longDate(plusDays(deliv, m.dueDays))} carries compound interest at three times the RBI Bank Rate.`
      : "";
  const coLine =
    claim && o.buyer !== "dept" && m.sinceDelivery > 45
      ? "\n\nWe would also respectfully note that companies report dues to micro and small enterprises pending beyond 45 days in the half-yearly Form MSME-1 (Ministry of Corporate Affairs order of 22 January 2019), and that under Section 43B(h) of the Income-tax Act, 1961, and its successor provision in the Income-tax Act, 2025, such payments are deductible only in the year in which they are paid."
      : "";
  const reminder = paid
    ? claim && m.late
      ? `Subject: Interest on delayed payment, GeM contract ${o.contract} (invoice ${o.invoice})

Dear Sir/Madam,

Thank you for the payment of ${inr(o.amountInr)} received on ${longDate(paid)} against GeM contract ${o.contract}. The goods were delivered on ${longDate(deliv)} and accepted on ${longDate(crac)}. The payment was made ${m.late} days after the limit under Section 15 of the MSMED Act, 2006.

As a registered micro/small enterprise (Udyam: ${seller.udyamNumber ?? "your Udyam number"}), we request the interest due under Section 16 of the Act (compound, monthly rests, three times the RBI Bank Rate), which we estimate at ${inr(m.interest)}.

Regards,
${seller.name}`
      : "Paid, and nothing more to ask for."
    : g.late
    ? `Subject: Payment for GeM contract ${o.contract} (invoice ${o.invoice})\n\nDear Sir/Madam,\n\nWe supplied ${o.item || "the goods"} against GeM contract ${o.contract}. The goods were delivered on ${longDate(deliv)} and accepted on ${longDate(crac)} (CRAC issued), and our invoice ${o.invoice} for ${inr(o.amountInr)} was uploaded on ${longDate(parseISO(o.invoiceOn))}.\n\nUnder GeM's terms, payment is due within 10 days of CRAC (Ministry of Finance OM No. F.6/18/2019-PPD, 3 July 2020), that is by ${longDate(gemDue)}. It is now ${g.late} days overdue.${msLine}${coLine}\n\nWe request you to release the payment at the earliest.\n\nRegards,\n${seller.name}`
    : "Nothing to send yet: the payment is not due.";
  const BUYER: Record<BuyerKind, string> = { dept: "Government department", cpse: "Central PSU", company: "Company (state PSU or private)" };
  const odrSummary = !claim
    ? 'The MSME ODR portal is only for micro and small enterprises. Raise a "Delay in payment post CRAC generation" incident on GeM instead.'
    : `Buyer: ${o.buyerName || "(buyer name)"} (${BUYER[o.buyer]})\nContract: ${o.contract || "(contract number)"}, placed ${longDate(parseISO(o.orderedOn))}\nInvoice: ${o.invoice || "(invoice number)"}, ${o.amountInr ? inr(o.amountInr) : "(amount)"}, uploaded ${longDate(parseISO(o.invoiceOn))}\nGoods delivered: ${longDate(deliv)}\nGoods accepted (CRAC): ${longDate(crac)}\nMSMED payment limit: ${longDate(plusDays(deliv, m.dueDays))} (${m.dueDays} days from delivery)\nDays past the limit: ${m.late}\nInterest estimate: ${inr(m.interest)} (3 × ${bankRate}% Bank Rate, monthly rests; check with your CA)\nUdyam: ${seller.udyamNumber ?? "-"} (${seller.size ?? "size not read"}, ${seller.activity ?? "activity not read"}, ${udyamBeforeOrder ? "registered before the order" : "registered after the order, or date unknown"})\nChecks: ${ent.checks.map((c) => `${c.id} ${c.status}`).join(", ")}\n\nFile it yourself at odr.msme.gov.in.`;

  return {
    cracLag,
    sinceCrac,
    gem: g,
    gemDue,
    msmed: m,
    bankRate,
    bankRateSource: o.bankRateOverride == null ? rateHit.src : null,
    entitlement: ent,
    claim,
    alt: claim && m.dueDays > alt.dueDays ? alt : null,
    ladder: lad,
    rows,
    headline,
    calc,
    reminder,
    odrSummary,
    events,
  };
}

/* ---------- After you win: the costs and rights a bid sets ---------- */

export interface AfterWinItem {
  label: string;
  value: string;
  why: string;
}

/** What this bid costs or offers after an award, read from the bid itself. orderValueInr is optional. */
export function afterWin(t: TenderSpec, orderValueInr?: number): AfterWinItem[] {
  const out: AfterWinItem[] = [];
  if (t.epbg_pct !== undefined) {
    if (t.epbg_pct === 0) {
      out.push({ label: "Performance security (ePBG)", value: "Not required", why: "The bid says no ePBG, so no cash or bank limit is tied up after the award." });
    } else {
      const amt = orderValueInr ? (orderValueInr * t.epbg_pct) / 100 : null;
      out.push({
        label: "Performance security (ePBG)",
        value: `${t.epbg_pct}% of the order value${t.epbg_months ? `, held for ${t.epbg_months} months` : ""}`,
        why: `${amt ? `On a ${inr(orderValueInr!)} order that is ${inr(amt)}, ` : "This is "}tied up as a bank guarantee after the award${
          t.epbg_months ? `, for about ${Math.round((t.epbg_months / 12) * 10) / 10} years` : ""
        }. Check your bank limit before you bid.`,
      });
    }
  }
  const pref = (name: string, p: TenderSpec["mse_purchase_preference"], who: string) => {
    if (!p) return;
    out.push({
      label: `${name} purchase preference`,
      value: `${p.l1_plus_pct !== null ? `Within L1+${p.l1_plus_pct}%` : "Yes"}${p.max_qty_pct !== null ? `, up to ${p.max_qty_pct}% of quantity` : ""} (p.${p.page})`,
      why: `If you are not the lowest price but ${who} within that margin, you can be offered the chance to match L1. GeM-Ready never sets your price.`,
    });
  };
  pref("MSE", t.mse_purchase_preference, "an MSE manufacturer and");
  pref("Make in India", t.mii_purchase_preference, "a Class-I local supplier and");
  const term = t.atc_review?.paymentTerm;
  if (term) {
    // The buyer wrote its own payment term into the ATC, which GeM's GTC allows ("unless otherwise specified in STC / ATC").
    out.push({
      label: "Getting paid",
      value: `${term.days} days, set by the buyer's ATC (p.${term.page})`,
      why: `The ATC says: "${term.quote}" GeM's usual 10 days from CRAC gives way to this.${
        term.days > 45
          ? " For a micro or small enterprise that qualifies (Udyam dated before the order), the MSMED Act caps a written term at 45 days from acceptance, so interest at 3 x the RBI Bank Rate can run from day 46 whatever the ATC says (s.15 and s.16)."
          : ""
      } After you deliver, GeM-Ready counts both clocks for you.`,
    });
  } else {
    out.push({
      label: "Getting paid",
      value: "10 days from CRAC",
      why: "GeM's terms: the buyer pays within 10 days of CRAC and bill upload. After you deliver, GeM-Ready counts both the GeM clock and the MSMED clock for you.",
    });
  }
  return out;
}

/** A made-up sample order whose dates move with today, so the screen always shows a live, late payment. */
/** A new, empty order: today's dates, ready to be typed over. */
export function newOrder(today: Date, from?: TenderSpec): PaymentOrder {
  const iso = toISO(today);
  return {
    id: `order-${today.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    tenderId: from?.id,
    contract: "",
    invoice: "",
    item: from && from.source === "pdf" ? from.title : "",
    amountInr: 0,
    orderedOn: iso,
    deliveredOn: iso,
    cracOn: iso,
    invoiceOn: iso,
    // A payment term in the buyer's ATC is the term agreed in writing (the MSMED clock caps it at 45 days).
    agreedDays: from?.atc_review?.paymentTerm?.days ?? "",
    buyer: "dept",
    buyerName: from && from.source === "pdf" ? from.buyer_name : "",
    big: false,
    done: [],
    bankRateOverride: null,
  };
}

export function sampleOrder(today: Date): PaymentOrder {
  const crac = plusDays(today, -60);
  const deliv = plusDays(crac, -8);
  return {
    id: "sample",
    contract: "GEMC-SAMPLE-0097",
    invoice: "INV-0418",
    item: "400 CNC-machined brackets",
    amountInr: 1240000,
    orderedOn: toISO(plusDays(deliv, -27)),
    deliveredOn: toISO(deliv),
    cracOn: toISO(crac),
    invoiceOn: toISO(plusDays(crac, 1)),
    agreedDays: 45,
    buyer: "cpse",
    buyerName: "Sample Central PSU (made up)",
    big: true,
    done: [],
    bankRateOverride: null,
    sample: true,
  };
}
