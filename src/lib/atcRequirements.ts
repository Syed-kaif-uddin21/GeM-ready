/*
 * Buyer clauses that no fixed rule can foresee: the GeM-Ready rule engine's clause reader, in the app.
 *
 * Every GeM bid carries the buyer's own Additional Terms and Conditions (ATC), free text that differs
 * from bid to bid. A hand-written check per clause can never keep up, so this works in two halves:
 *
 * 1. readAtcRequirements (when the bid PDF is read, no seller data needed, stored with the bid):
 *    split the ATC, from the "Buyer Added" heading to GeM's Disclaimer, and GeM's "Document required
 *    from seller" list into clauses, each with its page; then recognise each clause with the pattern
 *    library (atcPatterns.ts, 81 patterns), which turns it into a requirement of one generic kind:
 *    certificate, document, declaration, minimum turnover, years or net worth, office location,
 *    past government buyers, something only the seller can confirm, or a clause another check covers.
 * 2. evaluateAtcRequirements (in every check, so a new Vault upload changes the answer at once):
 *    one evaluator per kind checks the requirement against the seller's Vault and profile.
 *
 * Nothing is dropped silently. A clause that matches no pattern is listed for the seller to confirm,
 * quoted with its page, unless it is on the boilerplate list (headings, the buyer's own rights, notes to
 * buyers), which never takes a clause that puts a duty or a penalty on the seller. A clause made optional
 * ("preferably", "need not") with no "must" or "shall" never fails a bid.
 *
 * A port of engine/gem_ready_engine/requirements.py (branch feature/python-engine, 96e7afb), which
 * caught 2,268 of 2,269 requirements on 46 held-back bids (engine/tools/measure.py, 10 Dec 2026).
 * Plain pattern matching, no AI. Self-contained (type-only imports) so `node --test` can run it.
 */
import type {
  AtcClause,
  AtcRequirement,
  AtcRequirementKind,
  AtcRequirements,
  AuditCheckResult,
  CompanyProfile,
  RuleStatus,
  TenderSpec,
  VaultDocument,
} from "./types";
import { ATC_BOILERPLATE, ATC_PATTERNS, type AtcPattern } from "./atcPatterns.ts";
import { fixFields, type FixKey } from "./auditFixes.ts";

// --- what makes a clause bind the seller ---------------------------------------------------------

const SELLER = String.raw`\b(?:bidders?|sellers?|suppliers?|contractors?|service\s+providers?|firms?|agency|agencies|OEMs?|vendors?|tenderers?|manufacturers?|dealers?|distributors?|resellers?`;
/** A clause that puts a duty on the seller is never boilerplate, whatever else it says. */
const SELLER_DUTY_RE = new RegExp(
  SELLER +
    String.raw`|L-?1)\b[^.;]{0,90}?\b(?:must|shall|should|required|has\s+to|have\s+to|needs?\s+to|is\s+to|are\s+to|bound|liable|responsib\w+|to\s+(?:submit|upload|provide|furnish|ensure|enclose|attach|deposit|pay|quote|comply))\b`,
  "i"
);
/** Nor is a clause that names a consequence the seller bears. */
const CONSEQUENCE_RE =
  /\b(?:terminat\w*|forfeit\w*|penalt\w*|liquidated|recover\w*|deduct\w*|reject\w*|disqualif\w*|blacklist\w*|debar\w*|suspen\w*|null\s+and\s+void|cancel\w*\s+the\s+(?:contract|order))\b/i;
/** Some boilerplate (notes to buyers) applies only when no seller is named at all. */
const SELLER_NOUN_RE = new RegExp(SELLER + String.raw`)\b`, "i");
const MANDATORY_RE =
  /\b(?:must|shall|mandatory|compulsor\w*|required|should|necessary|essential|needs?\s+to|has\s+to|have\s+to|(?:is|are)\s+to\s+be|to\s+be\s+(?:submitted|uploaded|furnished|provided|enclosed|attached)|to\s+(?:submit|upload|furnish|provide|enclose|attach)|liable\s+(?:to|for)\s+(?:be\s+)?reject\w*|(?:will|shall)\s+(?:be\s+)?(?:rejected|disqualified)|bound\s+to)\b/i;
/** "if any" and "if applicable" qualify a part of a clause, not the clause itself, so they never make it optional. */
const OPTIONAL_RE =
  /\b(?:preferabl[ey]|preferred|desirable|optional|need\s+not|not\s+(?:be\s+)?(?:mandatory|required|necessary|compulsory|needed))\b/i;
/** A clause that only says something is NOT needed, with no "must" or "shall", asks nothing of the seller. */
const NOT_NEEDED_RE = /\b(?:need\s+not|not\s+(?:be\s+)?(?:mandatory|required|necessary|compulsory|needed))\b/i;
const LONG_VALIDITY_RE = /valid\w*[^.;]{0,60}?(?:offer|bid\s+validity|contract|warranty)/i;

// --- the pattern library -------------------------------------------------------------------------

interface CompiledRule {
  id: string;
  group: string;
  kind: AtcRequirementKind;
  title: string;
  params: Record<string, unknown>;
  catalogue: string;
  rx: RegExp;
  unless?: RegExp;
  require?: RegExp;
}

let compiled: CompiledRule[] | null = null;
function rules(): CompiledRule[] {
  if (!compiled) {
    compiled = ATC_PATTERNS.map((r: AtcPattern) => ({
      id: r.id,
      group: r.group ?? "rule:" + r.id,
      kind: r.kind as AtcRequirementKind,
      title: r.title,
      params: r.params ?? {},
      catalogue: r.catalogue ?? "I6",
      rx: new RegExp(r.regex, "i"),
      unless: r.unless ? new RegExp(r.unless, "i") : undefined,
      require: r.require ? new RegExp(r.require, "i") : undefined,
    }));
  }
  return compiled;
}

