/*
 * Reads the text of a GeM bid PDF (one string per page) and finds the eligibility
 * requirements, each with the page it was found on and the sentence it came from.
 *
 * Plain pattern matching, no AI: every value can be traced back to a quote on a page.
 * When a value is not found it is reported as missing. It is never guessed. The rules
 * engine then shows that check as VERIFY so the seller reads the page themselves.
 *
 * Self-contained on purpose (type-only imports) so `node --test` can run it directly.
 */
import type {
  DocType,
  TenderClauseRef,
  TenderFieldKey,
  TenderSpec,
} from "./types";
import { reviewAtc } from "./atcReview.ts";
import { readAtcRequirements } from "./atcRequirements.ts";

export interface Hit<T> {
  value: T;
  page: number; // 1-based
  quote: string;
  index: number; // character offset on the page
}

export type DeclId = "bid_security" | "non_blacklisting" | "mii_declaration";

export interface TenderExtraction {
  pageCount: number;
  textChars: number;
  /** false when the PDF has (almost) no text layer, e.g. a scan. */
  readable: boolean;
  /** First page of the buyer's Additional Terms & Conditions, if marked. */
  atcStartPage: number | null;
  bidNumber?: Hit<string>;
  bidDate?: Hit<string>;
  bidEndDate?: Hit<string>;
  validityDays?: Hit<number>;
  title?: Hit<string>;
  organisation?: Hit<string>;
  office?: Hit<string>;
  ministry?: Hit<string>;
  estimatedValueLakhs?: Hit<number>;
  emdInr?: Hit<number>;
  emdOemOnly?: Hit<boolean>;
  minTurnoverLakhs?: Hit<number>;
  mentionsTurnover: boolean;
  mseRelaxationPct?: Hit<number>;
  mseExemption?: Hit<boolean>;
  /** "Do you want to show documents uploaded by bidders to all bidders participated in bid?" Yes means documents
   *  sent with a clarification or representation are also shown to the other bidders. */
  docsShownToBidders?: Hit<boolean>;
  minExperienceYears?: Hit<number>;
  mentionsExperience: boolean;
  pastPerformancePct?: Hit<number>;
  minOrderLakhs?: Hit<number>;
  mentionsOrderValue: boolean;
  identity?: Hit<boolean>;
  udyam?: Hit<boolean>;
  iso9001?: Hit<boolean>;
  isoWindow?: Hit<boolean>;
  udin?: Hit<boolean>;
  nicCodes?: Hit<string[]>;
  declarations: { id: DeclId; label: string; page: number; quote: string; index: number }[];
  packetSequence?: Hit<string[]>;
  maxPacketMb?: Hit<number>;
  /** True for the standard GeM bid document layout (bilingual "Bid Details" table). */
  gemFormat: boolean;
  /** GeM's own "Document required from seller" list. */
  docsRequired?: Hit<string[]>;
  oemTurnoverLakhs?: Hit<number>;
  /** Performance security after winning: percent of order value, and months it is held. */
  epbgPct?: Hit<number>;
  epbgMonths?: Hit<number>;
  /** L1+X% purchase preference and the share of quantity it covers. */
  msePreference?: Hit<{ l1PlusPct: number | null; maxQtyPct: number | null }>;
  miiPreference?: Hit<{ l1PlusPct: number | null; maxQtyPct: number | null }>;
  bidType?: Hit<string>;
  /** Past orders as a share of the estimated bid value: one order of X%, or two of Y% each, or three of Z% each. */
  pastOrderPct?: Hit<{ single: number; two: number | null; three: number | null }>;
}

/* ------------------------------------------------------------------ */
/* Small parsing helpers                                                */
/* ------------------------------------------------------------------ */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const DATE_SRC =
  String.raw`(\d{1,2})[-/. ](\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/., ]+(\d{4})|(\d{4})-(\d{2})-(\d{2})`;

const pad = (n: number) => String(n).padStart(2, "0");

/** First date in the text, as YYYY-MM-DD. Day-first, as Indian documents write it. */
export function firstDate(text: string): { iso: string; index: number; length: number } | null {
  const re = new RegExp(DATE_SRC, "i");
  const m = re.exec(text);
  if (!m) return null;
  let y: number, mo: number, d: number;
  if (m[4]) {
    y = +m[4]; mo = +m[5]; d = +m[6];
  } else {
    d = +m[1];
    const monRaw = m[2].toLowerCase();
    mo = /^\d+$/.test(monRaw) ? +monRaw : MONTHS[monRaw.slice(0, 3)];
    y = +m[3];
  }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  return { iso: `${y}-${pad(mo)}-${pad(d)}`, index: m.index, length: m[0].length };
}

const AMOUNT_SRC =
  String.raw`(?:INR|Rs\.?|₹)?\s*(\d[\d,]*(?:\.\d+)?)\s*(lakh\s*\(s\)|lakhs?|lacs?|crores?|cr\b)?`;

/** Parses "INR 24.00 Lakhs", "24 Lakh (s)", "Rs. 48,50,000", "1.2 Crore" into lakhs. */
export function parseAmount(raw: string, unit?: string): { lakhs: number; hasUnit: boolean } | null {
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const u = (unit ?? "").toLowerCase();
  if (u.startsWith("cr")) return { lakhs: n * 100, hasUnit: true };
  if (u.startsWith("lakh") || u.startsWith("lac")) return { lakhs: n, hasUnit: true };
  return { lakhs: n / 100000, hasUnit: false };
}

/** First amount in the window. With requireUnit, only amounts written in lakh/crore count. */
function firstAmount(
  windowText: string,
  opts: { requireUnit?: boolean; minRupees?: number } = {}
): { lakhs: number; index: number } | null {
  const re = new RegExp(AMOUNT_SRC, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(windowText))) {
    if (!m[1]) continue;
    const a = parseAmount(m[1], m[2]);
    if (!a) continue;
    if (opts.requireUnit && !a.hasUnit) continue;
    if (!a.hasUnit && opts.minRupees && a.lakhs * 100000 < opts.minRupees) continue;
    return { lakhs: Math.round(a.lakhs * 100) / 100, index: m.index };
  }
  return null;
}

