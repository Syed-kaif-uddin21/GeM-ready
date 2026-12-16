/*
 * Checks the buyer's own clauses (ATC, Additional Terms and Conditions) against the list of
 * clauses GeM itself bans, which is printed in the Disclaimer at the end of every GeM bid.
 *
 * The list is read from the bid PDF, not hard-coded: its wording and numbering change between
 * bids (a Jan 2026 bid lists 16 items, a Sep 2026 bid 14). A buyer clause is flagged only when it
 * matches a pattern AND this bid's own list bans that kind of clause, so every flag can quote both
 * the buyer's clause and GeM's item, each with its page.
 *
 * A flag means "may break GeM's rules", never "is illegal": the seller reads both and decides.
 * The seller raises any representation themselves, in the bid's Representation window on GeM.
 *
 * It also compares the ATC with the bid's own fields (Bid Details): a turnover, OEM turnover or
 * experience figure that differs, or an MSE exemption the ATC takes back. Real cases: a bid said
 * OEM turnover ₹100 lakh while its ATC said ₹100 crore; a micro enterprise relying on "MSE
 * relaxation: Yes" was disqualified under the tender's own turnover clause (Canwork Amenities v.
 * Union of India, Rajasthan HC, 16 Sep 2026).
 *
 * Plain pattern matching, no AI. Self-contained (type-only imports) so `node --test` can run it.
 */
import type { AtcBannedItem, AtcConflict, AtcFlag, AtcFlagKind, AtcReview } from "./types";

/** A value read from the bid's own fields, with where it was found (1-based page, index on that page). */
export interface FieldValue<T> {
  value: T;
  page: number;
  index?: number;
}

/** The bid fields the ATC is compared with. Values in lakh rupees and years, as GeM prints them. */
export interface BidFields {
  turnoverLakhs?: FieldValue<number>;
  oemTurnoverLakhs?: FieldValue<number>;
  experienceYears?: FieldValue<number>;
  mseExemption?: FieldValue<boolean>;
}

interface Concept {
  kind: AtcFlagKind;
  label: string;
  /** What to look for in the buyer's clauses. */
  atc: RegExp;
  /**
   * A clause that matches this as well is not flagged (for example "or equivalent Indian standard").
   * Tested on the clause and on the start of its sentence, which may begin before the quoted part.
   */
  unless?: RegExp;
  /** Also skip clauses about what happens after award: GeM bans these only "as a pre-requisite to qualify". */
  skipAfterAward?: boolean;
  /** Which item of GeM's banned list covers it. */
  banned: RegExp;
}

/**
 * After award, or asked only of the winning (L1) bidder: not a condition to qualify. Real examples from
 * public GeM bids: "ensure delivery of hard copy of the original DD ... within 15 days of award of contract",
 * "the L-1 bidder must then provide a hard copy on ₹100 non-judicial stamp paper before issuing the GeM
 * Contract/PO", "After award of contract ... get advance sample approved before bulk manufacturing".
 */
const AFTER_AWARD =
  /\b(?:after|on|upon|within\s+\d+\s+days\s+of)\s+(?:the\s+)?(?:award|issue|issuance|placement|acceptance)\s+of\s+(?:the\s+)?(?:contract|order|PO|purchase\s+order|supply\s+order|LoA)|\bbefore\s+(?:issu\w+|plac\w+)\s+(?:of\s+)?(?:the\s+)?(?:GeM\s+)?(?:contract|PO|purchase\s+order|supply\s+order)|\bat\s+the\s+time\s+of\s+(?:issue|placing|placement)\s+of\s+(?:the\s+)?(?:p\s?urchase|s\s?upply)\s+o\s?rder|\bsuccessful\s+bidder|\bL-?\s?1\s+bidder|\bbefore\s+bulk\b|\bbulk\s+(?:supply|supplies|manufactur\w*|production)\b|\badvance\s+samples?\b|\bdelivery\s+period\b|\b(?:e?PBG|performance\s+(?:security|bank\s+guarantee))\b/i;