let boiler: { id: string; rx: RegExp; whole: boolean; both: boolean; noMust: boolean; noSeller: boolean }[] | null = null;
function boilerplate() {
  if (!boiler) {
    boiler = ATC_BOILERPLATE.map((e) => ({
      id: e.id,
      rx: e.whole ? new RegExp(`^(?:${e.regex})$`, "i") : new RegExp(e.regex, "i"),
      whole: Boolean(e.whole),
      both: Boolean(e.both_parties),
      noMust: Boolean(e.no_must),
      noSeller: Boolean(e.no_seller),
    }));
  }
  return boiler;
}

function trimChars(s: string, chars: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && chars.includes(s[a])) a++;
  while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
}

/** The id of the boilerplate entry a clause matches, or null if it may be a requirement. */
export function boilerplateId(text: string): string | null {
  const t = trimChars(text.trim(), " .;:-*&/'\"");
  const duty = SELLER_DUTY_RE.test(t);
  const consequence = CONSEQUENCE_RE.test(t);
  const must = MANDATORY_RE.test(t);
  const seller = SELLER_NOUN_RE.test(t);
  for (const e of boilerplate()) {
    if (e.whole) {
      if (e.rx.test(t)) return e.id;
    } else if (!consequence && !(duty && !e.both) && !(must && e.noMust) && !(seller && e.noSeller) && e.rx.test(t)) {
      return e.id;
    }
  }
  return null;
}

// --- reading the clauses --------------------------------------------------------------------------

const HEADINGS = [/buyer\s+added/i, /additional\s+terms\s+(?:and|&)\s+conditions/i];
const DISCLAIMER_RE = /\bdisclaimer\b/gi;
const SPLIT_RE =
  /(?<!\bno)(?<!\bnos)(?<!\brs)(?<!m\/s)(?<!\bviz)(?<!\bsl)(?<!\bdt)(?<!\bdated)[.;](?=\s|$)|\s(?=\(?\d{1,2}[.)]\s+[A-Za-z])|\s(?=\([a-z]\)\s)|\s(?=Buyer\s+Added\b)|\s(?=\*\s*[A-Za-z])/i;
/** GeM's "Generic" tag starts a new clause; matched case-sensitively, as the engine does. */
const GENERIC_SPLIT_RE = /\s(?=Generic\s+[A-Z])/;