const NOT_BOUNDARY_WORDS = /(?:^|\s)(rs|cl|no|nos|sr|dr|mr|ms|pvt|ltd|co|inr|viz|i\.e|e\.g|m\/s|st)$/i;

/** The sentence around [start, end) on the page, trimmed to about 280 characters. */
function quoteAt(pageText: string, start: number, end: number): string {
  const isBoundary = (i: number) => {
    const ch = pageText[i];
    if (ch === "|" || ch === "•") return true;
    if (ch === "." && /\s/.test(pageText[i + 1] ?? " ") && /[A-Z(]/.test(pageText.slice(i + 1).trimStart()[0] ?? "")) {
      return !NOT_BOUNDARY_WORDS.test(pageText.slice(Math.max(0, i - 6), i));
    }
    return false;
  };
  let s = start;
  while (s > 0 && start - s < 180 && !isBoundary(s - 1)) s--;
  let e = end;
  while (e < pageText.length && e - end < 220 && !isBoundary(e)) e++;
  if (pageText[e] === ".") e++;
  // When a length limit (not a sentence end) stopped us, don't cut a word in half.
  if (s > 0 && !isBoundary(s - 1)) {
    const ws = pageText.slice(s, start).search(/\s/);
    if (ws >= 0) s += ws + 1;
  }
  if (e < pageText.length && pageText[e - 1] !== "." && !isBoundary(e)) {
    const ws = pageText.slice(end, e).lastIndexOf(" ");
    if (ws >= 0) e = end + ws;
  }
  return pageText.slice(s, e).replace(/\s+/g, " ").trim();
}

/**
 * GeM bid PDFs are bilingual and their Hindi comes out of the PDF garbled (doubled words,
 * stray marks). For display, keep the English words and drop the noise.
 */
export function cleanQuote(q: string): string {
  const tokens = q.replace(/[\u0900-\u097F\u200c\u200d]+/g, " ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const raw of tokens) {
    const t = raw.replace(/^\/+/, "");
    if (!t) continue;
    if (!/[A-Za-z0-9₹&]/.test(t)) continue; // punctuation-only noise
    if (t.length === 1 && !/[0-9&]/.test(t)) continue; // stray single letters
    if (out[out.length - 1] === t && !/^\d/.test(t)) continue; // doubled words
    out.push(t);
  }
  return out.join(" ").replace(/\s+([,.;:)])/g, "$1").trim();
}

const DEVANAGARI = /[\u0900-\u097F]/;

interface Scan {
  page: number; // 0-based
  index: number;
  match: RegExpExecArray;
}