const CONCEPTS: Concept[] = [
  {
    kind: "emd",
    label: "Asks for EMD that the bid or GeM's terms exempt",
    atc: /(?:\bEMD\b|earnest\s+money)[^.]{0,120}?(?:not\s+(?:be\s+)?exempt|no\s+exemption|exemption\s+(?:is\s+|shall\s+|will\s+)?not|all\s+(?:the\s+)?bidders|including\s+MSEs?|mandatory\s+for\s+all)|\b(?:no|not)\s+(?:be\s+)?exempt(?:ed|ion)?\b[^.]{0,80}?(?:\bEMD\b|earnest)/i,
    // "Seeking EMD submission ..." (a Sep 2026 list mentions EMD only as an exception, which must not match)
    banned: /seeking\s+EMD|EMD\s+submission/i,
  },
  {
    kind: "brand",
    label: "Names or fixes a brand, make or model",
    atc: /\b(?:brand|make|model)\s*[:–-]\s*[A-Z0-9]|\b(?:brand|make|model|manufacturer)\s+(?:should|shall|must)\s+be\b|\b(?:make|brand)\s+as\s+per\b|\bonly\s+(?:of\s+)?(?:make|brand)\b|\b(?:make|brand)\s+only\b/i,
    unless: /make\s+in\s+india|\b(?:brand|make|model)\s+(?:must|should|shall)\s+be\s+(?:mention\w*|indicat\w*|specifi\w*|quot\w*|clearly|written|printed|stated|declared)/i,
    banned: /\bbrand\b|\bmake\b/i,
  },
  {
    kind: "physical_docs",
    label: "Wants documents on paper to qualify",
    atc: /\bhard\s*cop(?:y|ies)\b|\bphysical(?:ly)?\s+(?:cop(?:y|ies)|form|submission|documents?)\b|\b(?:by|through)\s+(?:speed\s+|registered\s+)?(?:post|courier)\b|\bsealed\s+(?:cover|envelope)\b|\bsubmit(?:ted)?\s+in\s+person\b/i,
    // GeM allows the EMD instrument (DD, FDR, bank guarantee) and the signed Integrity Pact on paper within
    // 5 days of bid opening; the standard EMD clause "upload scanned copy / proof of the DD along with bid and ...
    // ensure delivery of hardcopy to the Buyer within 5 days" is that, not a banned clause.
    unless: /^(?![\s\S]*\b(?:all|other|supporting|technical|eligibility|qualifying)\s+documents?\b)[\s\S]*\b(?:DD|demand\s+draft|FDR|fixed\s+deposit|bank\s+guarantee|EMD|earnest\s+money|integrity\s+pact)\b/i,
    skipAfterAward: true,
    banned: /physical\s+form/i,
  },
  {
    kind: "samples",
    label: "Asks for samples with the bid or before evaluation",
    atc: /\bsamples?\b[^.]{0,100}?(?:\bsubmit|along\s+with|with\s+(?:the\s+)?(?:bid|offer)|before\s+(?:the\s+)?(?:bid|technical|opening)|\bapprov|\bevaluat)|\b(?:submit|furnish|provide|send)\w*\s+(?:the\s+|a\s+|one\s+)?samples?\b/i,
    skipAfterAward: true,
    banned: /\bsamples?\b/i,
  },
  {
    kind: "foreign_cert",
    label: "Insists on a foreign certification with no Indian equivalent",
    atc: /\b(?:CE|UL|US\s*FDA|FDA|FCC|TUV|TÜV|ATEX|NSF)\s*(?:mark(?:ed|ing)?|certif\w*|approv\w*|listed|compliant)/i,
    unless: /\bBIS\b|\bIS\s*[:-]?\s*\d|equivalent|Indian\s+standard/i,
    banned: /foreign[^.]{0,40}certification/i,
  },
  {
    kind: "specific_experience",
    label: "Accepts experience only from one organisation, or only foreign or export experience",
    atc: /\bexperience\b[^.]{0,120}?\b(?:only|exclusively|solely)\b[^.]{0,40}?\b(?:from|with|in|to)\b|\b(?:only|exclusively|solely)\b[^.]{0,60}?\bexperience\b[^.]{0,60}?\b(?:from|with|in)\b|\b(?:foreign|export|overseas)\s+(?:experience|supply|supplies|orders?|clients?)\b|\bexperience\b[^.]{0,80}?\b(?:abroad|overseas|foreign|export)\b/i,
    banned: /experience\s+from\s+specific/i,
  },
  {
    kind: "external_reference",
    label: "Points to terms on an outside website or document",
    // A link to join a pre-bid meeting or video call is not a condition published elsewhere.
    unless: /\b(?:conference|pre-?bid\s+meeting|video\s+(?:call|conferenc\w*)|webex|zoom|google\s+meet|bharatvc)\b/i,
    atc: /\b(?:https?:\/\/|www\.)(?![^\s]*gem\.gov\.in)[^\s]+|\b(?:available|published|uploaded|given)\s+(?:on|at)\s+(?:our|the\s+(?:buyer'?s?|organi[sz]ation'?s?|department'?s?|company'?s?))\s+(?:website|portal|site)\b|\bvisit\s+(?:our|the)\s+website\b/i,
    banned: /external\s+(?:site|documents?)/i,
  },
  {
    kind: "fee",
    label: "Charges a tender or participation fee",
    atc: /\b(?:tender|bid|participation|processing|application|document)\s+(?:fee|cost|charges)\b/i,
    unless: /\b(?:no|nil|not\s+applicable|waived|exempt\w*)\b/i,
    banned: /tender\s+fee|participation\s+fee/i,
  },
  {
    kind: "against_mse_policy",
    label: "Takes away an MSE or startup benefit",
    atc: /\b(?:MSEs?|MSMEs?|micro\s+and\s+small|start-?ups?)\b[^.]{0,80}?\b(?:not\s+(?:be\s+)?(?:applicable|eligible|exempt(?:ed)?|allowed|entitled|considered)|no\s+(?:exemption|relaxation|preference|purchase\s+preference))|\b(?:no|not)\s+(?:exemption|relaxation|preference)\b[^.]{0,60}?\b(?:MSEs?|MSMEs?|start-?ups?)\b|\b(?:exemption|relaxation|preference)\b[^.]{0,40}?\bnot\s+(?:be\s+)?(?:applicable|available|allowed|given)\b[^.]{0,40}?\b(?:MSEs?|MSMEs?|start-?ups?)\b/i,
    unless: /\btraders?\b|\bresellers?\b|\bdealers?\b|\bdistributors?\b|\breserved\s+for\b|\bother\s+than\s+(?:MSEs?|MSMEs?|micro)\b|\bclaim\w*\s+(?:the\s+)?(?:EMD\s+)?exemption\s+under\b|\bunder\s+(?:any\s+)?other\s+category\b/i,
    banned: /MSME\s+policy|MSE\s+Purchase\s+Preference/i,
  },
];