function tidy(s: string): string {
  return s
    .replace(/[ऀ-ॿ‌‍]+/g, " ")
    .replace(/\s\d{1,3}\s*\/\s*\d{1,3}(?=\s)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words seen whole in the document: those not at either end of a line. */
function vocabulary(pages: string[]): Set<string> {
  const words = new Set<string>();
  for (const p of pages) {
    for (const line of (p ?? "").split("\n")) {
      const w = line.match(/[A-Za-z]+/g) ?? [];
      for (const x of w.slice(1, -1)) words.add(x.toLowerCase());
    }
  }
  return words;
}

/** GeM's PDFs wrap lines in the middle of words ("reimbursemen" / "t"). Join the two parts when the
 * whole word appears elsewhere in the document and one part is not a word of its own. */
function mendBreaks(text: string, words: Set<string>): string {
  return text.replace(/([A-Za-z]+)[ \t]*\n[ \t]*([a-z]+)/g, (m, a: string, b: string) =>
    words.has((a + b).toLowerCase()) && !(words.has(a.toLowerCase()) && words.has(b.toLowerCase())) ? a + b : m
  );
}

/** (page number, text) of the buyer's own clauses: from the first heading to the Disclaimer. */
function atcRegion(pages: string[]): [number, string][] {
  const words = vocabulary(pages);
  const flat = pages.map((p) => mendBreaks((p ?? "").replace(/[\r\t\f\v]/g, " "), words));
  let start: [number, number] | null = null;
  for (const rx of HEADINGS) {
    for (let i = 0; i < flat.length && !start; i++) {
      const m = rx.exec(flat[i]);
      if (m) start = [i, m.index];
    }
    if (start) break;
  }
  // No heading found: read the whole bid rather than nothing, so no buyer clause is lost.
  if (!start) start = [0, 0];
  let end: [number, number] | null = null;
  for (let i = start[0]; i < flat.length; i++) {
    DISCLAIMER_RE.lastIndex = i === start[0] ? start[1] : 0;
    const m = DISCLAIMER_RE.exec(flat[i]);
    if (m) {
      end = [i, m.index];
      break;
    }
  }
  if (!end) end = [flat.length - 1, flat[flat.length - 1].length];
  const out: [number, string][] = [];
  for (let i = start[0]; i <= end[0]; i++) {
    const a = i === start[0] ? start[1] : 0;
    const b = i === end[0] ? end[1] : flat[i].length;
    if (b > a) out.push([i + 1, flat[i].slice(a, b)]);
  }
  return out;
}

interface RawClause {
  page: number | null;
  text: string;
  alt: string;
  source: "atc" | "docs_required";
}

/** The buyer's clauses, each with its page. Short pieces are kept too: a dropped piece could be a
 * requirement. 'alt' joins every line break inside a word run, for matching only. */
export function atcClauses(pages: string[]): RawClause[] {
  const clauses: RawClause[] = [];
  for (const [page, text] of atcRegion(pages)) {
    for (const part of text.split(SPLIT_RE)) {
      for (const piece of (part ?? "").split(GENERIC_SPLIT_RE)) {
        const t = tidy(piece).replace(/^\(?(?:\d{1,2}|[a-z])[.)]\s*/, "");
        if (!/[A-Za-z]{2}/.test(t)) continue;
        const alt = tidy(piece.replace(/(?<=[a-z])[ \t]*\n[ \t]*(?=[a-z])/g, ""));
        clauses.push({ page, text: t, alt, source: "atc" });
      }
    }
  }
  return clauses;
}

function fill(s: string, groups: Record<string, string>): string {
  return s.replace(/\{(\w+)\}/g, (_, k: string) => groups[k] ?? "").replace(/\s+/g, " ").trim();
}

function stableJson(o: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
}

/** A short, stable id for a requirement (FNV-1a over the rule and the clause). */
function reqId(source: string, page: number | null, ruleId: string, text: string): string {
  const s = `${ruleId}|${text.toLowerCase().replace(/\s+/g, " ")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${source.slice(0, 3)}-p${page ?? 0}-${h.toString(16).padStart(8, "0").slice(0, 6)}`;
}

function shortTitle(text: string, n = 60): string {
  const cut = text.length <= n ? text : text.slice(0, n).replace(/\s+\S*$/, "") + "…";
  return `"${cut}"`;
}

/**
 * Reads and recognises the buyer's clauses. Needs only the bid: the result is stored with it.
 * docsRequired is GeM's "Document required from seller" list, docsPage the page it is on.
 */
export function readAtcRequirements(
  pages: string[],
  docsRequired?: string[],
  docsPage?: number | null
): AtcRequirements | undefined {
  const raw = pages.length ? atcClauses(pages) : [];
  const atcFound = pages.some((p) => HEADINGS.some((rx) => rx.test(p ?? "")));
  for (const d of docsRequired ?? []) {
    const t = tidy(d);
    raw.push({ page: docsPage ?? null, text: t, alt: t, source: "docs_required" });
  }
  if (!raw.length) return undefined;

  const requirements: AtcRequirement[] = [];
  const clauses: AtcClause[] = [];
  const seen = new Map<string, AtcRequirement>();

  for (const cl of raw) {
    const { text, alt } = cl;
    const clause: AtcClause = { page: cl.page, source: cl.source, text, reqs: [] };
    clauses.push(clause);
    if (cl.source === "docs_required" && /requested\s+in\s+atc/i.test(text)) {
      clause.info = "requested_in_atc";
      continue;
    }
    const hasMust = MANDATORY_RE.test(text);
    const optional = OPTIONAL_RE.test(text) && !hasMust;
    const mandatory = (hasMust || cl.source === "docs_required") && !optional;
    if (cl.source === "atc" && !hasMust && NOT_NEEDED_RE.test(text)) {
      clause.info = "not_needed";
      continue;
    }
    const usedGroups = new Set<string>();
    for (const r of rules()) {
      if (usedGroups.has(r.group)) continue;
      let hay = text;
      let m = r.rx.exec(text);
      if (!m && alt !== text) {
        m = r.rx.exec(alt);
        hay = alt;
      }
      if (!m || (r.unless && r.unless.test(hay)) || (r.require && !r.require.test(hay))) continue;
      usedGroups.add(r.group);
      const groups: Record<string, string> = {};
      for (const [k, v] of Object.entries(m.groups ?? {})) if (v) groups[k] = v;
      const params: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r.params)) {
        params[k] = Array.isArray(v)
          ? v.map((i) => (typeof i === "string" ? fill(i, groups) : i))
          : typeof v === "string"
          ? fill(v, groups)
          : v;
      }
      const key = `${r.kind}|${r.group}|${stableJson(params)}`;
      const prior = seen.get(key);
      if (prior && !["seller_confirm", "declaration", "location"].includes(r.kind)) {
        prior.also_on.push(cl.page);
        clause.reqs.push(prior.id);
        continue;
      }
      const req: AtcRequirement = {
        id: reqId(cl.source, cl.page, r.id, text),
        page: cl.page,
        source: cl.source,
        quote: text,
        rule: r.id,
        kind: r.kind,
        title: fill(r.title, groups),
        params,
        groups,
        mandatory,
        optional,
        catalogue: r.catalogue,
        also_on: [],
      };
      seen.set(key, req);
      requirements.push(req);
      clause.reqs.push(req.id);
    }
    if (!clause.reqs.length) {
      const boilerId = cl.source === "atc" ? boilerplateId(text) : null;
      if (boilerId || optional) {
        clause.info = boilerId ?? "optional";
        continue;
      }
      const req: AtcRequirement = {
        id: reqId(cl.source, cl.page, "", text),
        page: cl.page,
        source: cl.source,
        quote: text,
        rule: null,
        kind: "unrecognised",
        title: shortTitle(text),
        params: {},
        groups: {},
        mandatory,
        optional: false,
        catalogue: "I6",
        also_on: [],
      };
      requirements.push(req);
      clause.reqs.push(req.id);
    }
  }
  return { atc_found: atcFound, whole_bid_read: pages.length > 0 && !atcFound, clauses, requirements };
}

// --- checking the requirements against the seller's records --------------------------------------

type ReqStatus = RuleStatus | "COVERED" | "CONFIRM" | "CONFIRMED" | "INFO";
const EVALUATED = new Set<ReqStatus>(["PASS", "FAIL_FATAL", "VERIFY"]);