function scanAll(flat: string[], src: RegExp): Scan[] {
  const out: Scan[] = [];
  flat.forEach((text, page) => {
    const re = new RegExp(src.source, src.flags.includes("g") ? src.flags : src.flags + "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      out.push({ page, index: m.index, match: m });
      if (m[0].length === 0) re.lastIndex++;
    }
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Main extraction                                                      */
/* ------------------------------------------------------------------ */

export function extractTender(pages: string[]): TenderExtraction {
  // Same length as the originals, so an index on `flat` is an index on `pages`.
  const flat = pages.map((p) => p.replace(/[\r\n\t\f\v]/g, " "));
  const textChars = flat.reduce((a, p) => a + p.replace(/\s/g, "").length, 0);

  const bilingual = pages.map((p) => DEVANAGARI.test(p));
  /** On bilingual GeM pages the quote is the label through its value (to the end of that line). */
  const quoteFor = (page: number, start: number, end: number): string => {
    if (!bilingual[page]) return quoteAt(pages[page], start, end);
    let e = Math.max(start, end - 1);
    while (e < pages[page].length && /\s/.test(pages[page][e])) e++;
    const nl = pages[page].indexOf("\n", e);
    const stop = nl !== -1 && nl - e < 60 ? nl : Math.max(end, e);
    const tight = cleanQuote(pages[page].slice(start, stop));
    return tight.length >= 12 ? tight : cleanQuote(quoteAt(pages[page], start, end));
  };
  const hit = <T,>(s: Scan, value: T, end?: number): Hit<T> => ({
    value,
    page: s.page + 1,
    index: s.index,
    quote: quoteFor(s.page, s.index, end ?? s.index + s.match[0].length),
  });

  const atcScan = scanAll(flat, /buyer\s+added|additional\s+terms\s+(?:and|&)\s+conditions|bid\s+specific\s+(?:additional|atc)/i);
  const atcStartPage = atcScan.length ? atcScan[0].page + 1 : null;
  const onAtc = (page1: number) => atcStartPage !== null && page1 >= atcStartPage;
  const preferAtc = <T extends { page: number }>(items: T[]): T | undefined =>
    items.find((i) => onAtc(i.page)) ?? items[0];

  /** Value found within `windowLen` characters after any match of `label`. */
  function afterLabel<T>(
    label: RegExp,
    read: (windowText: string) => { value: T; offset: number; length: number } | null,
    windowLen = 300
  ): Hit<T> | undefined {
    for (const s of scanAll(flat, label)) {
      const from = s.index + s.match[0].length;
      const w = flat[s.page].slice(from, from + windowLen);
      const r = read(w);
      if (r) return hit(s, r.value, from + r.offset + r.length);
    }
    return undefined;
  }

  const all = flat.join(" ");
  const gemFormat = /bid\s+end\s+date\s*\/\s*time/i.test(all) && /bid\s+details/i.test(all);
  // In the GeM layout every criterion the buyer sets is a labelled field, and the standard
  // terms mention turnover and experience in general. So there, only the labelled fields and
  // the buyer's own ATC pages count as "the bid asks for it".
  const atcAll = atcStartPage ? flat.slice(atcStartPage - 1).join(" ") : "";
  // GeM ends every bid with a standard disclaimer listing banned ATC practices ("seeking experience
  // from specific organization...", "seeking EMD..."). It is not the buyer asking for anything.
  const disclaimerAt = atcAll.search(/the\s+additional\s+terms\s+and\s+conditions\s+have\s+been\s+incorporated\s+by\s+the\s+buyer|\bdisclaimer\b/i);
  const atcText = disclaimerAt >= 0 ? atcAll.slice(0, disclaimerAt) : atcAll;
  const scope = gemFormat ? atcText : all;
  const ex: TenderExtraction = {
    pageCount: pages.length,
    textChars,
    readable: textChars >= 200,
    atcStartPage,
    declarations: [],
    gemFormat,
    mentionsTurnover:
      (gemFormat && /minimum\s+average\s+annual\s+turnover|OEM\s+average\s+turnover/i.test(all)) || /turnover/i.test(scope),
    mentionsExperience:
      (gemFormat && /years\s+of\s+past\s+experience\s+required|past\s+performance\s+\d/i.test(all)) ||
      /experience|regularly\s+manufactured|past\s+performance/i.test(scope),
    mentionsOrderValue: /\border\b[^.]{0,120}?(?:value|lakh|INR|Rs\.?|₹)/i.test(scope),
  };

  // Bid number, e.g. GEM/2026/B/5489210
  const bn = scanAll(flat, /GEM\/\d{4}\/[BR]\/\d{5,9}/i)[0];
  if (bn) ex.bidNumber = hit(bn, bn.match[0].toUpperCase());

  // Dates
  const readDate = (w: string) => {
    const d = firstDate(w);
    return d ? { value: d.iso, offset: d.index, length: d.length } : null;
  };
  ex.bidEndDate =
    afterLabel(/bid\s+end\s+date(?:\s*\/\s*time)?|bid\s+closing\s+date|last\s+date\s+(?:and\s+time\s+)?(?:of|for)\s+(?:bid\s+)?submission/i, readDate, 120);
  ex.bidDate = afterLabel(/\bdated\b|bid\s+date\b/i, readDate, 60);

  // Bid offer validity in days
  ex.validityDays = afterLabel(/bid\s+(?:offer\s+)?validity/i, (w) => {
    const m = /(\d{1,3})\s*(?:\((?!days)[a-z]+\)\s*)?\(?\s*days?/i.exec(w);
    return m ? { value: +m[1], offset: m.index, length: m[0].length } : null;
  }, 160);

  // Item / title, buyer
  const readName = (w: string) => {
    const m = /^[^A-Za-z]{0,80}?([A-Z][A-Za-z0-9&().,'’\/\- ]{2,140}?)(?=\s{2,}|\s*\||\s+[\u0900-\u097F%\/]|\s+(?:Quantity|Total Quantity|Estimated|Office|Department|Organi[sz]ation|Ministry|Bid End|Buyer|Dated)\b|$)/.exec(w);
    if (!m) return null;
    const v = m[1].replace(/[\s,]+$/, "").trim();
    return v.length >= 3 ? { value: v, offset: m.index + m[0].indexOf(m[1]), length: m[1].length } : null;
  };
  ex.title = afterLabel(/item\s+category|items?\s+description|bid\s+for\b/i, readName, 220);
  ex.organisation = afterLabel(/organi[sz]ation(?:\s+name)?\s*[:\/]|organi[sz]ation\s+name\b|\bbuyer\s*:/i, readName, 200);
  ex.office = afterLabel(/office(?:\s+name)?\s*[:\/]/i, readName, 220);
  ex.ministry = afterLabel(/ministry\s*\/\s*state(?:\s+name)?/i, readName, 200);

  // Money
  ex.estimatedValueLakhs = afterLabel(/estimated\s+(?:bid\s+)?value/i, (w) => {
    const a = firstAmount(w, { minRupees: 1000 });
    return a ? { value: a.lakhs, offset: a.index, length: 1 } : null;
  }, 120);

  const emdRequiredNo =
    scanAll(flat, /EMD\s+(?:required|detail)[^A-Za-z]{0,40}\bno\b/i)[0] ??
    scanAll(flat, /EMD\s+Detail(?:(?!ePBG|EMD\s+Amount)[\s\S]){0,80}?\bRequired\s*[:\/]?\s*No\b/i)[0];
  if (emdRequiredNo) {
    ex.emdInr = hit(emdRequiredNo, 0);
  } else {
    ex.emdInr = afterLabel(/EMD\s+amount/i, (w) => {
      const a = firstAmount(w, { minRupees: 1 });
      return a ? { value: Math.round(a.lakhs * 100000), offset: a.index, length: 1 } : null;
    }, 120);
  }

  // MSE EMD exemption limited to manufacturers / OEMs (traders excluded)
  const oemOnly = scanAll(
    flat,
    /traders?\b[^.]{0,140}?(?:not\s+(?:be\s+)?eligible|excluded)|only\s+(?:the\s+)?(?:manufacturers|OEMs?)\b[^.]{0,140}?(?:EMD|exempt)|(?:EMD|exemption)[^.]{0,140}?\bonly\s+(?:to\s+|for\s+)?(?:manufacturers|OEMs?)|\bOEM\s+(?:manufacturers?\s+)?exempt/i
  );
  const aboutEmd = (s: Scan) => /EMD|earnest|exempt/i.test(flat[s.page].slice(Math.max(0, s.index - 300), s.index + s.match[0].length + 60));
  const oemPick = preferAtc(oemOnly.filter(aboutEmd).map((s) => ({ s, page: s.page + 1 })));
  if (oemPick) ex.emdOemOnly = hit(oemPick.s, true);

  // Turnover
  ex.minTurnoverLakhs = afterLabel(
    /minimum\s+average\s+annual\s+(?:financial\s+)?turnover(?:\s+of\s+the\s+bidder)?/i,
    (w) => {
      const a = firstAmount(w, { requireUnit: true }) ?? firstAmount(w, { minRupees: 10000 });
      return a ? { value: a.lakhs, offset: a.index, length: 1 } : null;
    },
    320
  );
  const relax = scanAll(flat, /relax(?:ed|ation)[^.%]{0,60}?(\d{1,3})\s*%|(\d{1,3})\s*%\s*(?:MSE\s+)?relaxation/i)
    .find((s) => /\bMSE|micro|small/i.test(flat[s.page].slice(Math.max(0, s.index - 120), s.index + 200)));
  if (relax) ex.mseRelaxationPct = hit(relax, +(relax.match[1] ?? relax.match[2]));

  const mseEx = scanAll(flat, /MSE\s+(?:exemption|relaxation)\s+for\s+years\s+of\s+experience\s+and\s+turnover[^A-Za-z]{0,160}?\b(yes|no)\b/i)[0];
  if (mseEx) ex.mseExemption = hit(mseEx, mseEx.match[1].toLowerCase() === "yes");

  const shown = scanAll(flat, /show\s+documents\s+uploaded\s+by\s+bidders\s+to\s+all\s+bidders[^A-Za-z]{0,40}(?:participated\s+in\s+(?:the\s+)?bid\s*\??)?[^A-Za-z]{0,40}\b(yes|no)\b/i)[0];
  if (shown) ex.docsShownToBidders = hit(shown, shown.match[1].toLowerCase() === "yes");

  // Experience in years
  const readYears = (w: string) => {
    const m = /(\d{1,2})\s*(?:\([a-z]+\)\s*)?(?:financial\s+|calendar\s+)?years?\b/i.exec(w);
    return m && +m[1] > 0 && +m[1] <= 30 ? { value: +m[1], offset: m.index, length: m[0].length } : null;
  };
  ex.minExperienceYears =
    afterLabel(/years\s+of\s+past\s+experience\s+required|past\s+experience\s+required/i, readYears, 220) ??
    afterLabel(/regularly\s+manufactured\s+and\s+supplied|experience\s+(?:of|in)\b|at\s+least\s+(?=\d{1,2}\s*(?:\([a-z]+\)\s*)?(?:financial\s+)?years?\s+(?:of\s+)?(?:past\s+)?experience)/i, readYears, 260);

  const pp = scanAll(flat, /past\s+performance[^0-9%]{0,80}?(\d{1,3})\s*%/i)[0];
  if (pp) ex.pastPerformancePct = hit(pp, +pp.match[1]);

  // Value of one similar past order: the first sentence about a past/similar order with a lakh/crore amount
  for (let p = 0; p < flat.length && !ex.minOrderLakhs; p++) {
    // A "sentence" may contain decimal points (INR 15.00 Lakhs) but ends at any other full stop.
    const S = String.raw`(?:[^.]|\.(?=\d))*?`;
    const END = String.raw`(?=\.(?!\d)|$)`;
    const re = new RegExp(
      `${S}\\b(?:similar|executed|completed|past)\\b${S}\\border\\b${S}${END}|${S}\\border\\b${S}\\b(?:similar|executed|completed)\\b${S}${END}`,
      "gi"
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(flat[p]))) {
      const a = firstAmount(m[0], { requireUnit: true });
      if (a) {
        ex.minOrderLakhs = {
          value: a.lakhs,
          page: p + 1,
          index: m.index + a.index,
          quote: quoteFor(p, m.index + a.index, m.index + a.index + 1),
        };
        break;
      }
      if (m[0].length === 0) re.lastIndex++;
    }
  }

  const single = scanAll(flat, /single\s+order\s+of\s+(?:at\s+least|not\s+less\s+than)\s+(\d{1,2})\s*%\s+of\s+(?:the\s+)?estimated\s+(?:bid\s+)?(?:value|cost)/i)[0];
  if (single) {
    const near = flat[single.page].slice(single.index, single.index + 400);
    const two = /two\s+orders\s+of\s+(?:at\s+least|not\s+less\s+than)\s+(\d{1,2})\s*%/i.exec(near);
    const three = /three\s+orders\s+of\s+(?:at\s+least|not\s+less\s+than)\s+(\d{1,2})\s*%/i.exec(near);
    ex.pastOrderPct = hit(single, { single: +single.match[1], two: two ? +two[1] : null, three: three ? +three[1] : null });
  }

  // Documents and certificates
  const idScan = scanAll(flat, /\bPAN\b[^.]{0,120}?\bGST|\bGSTIN?\b[^.]{0,120}?\bPAN\b/i)[0];
  if (idScan) ex.identity = hit(idScan, true);
  const udyamScan = scanAll(flat, /\budyam\b/i)[0];
  if (udyamScan) ex.udyam = hit(udyamScan, true);

  const iso = scanAll(flat, /ISO\s*9001/i);
  if (iso.length) ex.iso9001 = hit(iso[0], true);
  const isoWin = scanAll(
    flat,
    /(?:ISO\s*9001|certificates?)[^.]{0,260}?(?:remain\s+valid|valid\s+(?:through|till|until|up\s*to|for\s+at\s+least)|validity\s+period)[^.]{0,200}/i
  ).filter((s) => /ISO|quality/i.test(s.match[0]));
  const isoPick = preferAtc(isoWin.map((s) => ({ s, page: s.page + 1 })));
  if (isoPick) ex.isoWindow = hit(isoPick.s, true);

  const udin = scanAll(flat, /\bUDIN\b/i)[0];
  if (udin) ex.udin = hit(udin, true);

  // NIC codes named near the word NIC
  for (const s of scanAll(flat, /\bNIC\b/g)) {
    const w = flat[s.page].slice(s.index, s.index + 160).split(/(?<=\.)\s/)[0];
    const codes = Array.from(new Set((w.match(/\b\d{4,5}\b/g) ?? []).filter((c) => !/^(19|20)\d{2}$/.test(c) || /NIC\s*(?:code)?\s*:?\s*$/i.test(w.slice(0, w.indexOf(c))))));
    if (codes.length) {
      ex.nicCodes = hit(s, codes, s.index + w.length);
      break;
    }
  }

  // Declarations the bid asks for (prefer the buyer's ATC page)
  const declDefs: { id: DeclId; re: RegExp; label: string }[] = [
    { id: "bid_security", re: /bid\s+security\s+declaration/i, label: "Bid Security Declaration" },
    { id: "non_blacklisting", re: /non[-\s]?black\s?listing|not\s+(?:been\s+)?(?:black\s?listed|debarred)|black\s?listing\s+(?:undertaking|declaration)/i, label: "Non-Blacklisting Undertaking" },
    { id: "mii_declaration", re: /local\s+content|make\s+in\s+india\s+(?:class|declaration|certificate|self)/i, label: "Make in India Local Content Declaration" },
  ];
  for (const d of declDefs) {
    const scans = scanAll(flat, d.re);
    const pick = preferAtc(scans.map((s) => ({ s, page: s.page + 1 })));
    if (!pick) continue;
    const near = flat[pick.s.page].slice(pick.s.index, pick.s.index + 70);
    const ann = /annexure[-\s]*([A-Z])\b/i.exec(near);
    ex.declarations.push({
      id: d.id,
      label: ann ? `${d.label} (Annexure-${ann[1].toUpperCase()})` : d.label,
      page: pick.page,
      index: pick.s.index,
      quote: quoteFor(pick.s.page, pick.s.index, pick.s.index + pick.s.match[0].length),
    });
  }

  // Packet order: "...in the exact sequence below: 1. ... 2. ..."
  const trig = scanAll(flat, /sequence\s*(?:below)?\s*:|following\s+(?:sequence|order)\s*:|merged\s+pdf[^:.]{0,60}:/i);
  for (const s of trig) {
    const page = flat[s.page];
    const start = s.index + s.match[0].length;
    const items: string[] = [];
    let cursor = start;
    for (let k = 1; k <= 20; k++) {
      const re = new RegExp(String.raw`(?:^|[\s,;])${k}[.)]\s+`, "g");
      re.lastIndex = cursor;
      const m = re.exec(page);
      if (!m || m.index - cursor > 400) break;
      const itemStart = m.index + m[0].length;
      const nextRe = new RegExp(String.raw`[\s,;]+${k + 1}[.)]\s+`, "g");
      nextRe.lastIndex = itemStart;
      const n = nextRe.exec(page);
      let itemEnd: number;
      if (n && n.index - itemStart < 200) {
        itemEnd = n.index;
      } else {
        const nl = pages[s.page].indexOf("\n", itemStart);
        itemEnd = nl === -1 ? Math.min(page.length, itemStart + 120) : nl;
      }
      const label = page.slice(itemStart, itemEnd).replace(/\s+/g, " ").replace(/[.,;\s]+$/, "").trim();
      if (!label) break;
      items.push(label);
      cursor = itemEnd;
      if (!n || n.index - itemStart >= 200) break;
    }
    if (items.length >= 3) {
      ex.packetSequence = { value: items, page: s.page + 1, index: s.index, quote: quoteFor(s.page, s.index, s.index + s.match[0].length) };
      break;
    }
  }

  // GeM's own document list for this bid
  const dr = scanAll(flat, /document\s+required\s+from\s+seller/i)[0];
  if (dr) {
    const from = dr.index + dr.match[0].length;
    const raw = flat[dr.page].slice(from, from + 500).split(/\*|do\s+you\s+want|bid\s+details|minimum\s+number/i)[0];
    const items = cleanQuote(raw).split(/\s*,\s*/).map((t) => t.trim()).filter((t) => t.length > 2);
    if (items.length) ex.docsRequired = hit(dr, items, from + raw.length);
  }
  ex.oemTurnoverLakhs = afterLabel(/OEM\s+average\s+turnover(?:\s*\(\s*last\s+3\s+years\s*\))?/i, (w) => {
    const a = firstAmount(w, { requireUnit: true });
    return a ? { value: a.lakhs, offset: a.index, length: 1 } : null;
  }, 160);
  const epbgNo = scanAll(flat, /ePBG\s+Detail(?:(?!EMD)[\s\S]){0,80}?\bRequired\s*[:\/]?\s*No\b/i)[0];
  if (epbgNo) ex.epbgPct = hit(epbgNo, 0);
  else
    ex.epbgPct = afterLabel(/ePBG\s+percentage\s*\(\s*%\s*\)|performance\s+(?:bank\s+)?(?:guarantee|security)[^.%]{0,40}?(?=\d{1,2}(?:\.\d+)?\s*%)/i, (w) => {
      const m = /(\d{1,2}(?:\.\d+)?)/.exec(w);
      return m && +m[1] > 0 && +m[1] <= 20 ? { value: +m[1], offset: m.index, length: m[0].length } : null;
    }, 60);
  ex.epbgMonths = afterLabel(/duration\s+of\s+ePBG\s+required\s*\(\s*months\s*\)\.?/i, (w) => {
    const m = /(\d{1,3})/.exec(w);
    return m ? { value: +m[1], offset: m.index, length: m[0].length } : null;
  }, 60);
  const pref = (who: "MSE" | "MII") => {
    const on = scanAll(flat, new RegExp(`${who}\\s+Purchase\\s+Preference\\s+(Yes|No)\\b`, "i"))[0];
    if (!on || on.match[1].toLowerCase() !== "yes") return undefined;
    const x = new RegExp(`Purchase\\s+Preference\\s+to\\s+${who}[\\s\\S]{0,60}?L\\s*1\\s*\\+\\s*X\\s*%[^0-9]{0,40}(\\d{1,2})`, "i");
    const q = new RegExp(`Maximum\\s+Percentage\\s+of\\s+Bid\\s+quantity\\s+for\\s+${who}\\s+purchase\\s+preference[^0-9]{0,40}(\\d{1,3})`, "i");
    const xm = scanAll(flat, x)[0];
    const qm = scanAll(flat, q)[0];
    return hit(on, { l1PlusPct: xm ? +xm.match[1] : null, maxQtyPct: qm ? +qm.match[1] : null });
  };
  ex.msePreference = pref("MSE");
  ex.miiPreference = pref("MII");
  ex.bidType = afterLabel(/type\s+of\s+bid/i, (w) => {
    const m = /(single|two|three)\s+packet\s+bid/i.exec(w);
    return m ? { value: m[0], offset: m.index, length: m[0].length } : null;
  }, 60);

  const mb = scanAll(flat, /(?:max(?:imum)?\.?|up\s+to|not\s+exceed(?:ing)?)\s*(\d{1,3})\s*MB/i)[0];
  if (mb) ex.maxPacketMb = hit(mb, +mb.match[1]);

  return ex;
}

/* ------------------------------------------------------------------ */
/* Turn the extraction into the TenderSpec the rules engine evaluates  */
/* ------------------------------------------------------------------ */

type PacketItem = TenderSpec["packet_sequence"][number];

/** Maps a packet item named in the bid ("PAN Card & Active GSTIN") to vault documents or drafts. */
export function classifyPacketItem(label: string): Omit<PacketItem, "order">[] {
  const l = label.toLowerCase();
  if (/index|checklist|covering|cover\s+(?:letter|page)|cover\b/.test(l)) return [{ label, source_type: "generated", declaration_id: "cover_index" }];
  if (/bid\s+security/.test(l)) return [{ label, source_type: "generated", declaration_id: "bid_security" }];
  if (/black\s?list|debar/.test(l)) return [{ label, source_type: "generated", declaration_id: "non_blacklisting" }];
  if (/make\s+in\s+india|\bmii\b|local\s+content/.test(l)) return [{ label, source_type: "generated", declaration_id: "mii_declaration" }];
  if (/udyam|\bmsme\b|\bmse\b/.test(l)) return [{ label, source_type: "vault", doc_type: "udyam" }];
  const pan = /\bpan\b/.test(l);
  const gst = /\bgst/.test(l);
  if (pan && gst) {
    return [
      { label: "PAN Card", source_type: "vault", doc_type: "pan" },
      { label: "GST Registration Certificate", source_type: "vault", doc_type: "gst" },
    ];
  }
  if (pan) return [{ label, source_type: "vault", doc_type: "pan" }];
  if (gst) return [{ label, source_type: "vault", doc_type: "gst" }];
  if (/turnover|\bca\b|udin|balance\s+sheet|chartered/.test(l)) return [{ label, source_type: "vault", doc_type: "ca_turnover" }];
  if (/iso|quality\s+management/.test(l)) return [{ label, source_type: "vault", doc_type: "iso" }];
  if (/\bbis\b/.test(l)) return [{ label, source_type: "vault", doc_type: "bis" }];
  if (/work\s+order|purchase\s+order|\bcrac\b|past|experience|similar\s+order|\border/.test(l)) return [{ label, source_type: "vault", doc_type: "work_order" }];
  return [{ label, source_type: "manual" }];
}

const NOT_FOUND: TenderClauseRef = {
  source_page: 1,
  clause_ref: "Not found",
  quote: "Not found in the bid text. Read the bid PDF to confirm.",
};

/** "CLAUSE 7.2" / "Cl. 14.3(a)" heading at or before the hit, else "Page N". */
function clauseRefFor(pages: string[], h: { page: number; index: number }, atcStart: number | null): string {
  const text = pages[h.page - 1] ?? "";
  const before = text.slice(Math.max(0, h.index - 700), h.index + 40);
  const all = Array.from(before.matchAll(/\b(?:clause|cl\.)\s*\d+(?:\.\d+)*(?:\s*\([a-z0-9]+\))?/gi));
  const atc = atcStart !== null && h.page >= atcStart;
  if (all.length) {
    const ref = all[all.length - 1][0].replace(/\s+/g, " ").replace(/^clause/i, "Clause");
    return atc ? `ATC ${ref} (p.${h.page})` : `${ref} (p.${h.page})`;
  }
  return atc ? `ATC p.${h.page}` : `Page ${h.page}`;
}

export function buildTenderSpec(
  ex: TenderExtraction,
  pages: string[],
  opts: { id: string; fileName: string; pdfUrl: string; pdfFileId?: string }
): TenderSpec {
  const unknown: TenderFieldKey[] = [];
  const notes: string[] = [];
  const need = <T,>(h: Hit<T> | undefined, key: TenderFieldKey, fallback: T): T => {
    if (h) return h.value;
    unknown.push(key);
    return fallback;
  };

  if (!ex.readable) {
    notes.push("This PDF has almost no readable text (it may be a scan). Read the requirements yourself; GeM-Ready cannot read scans yet.");
  }

  // A requirement whose topic never appears in the bid text does not apply; one that appears
  // but whose value could not be read is unknown (VERIFY).
  let minTurnover = 0;
  if (ex.minTurnoverLakhs) minTurnover = ex.minTurnoverLakhs.value;
  else if (ex.mentionsTurnover || !ex.readable) unknown.push("min_turnover_lakhs");

  let minExp = 0;
  if (ex.minExperienceYears) minExp = ex.minExperienceYears.value;
  else if (ex.mentionsExperience || !ex.readable) unknown.push("min_experience_years");

  let minOrder = 0;
  const po = ex.pastOrderPct?.value;
  const poText = po
    ? `one order of at least ${po.single}%${po.two ? `, or two of ${po.two}% each` : ""}${po.three ? `, or three of ${po.three}% each` : ""} of the estimated bid value`
    : "";
  if (ex.minOrderLakhs) minOrder = ex.minOrderLakhs.value;
  else if (po && ex.estimatedValueLakhs) {
    minOrder = Math.round(ex.estimatedValueLakhs.value * po.single) / 100;
    notes.push(`Past orders are asked as a share of the estimated value (page ${ex.pastOrderPct!.page}): ${poText}. One order must be at least ₹${minOrder.toFixed(2)} lakh.`);
  } else if (po) {
    unknown.push("min_single_work_order_lakhs");
    notes.push(`Past orders are asked as a share of the estimated bid value (page ${ex.pastOrderPct!.page}): ${poText}. This PDF does not show the estimated value, so type the order value you need, or ask the buyer.`);
  } else if (ex.mentionsOrderValue || !ex.readable) unknown.push("min_single_work_order_lakhs");

  const mseExempt = ex.mseExemption?.value === true;
  const relaxPct = mseExempt ? 100 : ex.mseRelaxationPct?.value ?? 0;

  // Packet order: the bid's own list, else a standard order
  let seq: Omit<PacketItem, "order">[] = [];
  if (!ex.packetSequence && ex.docsRequired) {
    // GeM's own list. Items that need the same Vault document share one section.
    const byDoc = new Map<string, Omit<PacketItem, "order">>();
    seq.push({ label: "Covering Index & Compliance Matrix", source_type: "generated", declaration_id: "cover_index" });
    for (const label of ex.docsRequired.value) {
      for (const item of classifyPacketItem(label)) {
        const key = item.doc_type ?? item.declaration_id ?? `manual:${item.label}`;
        const prev = byDoc.get(key);
        if (prev) prev.label = `${prev.label} / ${item.label}`;
        else {
          const copy = { ...item };
          byDoc.set(key, copy);
          seq.push(copy);
        }
      }
    }
    if ((ex.mseExemption?.value || (ex.emdInr?.value ?? 0) > 0) && !byDoc.has("udyam")) {
      seq.push({ label: "Udyam certificate (proof for MSE exemption claims)", source_type: "vault", doc_type: "udyam" });
    }
    notes.push(`Sections follow GeM's "Document required from seller" list for this bid (page ${ex.docsRequired.page}).`);
  } else if (ex.packetSequence) {
    seq = ex.packetSequence.value.flatMap(classifyPacketItem);
    if (!seq.some((i) => i.declaration_id === "cover_index")) {
      seq.unshift({ label: "Covering Index & Compliance Matrix", source_type: "generated", declaration_id: "cover_index" });
    }
  } else {
    if (ex.gemFormat) {
      notes.push("This bid has no \"Document required from seller\" list, so a standard set of documents is used. Check the ATC for anything extra.");
    } else {
      unknown.push("packet_sequence");
      notes.push("The bid does not list a document order, so a standard order is used.");
    }
    seq = [
      { label: "Covering Index & Compliance Matrix", source_type: "generated", declaration_id: "cover_index" },
      { label: "Udyam Registration Certificate", source_type: "vault", doc_type: "udyam" },
      { label: "PAN Card", source_type: "vault", doc_type: "pan" },
      { label: "GST Registration Certificate", source_type: "vault", doc_type: "gst" },
    ];
    if (ex.mentionsTurnover || ex.udin) seq.push({ label: "CA Turnover Certificate (UDIN)", source_type: "vault", doc_type: "ca_turnover" });
    if (ex.iso9001) seq.push({ label: "ISO 9001:2015 Certificate", source_type: "vault", doc_type: "iso" });
    if (ex.mentionsExperience || ex.mentionsOrderValue) seq.push({ label: "Work Order & CRAC Proof", source_type: "vault", doc_type: "work_order" });
    for (const d of ex.declarations) seq.push({ label: d.label, source_type: "generated", declaration_id: d.id });
  }
  // Every declaration the bid names gets a draft, even if the bid's list forgot it
  for (const d of ex.declarations) {
    if (!seq.some((i) => i.declaration_id === d.id)) seq.push({ label: d.label, source_type: "generated", declaration_id: d.id });
  }
  const packet_sequence: PacketItem[] = seq.map((i, k) => ({ ...i, order: k + 1 }));

  // GeM's standard layout asks for declarations only through the buyer's ATC; none found there means none asked.
  if (!ex.declarations.length && !ex.gemFormat) unknown.push("mandatory_declarations");
  if (!ex.maxPacketMb) notes.push("No file-size limit found in the bid; 10 MB is assumed.");

  const ref = <T,>(h: { page: number; index: number; quote: string } | undefined, atcFlag = false): TenderClauseRef =>
    h
      ? {
          source_page: h.page,
          clause_ref: clauseRefFor(pages, h, ex.atcStartPage),
          quote: h.quote,
          is_atc_override: atcFlag && ex.atcStartPage !== null && h.page >= ex.atcStartPage ? true : undefined,
        }
      : NOT_FOUND;

  const firstDecl = ex.declarations.slice().sort((a, b) => a.page - b.page)[0];

  return {
    id: opts.id,
    gem_bid_number: ex.bidNumber?.value ?? `Bid PDF: ${opts.fileName}`,
    title: ex.title?.value ?? opts.fileName.replace(/\.pdf$/i, ""),
    buyer_name: ex.organisation?.value ?? ex.ministry?.value ?? "Buyer not found in PDF",
    buyer_location: ex.office?.value ?? "",
    pdf_url: opts.pdfUrl,
    total_pages: ex.pageCount,
    estimated_value_lakhs: ex.estimatedValueLakhs?.value ?? 0,
    emd_amount_inr: need(ex.emdInr, "emd_amount_inr", 0),
    bid_end_date: need(ex.bidEndDate, "bid_end_date", ""),
    bid_validity_days: need(ex.validityDays, "bid_validity_days", 0),
    min_turnover_lakhs: minTurnover,
    mse_turnover_relaxation_pct: relaxPct,
    required_nic_codes: ex.nicCodes?.value ?? [],
    oem_only_mse_emd: ex.emdOemOnly?.value ?? false,
    min_experience_years: minExp,
    min_single_work_order_lakhs: minOrder,
    requires_iso_9001: Boolean(ex.iso9001),
    iso_window_printed: Boolean(ex.isoWindow),
    requires_udin: Boolean(ex.udin),
    mandatory_declarations: ex.declarations.map((d) => d.label),
    packet_sequence,
    clauses: {
      identity_pan_gst: ref(ex.identity),
      udyam_nic: ref(ex.nicCodes ?? ex.udyam),
      mse_emd_atc: ref(ex.emdOemOnly ?? ex.emdInr, true),
      turnover: ref(ex.minTurnoverLakhs ?? ex.mseExemption),
      udin: ref(ex.udin),
      // When the open question is the order value, cite the clause that asks for it.
      past_experience: ref(
        unknown.includes("min_single_work_order_lakhs") && ex.pastOrderPct
          ? ex.pastOrderPct
          : ex.minExperienceYears ?? ex.minOrderLakhs ?? ex.pastOrderPct ?? ex.pastPerformancePct
      ),
      iso_validity: ref(ex.isoWindow ?? ex.iso9001, true),
      declarations: ref(firstDecl, true),
      packet_order: ref(ex.packetSequence ?? ex.docsRequired),
    },
    source: "pdf",
    file_name: opts.fileName,
    pdf_file_id: opts.pdfFileId,
    unknown_fields: unknown,
    mse_exempt_turnover_experience: mseExempt,
    max_packet_mb: ex.maxPacketMb?.value ?? 10,
    extraction_notes: notes,
    oem_min_turnover_lakhs: ex.oemTurnoverLakhs?.value,
    epbg_pct: ex.epbgPct?.value,
    epbg_months: ex.epbgMonths?.value,
    mse_purchase_preference: ex.msePreference
      ? { l1_plus_pct: ex.msePreference.value.l1PlusPct, max_qty_pct: ex.msePreference.value.maxQtyPct, page: ex.msePreference.page }
      : undefined,
    mii_purchase_preference: ex.miiPreference
      ? { l1_plus_pct: ex.miiPreference.value.l1PlusPct, max_qty_pct: ex.miiPreference.value.maxQtyPct, page: ex.miiPreference.page }
      : undefined,
    docs_required: ex.docsRequired?.value,
    bid_type: ex.bidType?.value,
    docs_shown_to_bidders: ex.docsShownToBidders?.value,
    packet_order_source: ex.packetSequence ? "bid" : ex.docsRequired ? "gem_list" : "standard",
    past_order_pct: ex.pastOrderPct ? { ...ex.pastOrderPct.value, page: ex.pastOrderPct.page } : undefined,
    bid_date: ex.bidDate?.value,
    atc_review: ex.readable
      ? reviewAtc(pages, {
          turnoverLakhs: ex.minTurnoverLakhs,
          oemTurnoverLakhs: ex.oemTurnoverLakhs,
          experienceYears: ex.minExperienceYears,
          mseExemption: ex.mseExemption,
        }) ?? undefined
      : undefined,
    atc_requirements: ex.readable
      ? readAtcRequirements(pages, ex.docsRequired?.value, ex.docsRequired?.page)
      : undefined,
  };
}

/** Human-readable list of what was found, for the review screen. */
export function describeExtraction(ex: TenderExtraction): { label: string; value: string | null; page: number | null; quote: string | null }[] {
  const row = <T,>(label: string, h: Hit<T> | undefined, fmt: (v: T) => string) => ({
    label,
    value: h ? fmt(h.value) : null,
    page: h?.page ?? null,
    quote: h?.quote ?? null,
  });
  const lakhs = (v: number) => `₹${v.toFixed(2)} lakh`;
  return [
    row("Bid number", ex.bidNumber, (v) => v),
    row("Buyer", ex.organisation ?? ex.ministry, (v) => v),
    row("Item", ex.title, (v) => v),
    row("Bid end date", ex.bidEndDate, (v) => v),
    row("Bid offer validity", ex.validityDays, (v) => `${v} days`),
    row("EMD", ex.emdInr, (v) => (v === 0 ? "Not required" : `₹${v.toLocaleString("en-IN")}`)),
    row("EMD exemption only for manufacturers (traders excluded)", ex.emdOemOnly, () => "Yes"),
    row("Minimum average turnover", ex.minTurnoverLakhs, lakhs),
    row("MSE turnover relaxation", ex.mseRelaxationPct, (v) => `${v}%`),
    row("MSE exemption (experience & turnover)", ex.mseExemption, (v) => (v ? "Yes" : "No")),
    row("Experience required", ex.minExperienceYears, (v) => `${v} years`),
    row("Past performance", ex.pastPerformancePct, (v) => `${v}% of bid quantity`),
    row("Value of one similar order", ex.minOrderLakhs, lakhs),
    row("Past orders as a share of estimated value", ex.pastOrderPct, (v) =>
      `one ≥${v.single}%${v.two ? `, or two ≥${v.two}% each` : ""}${v.three ? `, or three ≥${v.three}% each` : ""}`),
    row("ISO 9001 asked", ex.iso9001, () => "Yes"),
    row("Certificate must stay valid through offer validity", ex.isoWindow, () => "Yes"),
    row("CA certificate with UDIN asked", ex.udin, () => "Yes"),
    row("NIC codes", ex.nicCodes, (v) => v.join(", ")),
    row("Document order", ex.packetSequence, (v) => `${v.length} items`),
    row("File size limit", ex.maxPacketMb, (v) => `${v} MB`),
    row("Documents GeM asks from the seller", ex.docsRequired, (v) => v.join(", ")),
    row("OEM average turnover", ex.oemTurnoverLakhs, lakhs),
    row("Performance security (ePBG) after winning", ex.epbgPct, (v) => (v === 0 ? "Not required" : `${v}% of order value`)),
    row("ePBG held for", ex.epbgMonths, (v) => `${v} months`),
    row("MSE purchase preference", ex.msePreference, (v) =>
      `Yes${v.l1PlusPct !== null ? `: an MSE manufacturer within L1+${v.l1PlusPct}% may match L1` : ""}${v.maxQtyPct !== null ? ` for up to ${v.maxQtyPct}% of quantity` : ""}`),
    row("Make in India purchase preference", ex.miiPreference, (v) =>
      `Yes${v.l1PlusPct !== null ? `: within L1+${v.l1PlusPct}%` : ""}${v.maxQtyPct !== null ? `, up to ${v.maxQtyPct}% of quantity` : ""}`),
    row("Type of bid", ex.bidType, (v) => v),
    row("Bidders' documents shown to all bidders", ex.docsShownToBidders, (v) => (v ? "Yes" : "No")),
  ];
}

export const DOC_TYPES_IN_ORDER: DocType[] = ["udyam", "pan", "gst", "ca_turnover", "iso", "bis", "work_order"];
