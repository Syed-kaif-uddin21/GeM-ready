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
 * Plain pattern matching, no AI. Self-contained (type-only imports) so `node --test` can run it.
 */
import type { AtcBannedItem, AtcFlag, AtcFlagKind, AtcReview } from "./types";

interface Concept {
  kind: AtcFlagKind;
  label: string;
  /** What to look for in the buyer's clauses. */
  atc: RegExp;
  /** A clause that matches this as well is not flagged (for example "or equivalent Indian standard"). */
  unless?: RegExp;
  /** Which item of GeM's banned list covers it. */
  banned: RegExp;
}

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
    unless: /make\s+in\s+india/i,
    banned: /\bbrand\b|\bmake\b/i,
  },
  {
    kind: "physical_docs",
    label: "Wants documents on paper to qualify",
    atc: /\bhard\s*cop(?:y|ies)\b|\bphysical(?:ly)?\s+(?:cop(?:y|ies)|form|submission|documents?)\b|\b(?:by|through)\s+(?:speed\s+|registered\s+)?(?:post|courier)\b|\bsealed\s+(?:cover|envelope)\b|\bsubmit(?:ted)?\s+in\s+person\b/i,
    banned: /physical\s+form/i,
  },
  {
    kind: "samples",
    label: "Asks for samples with the bid or before evaluation",
    atc: /\bsamples?\b[^.]{0,100}?(?:\bsubmit|along\s+with|with\s+(?:the\s+)?(?:bid|offer)|before\s+(?:the\s+)?(?:bid|technical|opening)|\bapprov|\bevaluat)|\b(?:submit|furnish|provide|send)\w*\s+(?:the\s+|a\s+|one\s+)?samples?\b/i,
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
    unless: /\btraders?\b|\bresellers?\b/i,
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
  let b = end;
  const ceil = Math.min(text.length, end + 220);
  // Stop at the clause's full stop, but not at the one in "No. 1674225B", "Rs. 500" or "M/s. ABC".
  while (b < ceil && !(text[b] === ";" || (text[b] === "." && !/\b(?:no|nos|rs|m\/s|viz|sl|dt|dated)$/i.test(text.slice(Math.max(0, b - 6), b))))) b++;
  return tidy(text.slice(a, Math.min(text.length, b + 1))).replace(/^\d{1,2}\.\s*/, "");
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

/**
 * Reviews the buyer's ATC in a GeM bid. Returns null when the bid has no GeM disclaimer list
 * (not a GeM-format bid, or a scan), because then there is nothing official to compare with.
 */
export function reviewAtc(pages: string[]): AtcReview | null {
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
        if (c.unless && c.unless.test(quote)) continue;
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

  return {
    disclaimerPage: disc.disclaimerPage,
    banned: disc.banned,
    flags,
    representation: disc.representation,
    paymentTerm,
  };
}

/** The last day to raise a representation, when the bid gives a limit: bid date + N days (YYYY-MM-DD). */
export function representationDeadline(bidDateISO: string | undefined, days: number | null | undefined): string | null {
  if (!bidDateISO || !days) return null;
  const [y, m, d] = bidDateISO.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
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
  const lines: string[] = [];
  lines.push(`Subject: Representation on Bid No. ${input.bidNumber || "(bid number)"}: ATC clause(s) that may conflict with the bid's Disclaimer`);
  lines.push("");
  lines.push("Respected Sir/Madam,");
  lines.push("");
  lines.push(
    `We are a seller registered on GeM and wish to take part in Bid No. ${input.bidNumber || "(bid number)"}${input.title ? ` (${input.title})` : ""}. ` +
      `We request the buyer to review the following Additional Terms and Conditions. They appear to fall under the clauses listed in the Disclaimer on page ${review.disclaimerPage} of the bid document.`
  );
  lines.push("");
  review.flags.forEach((f, i) => {
    lines.push(`${i + 1}. ATC clause (page ${f.page}): "${f.quote}"`);
    lines.push(`   Disclaimer item ${f.rule.n} (page ${f.rule.page}): "${f.rule.text}"`);
    lines.push("");
  });
  lines.push(
    "We request that these clauses be withdrawn or amended through a corrigendum, so that all eligible sellers, including micro and small enterprises, can bid on equal terms."
  );
  lines.push("");
  lines.push("Thank you.");
  lines.push(input.sellerName || "(seller name)");
  if (input.signatory) lines.push(`${input.signatory}${input.designation ? `, ${input.designation}` : ""}`);
  return lines.join("\n");
}