interface Outcome {
  status: ReqStatus;
  detail: string;
  title: string;
  values: string;
  formula: string;
  fix?: AuditCheckResult["fix_action"];
  /** Which "What to do" text fits (src/lib/auditFixes.ts); a row without one gets the generic clause fix. */
  fixKey?: FixKey;
  /** PASS only because the seller ticked "I meet this", not from their documents. */
  byYou?: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function displayDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, "0")}-${MONTHS[m - 1]}-${y}`;
}
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
const f2 = (n: number) => n.toFixed(2);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function lakhs(amount?: string, unit?: string): number | null {
  if (!amount) return null;
  const n = Number(amount.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const u = (unit ?? "").toLowerCase();
  if (u.startsWith("cr")) return n * 100;
  if (u.startsWith("la")) return n;
  return n >= 100000 ? n / 100000 : null; // bare rupees; a small bare number is ambiguous
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const STATES = [
  "Jammu & Kashmir", "Himachal Pradesh", "Punjab", "Chandigarh", "Uttarakhand", "Haryana", "Delhi", "Rajasthan",
  "Uttar Pradesh", "Bihar", "Sikkim", "Arunachal Pradesh", "Nagaland", "Manipur", "Mizoram", "Tripura", "Meghalaya",
  "Assam", "West Bengal", "Jharkhand", "Odisha", "Chhattisgarh", "Madhya Pradesh", "Gujarat",
  "Dadra & Nagar Haveli and Daman & Diu", "Maharashtra", "Karnataka", "Goa", "Lakshadweep", "Kerala", "Tamil Nadu",
  "Puducherry", "Andaman & Nicobar Islands", "Telangana", "Andhra Pradesh", "Ladakh",
];
const CITIES = [
  "Bengaluru", "Bangalore", "Mysuru", "Mysore", "Hubballi", "Mangaluru", "Mumbai", "Pune", "Nagpur", "Chennai",
  "Coimbatore", "Hyderabad", "Kolkata", "Ahmedabad", "Surat", "Jaipur", "Lucknow", "Kanpur", "Bhopal", "Indore",
  "Patna", "Ranchi", "Raipur", "Bhubaneswar", "Guwahati", "Kochi", "Thiruvananthapuram", "Visakhapatnam",
  "Vijayawada", "Dehradun", "Shimla", "Srinagar", "Jammu", "Noida", "Gurugram", "Gurgaon", "Ghaziabad", "Faridabad",
];
const PLACES = [...STATES, ...CITIES];
const GOVT_BUYER_RE =
  /\b(?:government|govt|ministry|department|dept|railways?|municipal|corporation|authority|board|institute|university|council|directorate|commission|limited|ltd|psu|bhel|hal|bel|ntpc|ongc|iocl|gail|sail|drdo|isro|army|navy|air\s+force|police|crpf|bsf|iit|nit|aiims)\b/i;
const STOP = new Set([
  "declaration", "undertaking", "certificate", "bidder", "bidders", "shall", "must", "submit", "submitted", "with",
  "from", "that", "this", "their", "annexure", "letterhead", "firm", "will", "should", "upload", "bid",
]);
const normPlace = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ");
const words4 = (s: string) => new Set((s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w)));

interface Ctx {
  company: CompanyProfile;
  vault: VaultDocument[];
  tender: TenderSpec;
  byRule: Map<string, AuditCheckResult>;
  today: string;
  unknown: Set<string>;
  manufacturer: boolean;
  mseExempt: boolean;
  bidEnd: string;
  offerUntil: string;
}

function vaultMatches(x: Ctx, p: Record<string, unknown>): VaultDocument[] {
  const names = ((p.names as string[]) ?? []).filter(Boolean).map((n) => n.toLowerCase());
  const types = new Set((p.doc_types as string[]) ?? []);
  const number = p.number as string | undefined;
  return x.vault.filter((d) => {
    const hay = [d.doc_type, d.title, d.extracted_summary, d.file_name].map((v) => String(v ?? "")).join(" ").toLowerCase();
    if (number) return new RegExp(`\\b${esc(number)}\\b`).test(hay);
    return types.has(d.doc_type) || names.some((n) => new RegExp(`\\b${esc(n)}`).test(hay));
  });
}

/** A clause that wants proof year by year: "in each year", "each of the last three financial years", "year-wise". */
const PER_YEAR_RE = /\b(?:each|every)\s+(?:of\s+the\s+)?(?:(?:last|preceding|previous|past)\s+\w+\s+)?(?:financial\s+)?years?\b|\byear[\s-]?wise\b/i;

/** A clause that wants the paper on the OEM's own letterhead ("Malicious Certificate on OEM Letter Head duly signed & Seal"). */
const OEM_LETTERHEAD_RE = /\bOEM(?:'?s)?\s+letter\s*-?\s*head|letter\s*-?\s*head\s+of\s+(?:the\s+)?(?:OEM|manufacturer)/i;
const PAPER_KINDS = new Set(["certificate", "document", "declaration"]);

/** The other experience patterns: a per-year clause they would pass or cover goes to the seller instead. */
const PER_YEAR_RULES = new Set(["docs_experience", "past_orders_govt"]);
function perYear(req: AtcRequirement, out: Outcome): Outcome {
  if (!req.rule || !PER_YEAR_RULES.has(req.rule) || !PER_YEAR_RE.test(req.quote)) return out;
  if (out.status !== "PASS" && out.status !== "COVERED") return out;
  return {
    ...out,
    status: "VERIFY",
    formula: "the clause asks for proof for each year; the years need your check",
    fixKey: "per_year",
    detail: `${out.detail} This clause asks for proof for each year: check you upload one for every year it names.`.trim(),
  };
}

function evaluate(req: AtcRequirement, x: Ctx): Outcome {
  const { tender: t, company: co } = x;
  const p = req.params;
  const g = req.groups;
  const quote = req.quote;
  const where =
    req.source === "atc"
      ? `The buyer's ATC (p.${req.page ?? "?"})`
      : "GeM's list of documents required from the seller";
  const o: Outcome = { status: "CONFIRM", detail: "", title: req.title, values: "", formula: "" };
  const missing = (): ReqStatus => (req.mandatory ? "FAIL_FATAL" : "VERIFY");
  const covered = (ruleId: string): Outcome => {
    const chk = x.byRule.get(ruleId);
    return chk
      ? { ...o, status: "COVERED", detail: `Checked by '${chk.title}' (${chk.status}).` }
      : {
          ...o,
          status: "CONFIRM",
          detail: `${where} asks for this; GeM-Ready's check for it did not run on this bid. Read the clause and confirm.`,
        };
  };

  switch (req.kind) {
    case "covered":
      if (p.manufacturer_ok && x.manufacturer) {
        return { ...o, status: "PASS", detail: "You make the product yourself, so no OEM authorisation is needed.", values: "Seller type: manufacturer", formula: "seller is the OEM" };
      }
      return covered(String(p.rule ?? ""));

    case "certificate":
    case "document": {
      if (req.kind === "certificate" && p.number === "9001" && t.requires_iso_9001) return covered("RULE_ISO_EXPIRY_WINDOW");
      const hits = vaultMatches(x, p);
      o.formula = "a Vault document matches the name" + (req.kind === "certificate" ? " and is valid on the date the clause needs" : "");
      if (!hits.length) {
        return {
          ...o,
          status: missing(),
          values: "Vault: none found",
          fix: "upload_document",
          fixKey: "doc_missing",
          detail: `${where} asks for ${req.title}. There is none in the Vault: upload it, or ask the buyer through a representation if it does not apply to you.`,
        };
      }
      const names = hits.map((d) => d.title || d.doc_type).join(", ");
      if (req.rule === "experience_proof" && PER_YEAR_RE.test(quote)) {
        // The trap in Trijal Construction v. Union of India (Patna HC, 28 Apr 2026): experience certificates
        // were filed, but not a work order for each year.
        // A matching file cannot show which years it covers, so the seller checks them one by one.
        return {
          ...o,
          status: "VERIFY",
          values: `Vault: ${names}`,
          formula: "the clause asks for proof for each year; the years need your check",
          fixKey: "per_year",
          detail: `${where} asks for proof for each year. ${names} is in the Vault, but GeM-Ready cannot tell which years it covers: check you upload one for every year the clause names.`,
        };
      }
      if (req.kind === "document") {
        const lapsed = hits.some((d) => d.expiry_date && d.expiry_date < x.today);
        return {
          ...o,
          status: lapsed ? "VERIFY" : "PASS",
          fixKey: "doc_expired",
          values: `Vault: ${names}`,
          detail: `${req.title}: ${names} is in the Vault` + (lapsed ? ", but it has expired. Renew it." : "."),
        };
      }
      const until = LONG_VALIDITY_RE.test(quote) && x.offerUntil ? x.offerUntil : x.bidEnd;
      const label = until && until === x.offerUntil && until !== x.bidEnd ? "the offer validity" : "bid opening";
      const dated = hits.filter((d) => d.expiry_date);
      const best = dated.reduce<VaultDocument | null>((a, d) => (!a || (d.expiry_date ?? "") > (a.expiry_date ?? "") ? d : a), null);
      o.values = `Vault: ${names} | expires ${best?.expiry_date ? displayDate(best.expiry_date) : "not recorded"}`;
      if (!best?.expiry_date) {
        return { ...o, status: "VERIFY", fixKey: "cert_no_expiry", detail: `${req.title} is in the Vault with no expiry date recorded. Add it and check it covers ${label}.` };
      }
      if (!until) {
        return { ...o, status: "VERIFY", fixKey: "bid_date_unknown", detail: `${req.title} expires ${displayDate(best.expiry_date)}; the bid end date could not be read to compare.` };
      }
      if (diffDays(until, best.expiry_date) >= 0) {
        return { ...o, status: "PASS", detail: `${req.title} is valid to ${displayDate(best.expiry_date)}, past ${label} (${displayDate(until)}).` };
      }
      return {
        ...o,
        status: missing(),
        fix: "upload_document",
        fixKey: "cert_expired_early",
        detail: `${req.title} expires ${displayDate(best.expiry_date)}, before ${label} (${displayDate(until)}). Upload the renewed one.`,
      };
    }

    case "declaration": {
      const decls = (t.mandatory_declarations ?? []).map((d) => d.toLowerCase());
      const names = ((p.names as string[]) ?? []).filter(Boolean).map((n) => n.toLowerCase());
      const mine = words4(quote);
      const hit = decls.find((d) =>
        names.length ? names.some((n) => d.includes(n)) : [...words4(d)].filter((w) => mine.has(w)).length >= 2
      );
      if (hit) return covered("RULE_MANDATORY_DECLARATIONS");
      return {
        ...o,
        // The library's generic title says nothing on its own; name the declaration by the clause's words.
        title: /^declaration or undertaking$/i.test(req.title) ? `Declaration: ${shortTitle(quote, 48)}` : req.title,
        status: "VERIFY",
        fixKey: "decl_missing",
        values: "Not in the bid's declaration list",
        formula: "clause's declaration is drafted and signed",
        detail: `${where} asks for a declaration that is not in the bid's declaration list: "${quote.slice(0, 140)}". Draft it on your letterhead and sign it.`,
      };
    }

    case "min_turnover": {
      const need = lakhs(g.amount, g.unit);
      const oem = p.who === "oem";
      // A figure the pattern could not read ("of ,") never reaches the title.
      o.title = need !== null ? `${oem ? "OEM a" : "A"}verage turnover of ₹${f2(need)} lakh` : `${oem ? "OEM a" : "A"}verage turnover`;
      const avg = co.avg_turnover_lakhs ?? 0;
      o.formula = (oem ? "OEM " : "") + "average turnover >= the figure in the clause";
      const bidMin = t.min_turnover_lakhs;
      const bidKnown = !x.unknown.has("min_turnover_lakhs");
      if (need === null) return { ...o, status: "VERIFY", fixKey: "turnover_unread", values: "Figure not read", detail: `${where} sets a turnover figure GeM-Ready could not read. Check it.` };
      if (!oem && bidKnown && Math.abs(need - bidMin) < 0.01) return covered("RULE_TURNOVER_MATH");
      if (oem && Math.abs(need - (t.oem_min_turnover_lakhs ?? 0)) < 0.01) return covered("RULE_TURNOVER_MATH");
      if (oem && !x.manufacturer) {
        return { ...o, status: "VERIFY", fixKey: "oem_paper", values: `Asked: ₹${f2(need)}L (OEM)`, detail: `${where} asks the OEM for an average turnover of ₹${f2(need)} lakh. Get the maker's audited figure with the authorisation.` };
      }
      if (avg >= need) {
        return { ...o, status: "PASS", values: `₹${f2(avg)}L >= ₹${f2(need)}L`, detail: `Your average turnover (₹${f2(avg)} lakh) meets the ₹${f2(need)} lakh in the clause.` };
      }
      if (!oem && bidKnown && bidMin > 0 && avg >= bidMin) {
        return {
          ...o,
          status: "VERIFY",
          fixKey: "turnover_conflict",
          values: `Bid details ₹${f2(bidMin)}L vs ATC ₹${f2(need)}L; yours ₹${f2(avg)}L`,
          detail:
            `The bid details ask for ₹${f2(bidMin)} lakh, which your ₹${f2(avg)} lakh meets, but this ATC clause asks for ₹${f2(need)} lakh. ` +
            "GeM's Disclaimer bans ATC clauses that contradict the bid details, yet a court has applied the tender's own clause (Canwork, 2026). " +
            "Ask the buyer which applies through the Representation window, and plan on the ATC figure until they answer.",
        };
      }
      if (x.mseExempt || oem) {
        return {
          ...o,
          status: "VERIFY",
          fixKey: "turnover_oem_relief",
          values: `₹${f2(avg)}L < ₹${f2(need)}L`,
          detail: `Your average turnover (₹${f2(avg)} lakh) is below the ₹${f2(need)} lakh in the clause. The bid's MSE exemption may not reach a figure the ATC sets itself (Canwork, 2026): ask the buyer.`,
        };
      }
      return { ...o, status: missing(), fixKey: "turnover_short", values: `₹${f2(avg)}L < ₹${f2(need)}L`, detail: `Your average turnover (₹${f2(avg)} lakh) is below the ₹${f2(need)} lakh in the clause.` };
    }

    case "min_years": {
      const raw = (g.years ?? "").toLowerCase();
      const years = WORD_NUM[raw] ?? (parseInt(raw, 10) || 0);
      const have = co.years_in_operation ?? 0;
      o.title = `${years} years of experience`;
      o.formula = "years_in_operation >= years in the clause";
      o.values = `${have}y vs ${years}y`;
      if (!x.unknown.has("min_experience_years") && years === t.min_experience_years) return covered("RULE_PAST_WORK_ORDER");
      if (have >= years) return { ...o, status: "PASS", detail: `Your ${have} years in operation meet the ${years} the clause asks for.` };
      if (x.mseExempt) {
        return { ...o, status: "VERIFY", fixKey: "years_relief", detail: `The clause asks for ${years} years; you have ${have}. The bid exempts MSEs from experience: ask the buyer whether that covers this clause.` };
      }
      return { ...o, status: missing(), fixKey: "years_short", detail: `The clause asks for ${years} years of experience; you have ${have}.` };
    }

    case "net_worth": {
      const need = lakhs(g.amount, g.unit);
      const positive = /positive/i.test(quote);
      o.formula = "net worth > 0 (or >= the figure in the clause)";
      o.values = "Net worth: not in profile";
      if (/\bOEM\b/.test(quote) && !x.manufacturer) {
        return { ...o, status: "VERIFY", fixKey: "oem_paper", detail: `${where} asks about the OEM's net worth. Get the maker's audited figure.` };
      }
      return {
        ...o,
        status: "VERIFY",
        fixKey: "net_worth",
        detail: `${where} asks for ${positive || need === null ? "a positive net worth" : `a net worth of ₹${f2(need)} lakh`}. Check it against your audited balance sheet; a CA certificate of net worth is the usual proof.`,
      };
    }

    case "location": {
      const found = PLACES.filter((pl) => new RegExp(`\\b${esc(pl)}\\b`, "i").test(quote));
      if (!found.length) {
        return { ...o, status: "CONFIRM", detail: `${where} asks for an office or service centre: "${quote.slice(0, 140)}". Confirm you have one where it asks.` };
      }
      const addresses = normPlace(co.registered_address ?? "");
      const have = found.filter((pl) => addresses.includes(normPlace(pl)));
      o.title = `Office or service centre in ${found.join(", ")}`;
      o.formula = "a profile address names the place in the clause";
      o.values = `Asked: ${found.join(", ")} | Profile: ${have.length ? "match" : "no match"}`;
      if (have.length) return { ...o, status: "PASS", detail: `Your profile has an address in ${have[0]}.` };
      return {
        ...o,
        status: missing(),
        fixKey: "office_missing",
        detail: `${where} asks for an office or service centre in ${found.join(", ")}, and no address in your profile is there. If you have one there, add its address to your profile.`,
      };
    }

    case "past_buyers": {
      const raw = (g.count ?? "").toLowerCase();
      const n = WORD_NUM[raw] ?? (/^\d+$/.test(raw) ? Number(raw) : 0);
      const buyers = new Set(
        x.vault.filter((d) => d.doc_type === "work_order" && d.buyer_name).map((d) => (d.buyer_name ?? "").trim())
      );
      const govt = [...buyers].filter((b) => GOVT_BUYER_RE.test(b)).sort();
      o.title = `Supplies to ${n} government buyers`;
      o.formula = "distinct government buyers on work orders >= count in the clause";
      o.values = `Government buyers on your work orders: ${govt.length}`;
      if (n && govt.length >= n) return { ...o, status: "PASS", detail: `Your work orders show ${govt.length} government buyers (${govt.join(", ")}).` };
      return {
        ...o,
        status: "VERIFY",
        fixKey: "buyers_add",
        detail: `${where} asks for supplies to ${n || "several"} government buyers; your work orders show ${govt.length}. Add the buyer's name to each work order in the Vault.`,
      };
    }

    case "unrecognised": {
      const why = req.mandatory ? "it reads as a requirement" : "it is not on the boilerplate list, so it may bind you";
      return { ...o, status: "CONFIRM", detail: `No rule matches this clause, and ${why}: "${quote.slice(0, 160)}". Read it and confirm you meet it.` };
    }

    default:
      // seller_confirm: something only the seller can judge (warranty, delivery, samples ...).
      if (req.optional) {
        return { ...o, status: "INFO", detail: `${where}: "${quote.slice(0, 160)}". The clause makes this optional, so there is nothing to confirm.` };
      }
      return { ...o, status: "CONFIRM", detail: `${where}: "${quote.slice(0, 160)}". Only you can confirm this: tick it once you have checked you can meet it.` };
  }
}