/** Collapses whitespace and drops garbled Hindi and page footers ("6 / 7"). */
function tidy(s: string): string {
  return s
    .replace(/[ऀ-ॿ‌‍]+/g, " ")
    .replace(/\s\d{1,3}\s*\/\s*\d{1,3}(?=\s)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .trim();
}

/** The clause around a match: back to the start of its sentence or numbered point, on to its full stop. */
function clauseAround(text: string, start: number, end: number): string {
  let a = start;
  const floor = Math.max(0, start - 200);
  while (a > floor) {
    const prev = text.slice(Math.max(floor, a - 4), a);
    if (/[.;]\s$/.test(prev) || /\s\d{1,2}\.\s$/.test(prev) || /\n$/.test(prev)) break;
    a--;
  }
  const b = sentenceEnd(text, end, 220);
  return tidy(text.slice(a, Math.min(text.length, b + 1))).replace(/^\d{1,2}\.\s*/, "");
}

/**
 * The part of a sentence before a match, up to 400 characters back to the last full stop or numbered
 * point. The quote may start mid-sentence ("... / service provider submitting MSME certificate ..."),
 * and what decides the flag ("Any trader including authorised dealer ...") can sit before it.
 */
function sentenceStart(text: string, at: number): string {
  const before = text.slice(Math.max(0, at - 400), at);
  const cut = Math.max(before.lastIndexOf(". "), before.lastIndexOf("; "), before.search(/\s\d{1,2}\.\s(?!.*\s\d{1,2}\.\s)/));
  return cut >= 0 ? before.slice(cut + 1) : before;
}

/**
 * Index of the full stop or semicolon that ends the sentence, but not the dot in "No. 1674225B",
 * "Rs. 500", "M/s. ABC" or "1.5 times".
 */
function sentenceEnd(text: string, from: number, max = 260): number {
  const ceil = Math.min(text.length, from + max);
  let b = from;
  while (
    b < ceil &&
    !(
      text[b] === ";" ||
      (text[b] === "." &&
        !/\b(?:no|nos|rs|m\/s|viz|sl|dt|dated)$/i.test(text.slice(Math.max(0, b - 6), b)) &&
        !(/\d/.test(text[b - 1] ?? "") && /\d/.test(text[b + 1] ?? "")))
    )
  )
    b++;
  return b;
}

/** Text of pages [from, to) joined with spaces, and where each page starts in it. */
function joinPages(flat: string[], from: number, to: number) {
  const starts: number[] = [];
  let text = "";
  for (let p = from; p < to; p++) {
    starts.push(text.length);
    text += flat[p] + " ";
  }
  const pageOf = (i: number) => {
    let k = 0;
    while (k + 1 < starts.length && starts[k + 1] <= i) k++;
    return from + k + 1; // 1-based
  };
  return { text, pageOf };
}

const DISCLAIMER = /\bdisclaimer\b/i;
const LIST_INTRO = /regarding\s+(?:the\s+)?following/i;
const LIST_END = /further,?\s+if\s+any\s+seller\s+has\s+any\s+objection/i;

/** GeM's banned list, its page, and the representation sentence that follows it. */
function readDisclaimer(flat: string[], fromPage: number) {
  for (let p = fromPage; p < flat.length; p++) {
    const d = DISCLAIMER.exec(flat[p]);
    if (!d) continue;
    const { text, pageOf } = joinPages(flat, p, flat.length);
    const base = d.index;
    const intro = LIST_INTRO.exec(text.slice(base));
    if (!intro) continue;
    const listFrom = base + intro.index + intro[0].length;
    const endM = LIST_END.exec(text.slice(listFrom));
    const listTo = endM ? listFrom + endM.index : Math.min(text.length, listFrom + 6000);
    const list = text.slice(listFrom, listTo);
    // Items are numbered 1., 2., 3. ... in order, so look for the next number each time.
    const banned: AtcBannedItem[] = [];
    let cursor = 0;
    for (let n = 1; n < 40; n++) {
      const re = new RegExp(String.raw`(?:^|[\s:-])${n}\.\s+(?=[A-Za-z])`, "g");
      re.lastIndex = cursor;
      const m = re.exec(list);
      if (!m) break;
      const at = m.index + m[0].length;
      if (banned.length) {
        const prev = banned[banned.length - 1];
        prev.text = tidy(list.slice((prev as AtcBannedItem & { at: number }).at, m.index));
      }
      banned.push(Object.assign({ n, text: "", page: pageOf(listFrom + at) }, { at }));
      cursor = at;
    }
    if (!banned.length) continue;
    const last = banned[banned.length - 1] as AtcBannedItem & { at: number };
    last.text = tidy(list.slice(last.at));
    for (const b of banned) delete (b as Partial<AtcBannedItem & { at: number }>).at;

    let representation: AtcReview["representation"] = null;
    if (endM) {
      const rFrom = listTo;
      const tail = text.slice(rFrom, rFrom + 900);
      const stop = tail.search(/such\s+representations?\.|reply\s+to\s+(?:all\s+)?such\s+representations?[^.]*\./i);
      const sentence = tidy(stop >= 0 ? tail.slice(0, stop + tail.slice(stop).indexOf(".") + 1) : tail.slice(0, 400));
      const days = /within\s+(\d{1,2})\s+days\s+of\s+(?:the\s+)?bid\s+publication/i.exec(sentence);
      representation = { days: days ? Number(days[1]) : null, quote: sentence, page: pageOf(rFrom) };
    }
    return { disclaimerPage: p + 1, disclaimerIndex: d.index, banned, representation };
  }
  return null;
}

/** Where the buyer's own clauses start: the first "Buyer Added" heading, else "Additional Terms and Conditions". */
function buyerStart(flat: string[]): { page: number; index: number } | null {
  for (const re of [/buyer\s+added/i, /additional\s+terms\s+(?:and|&)\s+conditions/i]) {
    for (let p = 0; p < flat.length; p++) {
      const m = re.exec(flat[p]);
      if (m) return { page: p, index: m.index };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Bid fields vs the buyer's ATC                                        */
/* ------------------------------------------------------------------ */

type Region = { page: number; text: string; offset: number }[];

const UNIT_AMOUNT = /(?:(?:rs\.?|inr|₹)\s*)?(\d+(?:,\d+)*(?:\.\d+)?)\s*(crores?|cr\b\.?|lakhs?|lacs?|lakh\s*\(\s*s\s*\))/i;
const RUPEE_AMOUNT = /(?:rs\.?|inr|₹)\s*(\d{1,3}(?:,\d{2,3})+|\d{6,})(?:\.\d+)?(?!\s*(?:crore|cr\b|lakh|lac))/i;

/** The first rupee amount in `s`, in lakh: "Rs. 100 Crore" = 10000, "₹ 50,00,000" = 50. */
function amountIn(s: string): { lakhs: number; index: number; text: string } | null {
  const u = UNIT_AMOUNT.exec(s);
  const r = RUPEE_AMOUNT.exec(s);
  if (u && (!r || u.index <= r.index)) {
    const n = parseFloat(u[1].replace(/,/g, ""));
    return { lakhs: /^cr/i.test(u[2]) ? n * 100 : n, index: u.index, text: tidy(u[0]) };
  }
  if (r) return { lakhs: parseFloat(r[1].replace(/,/g, "")) / 1e5, index: r.index, text: tidy(r[0]) };
  return null;
}

const lakh = (l: number) => `₹${Number(l.toFixed(2))} lakh`;
const differs = (a: number, b: number) => Math.abs(a - b) > 0.01 * Math.max(a, b);

interface AtcFigure {
  lakhs?: number;
  /** A rule that is not a fixed amount, e.g. "1.5 times the bid value". */
  rule?: string;
  value: string;
  page: number;
  quote: string;
}

/** The first turnover requirement the ATC states for the bidder and for the OEM. */
function atcTurnover(region: Region): { bidder?: AtcFigure; oem?: AtcFigure } {
  const out: { bidder?: AtcFigure; oem?: AtcFigure } = {};
  for (const r of region) {
    const re = /turn\s*-?\s*over/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(r.text))) {
      // OEM turnover if the same sentence names the OEM before "turnover" ("The OEM of the offered product shall have ... turnover").
      const lead = r.text.slice(Math.max(0, m.index - 120), m.index).split(/[.;]\s|\n/).pop() ?? "";
      const isOem = /\bOEM\b|\bmanufacturer/i.test(lead);
      if (isOem ? out.oem : out.bidder) continue;
      const win = r.text.slice(m.index, sentenceEnd(r.text, m.index + m[0].length));
      const amt = amountIn(win);
      // "turnover up to ₹250 crore" describes who counts as an MSE, not a requirement.
      const ceiling = amt && /(?:up\s*to|upto|not\s+exceed\w*|(?<!not\s)less\s+than|below|maximum|max\.)\s*(?:of\s+)?$/i.test(win.slice(0, amt.index).trimEnd());
      const mult = /(\d+(?:\.\d+)?)\s*(?:times|x)\s+(?:of\s+)?(?:the\s+)?(?:estimated\s+|annual\s+)?(?:bid|tender|contract|order)\s+value/i.exec(win);
      const pct = /(\d{1,3}(?:\.\d+)?)\s*%\s*of\s+(?:the\s+)?(?:estimated\s+)?(?:bid|tender|contract)\s+value/i.exec(win);
      if ((!amt || ceiling) && !mult && !pct) continue;
      const rule = mult ? tidy(mult[0]) : pct ? tidy(pct[0]) : undefined;
      const fig: AtcFigure = {
        lakhs: amt && !ceiling ? amt.lakhs : undefined,
        rule,
        value: amt && !ceiling ? amt.text : rule!,
        page: r.page,
        quote: clauseAround(r.text, m.index, m.index + m[0].length),
      };
      if (isOem) out.oem = fig;
      else out.bidder = fig;
    }
  }
  return out;
}

/** The first experience requirement in years that the ATC states. */
function atcExperience(region: Region): { years: number; page: number; quote: string } | undefined {
  const re = /(\d{1,2})\s*(?:\(\s*[a-z]+\s*\)\s*)?(?:years?|yrs?\.?)\s+(?:of\s+)?(?:past\s+|relevant\s+|similar\s+|minimum\s+|prior\s+)?(?:work\s+)?experience|experience\s+of\s+(?:at\s+least\s+|minimum\s+|min\.?\s+|not\s+less\s+than\s+)?(\d{1,2})\s*(?:\(\s*[a-z]+\s*\)\s*)?(?:years?|yrs?)\b/i;
  for (const r of region) {
    const m = re.exec(r.text);
    if (m) return { years: Number(m[1] ?? m[2]), page: r.page, quote: clauseAround(r.text, m.index, m.index + m[0].length) };
  }
  return undefined;
}

/** "No exemption", "relaxation shall not be applicable", "not eligible for any relaxation" ... */
const NO_RELIEF =
  /\b(?:no|without\s+any|nil)\s+(?:MSE\s+|MSME\s+|start-?up\s+)?(?:exemptions?|relaxations?)\b|\b(?:exemptions?|relaxations?)\b[^.;]{0,100}?\b(?:not\s+(?:be\s+)?(?:applicable|available|allowed|permitted|provided|given|granted|admissible|extended|considered)|shall\s+not|will\s+not|have\s+not\s+been\s+(?:provided|given|granted))|\bnot\s+(?:be\s+)?eligible\s+for\s+(?:any\s+)?(?:exemption|relaxation)/i;

/** ATC clauses that say something different from the bid's own fields. */
function fieldConflicts(region: Region, fields: BidFields, atcStart: { page: number; index: number }): AtcConflict[] {
  // Only a value printed before the ATC is a bid field; one found inside the ATC is the ATC itself.
  const isField = (f?: FieldValue<unknown>) =>
    !!f && (f.page < atcStart.page || (f.page === atcStart.page && (f.index ?? 0) < atcStart.index));
  const tv = atcTurnover(region);
  const exp = atcExperience(region);
  const out: AtcConflict[] = [];

  const t = fields.turnoverLakhs;
  if (isField(t) && tv.bidder?.lakhs !== undefined && differs(t!.value, tv.bidder.lakhs)) {
    out.push({
      kind: "turnover",
      label: "Bidder's minimum turnover",
      bidField: { label: "Minimum average annual turnover", value: lakh(t!.value), page: t!.page },
      atc: { value: tv.bidder.value, page: tv.bidder.page, quote: tv.bidder.quote },
      note: "The bid details and the buyer's ATC give different turnover figures.",
    });
  }
  const o = fields.oemTurnoverLakhs;
  if (isField(o) && tv.oem?.lakhs !== undefined && differs(o!.value, tv.oem.lakhs)) {
    out.push({
      kind: "oem_turnover",
      label: "OEM average turnover",
      bidField: { label: "OEM average turnover", value: lakh(o!.value), page: o!.page },
      atc: { value: tv.oem.value, page: tv.oem.page, quote: tv.oem.quote },
      note: "The bid details and the buyer's ATC give different OEM turnover figures.",
    });
  }
  const y = fields.experienceYears;
  if (isField(y) && exp && exp.years !== y!.value) {
    out.push({
      kind: "experience",
      label: "Years of past experience",
      bidField: { label: "Years of past experience required", value: `${y!.value} years`, page: y!.page },
      atc: { value: `${exp.years} years`, page: exp.page, quote: exp.quote },
      note: "The bid details and the buyer's ATC ask for different years of experience.",
    });
  }

  const x = fields.mseExemption;
  if (isField(x) && x!.value === true) {
    const bidField = { label: "MSE exemption for experience and turnover", value: "Yes", page: x!.page };
    let found: AtcConflict | undefined;
    for (const r of region) {
      const m = NO_RELIEF.exec(r.text);
      if (!m) continue;
      const quote = clauseAround(r.text, m.index, m.index + m[0].length);
      if (!/turn\s*-?\s*over|experience/i.test(quote)) continue;
      found = {
        kind: "mse_exemption",
        label: "MSE exemption from turnover and experience",
        bidField,
        atc: { value: "No exemption", page: r.page, quote },
        note: "The bid details exempt MSEs from turnover and experience, but the buyer's ATC says the exemption does not apply.",
      };
      break;
    }
    // The ATC sets its own turnover rule and does not repeat the exemption: the clause may prevail.
    const own = tv.bidder && !/exempt|relax/i.test(tv.bidder.quote) ? tv.bidder : undefined;
    if (!found && own) {
      found = {
        kind: "mse_exemption",
        label: "MSE exemption from turnover and experience",
        bidField,
        atc: { value: own.value, page: own.page, quote: own.quote },
        note: "The bid details exempt MSEs from turnover and experience, but the buyer's ATC sets its own turnover rule without repeating the exemption.",
      };
    }
    if (found) out.push(found);
  }
  return out;
}

/**
 * Reviews the buyer's ATC in a GeM bid. Returns null when the bid has no GeM disclaimer list
 * (not a GeM-format bid, or a scan), because then there is nothing official to compare with.
 * With `fields`, it also compares the ATC with the bid's own fields.
 */
export function reviewAtc(pages: string[], fields: BidFields = {}): AtcReview | null {
  const flat = pages.map((p) => p.replace(/[\r\t\f\v]/g, " "));
  const start = buyerStart(flat);
  const disc = readDisclaimer(flat, start ? start.page : 0);
  if (!disc) return null;

  // The buyer's clauses: from the first "Buyer Added" heading to the Disclaimer.
  const from = start && start.page + 1 <= disc.disclaimerPage ? start : { page: disc.disclaimerPage - 1, index: 0 };
  const region: { page: number; text: string; offset: number }[] = [];
  for (let p = from.page; p < disc.disclaimerPage; p++) {
    const a = p === from.page ? from.index : 0;
    const b = p === disc.disclaimerPage - 1 ? disc.disclaimerIndex : flat[p].length;
    if (b > a) region.push({ page: p + 1, text: flat[p].slice(a, b), offset: a });
  }

  const flags: AtcFlag[] = [];
  for (const c of CONCEPTS) {
    const rule = disc.banned.find((b) => c.banned.test(b.text));
    if (!rule) continue; // this bid's own list does not ban it, so it is not ours to flag
    for (const r of region) {
      const re = new RegExp(c.atc.source, c.atc.flags.includes("g") ? c.atc.flags : c.atc.flags + "g");
      let m: RegExpExecArray | null;
      let found: AtcFlag | null = null;
      while ((m = re.exec(r.text))) {
        const quote = clauseAround(r.text, m.index, m.index + m[0].length);
        const sentence = sentenceStart(r.text, m.index) + quote;
        if (c.unless && (c.unless.test(quote) || c.unless.test(sentence))) continue;
        if (c.skipAfterAward && AFTER_AWARD.test(sentence)) continue;
        found = { kind: c.kind, label: c.label, page: r.page, quote, rule };
        break;
      }
      if (found) {
        flags.push(found);
        break; // one flag per kind is enough; the seller reads the clause in full
      }
    }
  }

  // A payment term the buyer wrote into the ATC, e.g. "PAYMENT TERM IS 60 DAYS CREDIT AFTER ACCEPT OF MATERIAL".
  let paymentTerm: AtcReview["paymentTerm"];
  for (const r of region) {
    const m = /\bpayment\b[^.]{0,60}?\b(\d{1,3})\s*days?\b/i.exec(r.text);
    if (m && Number(m[1]) > 0 && Number(m[1]) <= 365) {
      paymentTerm = { days: Number(m[1]), page: r.page, quote: clauseAround(r.text, m.index, m.index + m[0].length) };
      break;
    }
  }

  const conflicts = fieldConflicts(region, fields, { page: from.page + 1, index: from.index });
  const contravention = disc.banned.find((b) => /ATC\s+clauses\s+which\s+are\s+in\s+contravention|contravention\s+of\s+clauses/i.test(b.text));

  return {
    disclaimerPage: disc.disclaimerPage,
    banned: disc.banned,
    flags,
    representation: disc.representation,
    paymentTerm,
    conflicts,
    contravention,
  };
}

function isoDay(iso: string | undefined): number | null {
  const [y, m, d] = (iso ?? "").slice(0, 10).split("-").map(Number);
  return y && m && d ? Date.UTC(y, m - 1, d) / 86_400_000 : null;
}

/**
 * Days after publication in which a seller may raise their one representation on a bid. The bid's own number
 * when it prints one ("within 4 days of bid publication"); otherwise GeM's rule by the bid's length, from the
 * GeM seller FAQ (read 15 Dec 2026, https://gem.gov.in/userFaqs/seller): "within 1 day for Bids with Bid duration
 * between 3 to 5 days, within 2 days for Bid duration between 6 to 9 days" and "within 4 days for Bids with Bid
 * duration of 10 or above days". Null when neither is known. A seller can raise it only once per bid.
 */
export function representationDays(
  bidDateISO: string | undefined,
  printedDays: number | null | undefined,
  bidEndISO?: string
): number | null {
  if (printedDays) return printedDays;
  const start = isoDay(bidDateISO);
  const end = isoDay(bidEndISO);
  if (start === null || end === null) return null;
  const length = end - start;
  if (length >= 10) return 4;
  if (length >= 6) return 2;
  if (length >= 3) return 1;
  return null;
}

/**
 * The last day to raise a representation (YYYY-MM-DD): bid date + the bid's printed days, or, given the bid's
 * end date, + GeM's days for a bid of that length (see representationDays).
 */
export function representationDeadline(
  bidDateISO: string | undefined,
  days: number | null | undefined,
  bidEndISO?: string
): string | null {
  const n = representationDays(bidDateISO, days, bidEndISO);
  const start = isoDay(bidDateISO);
  if (!n || start === null) return null;
  return new Date((start + n) * 86_400_000).toISOString().slice(0, 10);
}

/**
 * A polite representation the seller can paste into the bid's Representation window on GeM.
 * GeM-Ready never sends it: the seller reads it, edits it and submits it themselves.
 */
export function representationDraft(input: {
  review: AtcReview;
  bidNumber: string;
  title?: string;
  sellerName?: string;
  signatory?: string;
  designation?: string;
}): string {
  const { review } = input;
  // A clause already quoted as a banned-list flag is not repeated as a bid-field conflict.
  const conflicts = (review.conflicts ?? []).filter((c) => !review.flags.some((f) => f.quote === c.atc.quote));
  const hasFlags = review.flags.length > 0;
  const against =
    hasFlags && conflicts.length ? "the bid details and the bid's Disclaimer" : conflicts.length ? "the bid details" : "the bid's Disclaimer";
  const lines: string[] = [];
  lines.push(`Subject: Representation on Bid No. ${input.bidNumber || "(bid number)"}: ATC clause(s) that may conflict with ${against}`);
  lines.push("");
  lines.push("Respected Sir/Madam,");
  lines.push("");
  const why = [
    hasFlags ? `fall under the clauses listed in the Disclaimer on page ${review.disclaimerPage} of the bid document` : "",
    conflicts.length ? "differ from the Bid Details of this bid" : "",
  ]
    .filter(Boolean)
    .join(", or ");
  lines.push(
    `We are a seller registered on GeM and wish to take part in Bid No. ${input.bidNumber || "(bid number)"}${input.title ? ` (${input.title})` : ""}. ` +
      `We request the buyer to review the following Additional Terms and Conditions. They appear to ${why}.`
  );
  lines.push("");
  review.flags.forEach((f, i) => {
    lines.push(`${i + 1}. ATC clause (page ${f.page}): "${f.quote}"`);
    lines.push(`   Disclaimer item ${f.rule.n} (page ${f.rule.page}): "${f.rule.text}"`);
    lines.push("");
  });
  conflicts.forEach((c, i) => {
    lines.push(`${review.flags.length + i + 1}. ATC clause (page ${c.atc.page}): "${c.atc.quote}"`);
    lines.push(`   Bid Details (page ${c.bidField.page}): ${c.bidField.label}: ${c.bidField.value}`);
    lines.push("");
  });
  const item = review.contravention;
  if (conflicts.length && item) {
    lines.push(`Clauses that differ from the Bid Details appear to fall under Disclaimer item ${item.n} (page ${item.page}): "${item.text}"`);
    lines.push("");
  }
  if (hasFlags)
    lines.push(
      "We request that these clauses be withdrawn or amended through a corrigendum, so that all eligible sellers, including micro and small enterprises, can bid on equal terms."
    );
  if (conflicts.length)
    lines.push(
      `${hasFlags ? "Where" : "As"} an ATC clause differs from the Bid Details, we request the buyer to confirm which requirement applies and to align the two through a corrigendum before bids close.`
    );
  lines.push("");
  lines.push("Thank you.");
  lines.push(input.sellerName || "(seller name)");
  if (input.signatory) lines.push(`${input.signatory}${input.designation ? `, ${input.designation}` : ""}`);
  return lines.join("\n");
}