function lead(req: { source: string; page: number | null }): { kn: string; hi: string } {
  return req.source === "atc"
    ? { kn: `ಖರೀದಿದಾರರ ATC ಷರತ್ತು, ಪುಟ ${req.page ?? "?"}. ವಿವರ (English):`, hi: `खरीदार की ATC शर्त, पृष्ठ ${req.page ?? "?"}। विवरण (English):` }
    : { kn: "GeM ಕೇಳುವ ದಾಖಲೆಗಳ ಪಟ್ಟಿ. ವಿವರ (English):", hi: "GeM की आवश्यक दस्तावेज़ सूची। विवरण (English):" };
}

/**
 * How much a clause the seller must confirm matters, so the list starts with what can lose the bid.
 *  sink:  what the bid is judged on at technical evaluation: documents to upload, the offered product's
 *         specification and data sheet, samples, service presence, Make in India, EMD or its exemption.
 *  read:  no rule could place the clause, so we cannot say: read it.
 *  order: terms of the order the seller accepts by bidding (warranty, delivery, taxes, inspection, payment,
 *         penalties). They bind the contract; they rarely decide who qualifies.
 * Measured 16 Dec 2026 on 64 public bids: a median of 9.5 "sink", 9 "read" and 18 "order" items per bid.
 */
export type AtcTier = "sink" | "read" | "order";
const SINK_RULES = new Set([
  "local_office", "service_presence", "make_in_india", "samples", "site_visit", "one_bid", "make_model",
  "datasheet", "spec_compliance", "attached_document", "all_documents", "emd_terms", "toll_free",
  // IIM Mumbai GEM/2025/B/6328169: PKS COMPUTER was disqualified for a malicious-code certificate not on the
  // OEM's letterhead; MASCOM for the escalation matrix, service centre list and toll-free number.
  "malicious_code", "escalation_matrix",
]);
export function atcTier(rule: string | null | undefined): AtcTier {
  if (!rule) return "read";
  return SINK_RULES.has(rule) ? "sink" : "order";
}
const TIER_RANK: Record<AtcTier, number> = { sink: 0, read: 1, order: 2 };

/** What the evaluation found, per requirement and in total (for the check list and for tests). */
export interface AtcEvaluation {
  checks: AuditCheckResult[];
  statuses: Record<string, ReqStatus>;
  counts: { checked: number; covered: number; to_confirm: number; confirmed: number; info: number };
  open: number;
}

/**
 * Checks each recognised requirement against the seller's records and returns the checks to add:
 * one per requirement that can be judged from the records, and one that accounts for every clause.
 * `checks` are the app's own checks so far, so a clause they already cover is not checked twice.
 */
export function evaluateAtcRequirements(
  spec: AtcRequirements,
  input: { company: CompanyProfile; vault: VaultDocument[]; tender: TenderSpec; checks: AuditCheckResult[]; today?: string }
): AtcEvaluation {
  const { tender } = input;
  const unknown = new Set<string>(tender.unknown_fields ?? []);
  const udyam = input.vault.some((d) => d.doc_type === "udyam");
  const windowUnknown = unknown.has("bid_end_date") || unknown.has("bid_validity_days");
  const x: Ctx = {
    company: input.company,
    vault: input.vault,
    tender,
    byRule: new Map(input.checks.map((c) => [c.rule_id, c])),
    today: input.today ?? localToday(),
    unknown,
    manufacturer: input.company.seller_type === "manufacturer",
    mseExempt: Boolean(tender.mse_exempt_turnover_experience) && udyam,
    bidEnd: unknown.has("bid_end_date") ? "" : tender.bid_end_date,
    offerUntil: windowUnknown ? "" : addDays(tender.bid_end_date, tender.bid_validity_days),
  };
  const confirmed = new Set(tender.atc_confirmed ?? []);
  const outcomes = new Map<string, Outcome>();
  for (const req of spec.requirements) {
    const out = perYear(req, evaluate(req, x));
    // The paper must come from the OEM on its letterhead: say so in the row, and tell the seller to ask the OEM.
    if (PAPER_KINDS.has(req.kind) && OEM_LETTERHEAD_RE.test(req.quote)) {
      if (!/letterhead/i.test(out.title)) out.title = `${out.title} on the OEM's letterhead`;
      if (out.fixKey === "doc_missing" || out.fixKey === "decl_missing" || out.fixKey === "cert_expired_early" || out.fixKey === "doc_expired") out.fixKey = "oem_letterhead";
    }
    if (confirmed.has(req.id)) {
      if (out.status === "CONFIRM") out.status = "CONFIRMED";
      else if (out.status === "VERIFY") {
        out.status = "PASS";
        out.detail += " You confirmed this.";
        out.byYou = true;
      }
    }
    outcomes.set(req.id, out);
  }

  const counts = { checked: 0, covered: 0, to_confirm: 0, confirmed: 0, info: 0 };
  for (const cl of spec.clauses) {
    const st = new Set(cl.reqs.map((id) => outcomes.get(id)?.status));
    if ([...st].some((s) => s && EVALUATED.has(s))) counts.checked++;
    else if (st.has("COVERED")) counts.covered++;
    else if (st.has("CONFIRM")) counts.to_confirm++;
    else if (st.has("CONFIRMED")) counts.confirmed++;
    else counts.info++;
  }

  const checks: AuditCheckResult[] = [];
  for (const req of spec.requirements) {
    const out = outcomes.get(req.id)!;
    if (!EVALUATED.has(out.status)) continue;
    const ref = req.source === "atc" ? `Buyer ATC (p.${req.page ?? "?"})` : "Document required from seller";
    const l = lead(req);
    checks.push({
      rule_id: `ATC_REQ_${req.id.toUpperCase().replace(/-/g, "_")}`,
      category: "Buyer ATC",
      title: out.title,
      status: out.status as RuleStatus,
      source_page: req.page ?? 1,
      clause_ref: ref,
      is_atc_override: req.source === "atc",
      quote: req.quote,
      takeaway: out.values || out.title,
      requirement_summary: out.title,
      vault_summary: out.values || undefined,
      deterministic_formula: out.formula || "see the clause",
      evaluated_values: out.values,
      explanation_en: out.detail,
      explanation_kn: `${l.kn} ${out.detail}`,
      explanation_hi: `${l.hi} ${out.detail}`,
      fix_action: out.fix,
      ...(out.status === "PASS" ? {} : fixFields(out.fixKey ?? "clause_generic", { page: req.page ?? "?" })),
      ...(out.byYou ? { seller_confirmed: true } : {}),
    });
  }

  // What can lose the bid first, then what no rule placed, then the terms of the order.
  const open = spec.requirements
    .filter((r) => outcomes.get(r.id)?.status === "CONFIRM")
    .sort((a, b) => TIER_RANK[atcTier(a.rule)] - TIER_RANK[atcTier(b.rule)]);
  // A bid often prints the same clause more than once: the seller reads and ticks it once.
  const grouped = new Map<string, NonNullable<AuditCheckResult["atc_items"]>[number]>();
  for (const r of spec.requirements) {
    const st = outcomes.get(r.id)?.status;
    if (st !== "CONFIRM" && st !== "CONFIRMED") continue;
    const key = r.quote.toLowerCase().replace(/\W+/g, " ").trim();
    const g = grouped.get(key) ?? { ids: [], pages: [], quote: r.quote, confirmed: true, tier: atcTier(r.rule) };
    g.ids.push(r.id);
    const t = atcTier(r.rule);
    if (TIER_RANK[t] < TIER_RANK[g.tier ?? "order"]) g.tier = t;
    if (!g.pages.includes(r.page)) g.pages.push(r.page);
    g.confirmed = g.confirmed && st === "CONFIRMED";
    grouped.set(key, g);
  }
  const items = [...grouped.values()].sort((a, b) => TIER_RANK[a.tier ?? "read"] - TIER_RANK[b.tier ?? "read"]);
  const openItems = items.filter((i) => !i.confirmed).length;
  const n = spec.clauses.length;
  const parts = [
    `${counts.checked} checked against your records`,
    `${counts.covered} covered by the checks above`,
    `${counts.to_confirm} for you to confirm`,
    `${counts.confirmed} confirmed by you`,
    `${counts.info} information only`,
  ].filter((s) => !s.startsWith("0 "));
  const named = [...new Set(open.map((r) => (r.page ? `${r.title} (p.${r.page})` : r.title)))];
  const listing = named.slice(0, 5).join("; ");
  const more = named.length > 5 ? ` and ${named.length - 5} more` : "";
  const sinkOpen = items.filter((i) => !i.confirmed && i.tier === "sink").length;
  const summary =
    `GeM-Ready read ${n} buyer clauses: ${parts.join(", ")}.` +
    (open.length
      ? (sinkOpen ? ` ${sinkOpen} of them can sink your bid; start there.` : "") +
        ` Still to confirm: ${listing}${more}.` +
        (openItems < open.length ? ` Some clauses appear more than once in the bid: ${openItems} different ones are left to read.` : "")
      : " Nothing is left open.");
  const first = open[0];
  checks.push({
    rule_id: "RULE_ATC_COVERAGE",
    category: "Buyer ATC",
    title: "Buyer Clauses Only You Can Confirm",
    status: open.length ? "VERIFY" : "PASS",
    source_page: first?.page ?? spec.clauses[0]?.page ?? 1,
    clause_ref: "Buyer ATC",
    is_atc_override: true,
    quote: first?.quote ?? "",
    takeaway: open.length ? `${openItems} buyer clauses to read and confirm` : `All ${n} buyer clauses accounted for`,
    requirement_summary: "Every buyer clause is checked, covered by a check, confirmed by you, or information only",
    vault_summary: `${openItems} to confirm, of ${n} clauses read`,
    deterministic_formula: "every buyer clause is checked, covered by a check, confirmed by the seller, or information only",
    evaluated_values: `${open.length} open of ${n} clauses`,
    explanation_en: summary,
    explanation_kn: `ಖರೀದಿದಾರರ ${n} ಷರತ್ತುಗಳನ್ನು ಓದಲಾಗಿದೆ; ${open.length} ನೀವು ಖಚಿತಪಡಿಸಬೇಕು. ವಿವರ (English): ${summary}`,
    explanation_hi: `खरीदार की ${n} शर्तें पढ़ी गईं; ${open.length} की पुष्टि आपको करनी है। विवरण (English): ${summary}`,
    ...(open.length ? fixFields("coverage", { page: first?.page ?? spec.clauses[0]?.page ?? "?" }) : {}),
    atc_items: items,
  });

  const statuses: Record<string, ReqStatus> = {};
  for (const [id, out] of outcomes) statuses[id] = out.status;
  return { checks, statuses, counts, open: open.length };
}
