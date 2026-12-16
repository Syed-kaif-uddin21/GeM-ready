/*
 * The rejection ledger: what GeM-Ready learns after the bid.
 *
 * Before the bid, GeM-Ready checks the bid against the seller's documents. After it, the seller tells us
 * the result, in the words GeM showed them. This file:
 *  - places that reason against our own rules (plain patterns, no AI), and compares it with what our check
 *    said before the bid: we warned you, we missed it, you ticked it yourself, or no rule covers it yet;
 *  - says whether a representation is worth raising, before drafting one. GeM gives a disqualified bidder one
 *    representation within 48 hours after technical evaluation (GeM seller FAQ, read 15 Dec 2026). Buyers have refused
 *    new documents sent with a representation, and the Delhi High Court upheld a disqualification where a fresh CA
 *    certificate came with it (Attal Plastics, 6 May 2025), so the draft points only to documents already uploaded;
 *  - gives back the buyer's record: what sellers were rejected for by this buyer, as counts only, once enough
 *    reports exist that no single seller can be picked out;
 *  - lists every rejection no rule caught, for a person to turn into a rule and a test that must pass before
 *    the next release. A test pins one wording: a new wording of the same reason can still slip through.
 *
 * It also holds the court cases our rules are built from, so a flag can show a real bid lost on it.
 *
 * The refund is a demo: no money is taken or refunded. A verdict or a draft is never legal advice: the buyer,
 * GeM or a court decides. Self-contained (type-only imports) so `node --test` runs it.
 */
import type { AuditCheckResult, RuleStatus } from "./types";

/* ------------------------------------------------------------------ court cases */

/** How our check fares on a real rejection: caught, flagged for the seller to act, partly, or not (yet). */
export type CaseCover = "caught" | "flagged" | "partly" | "no_rule_yet" | "outside_documents";

export interface LedgerCase {
  id: string;
  name: string;
  court: string;
  /** ISO date of the judgment or order. */
  date: string;
  url: string;
  /** "judgment" or "order": we read the court's own text. "summary": a legal-news summary only. */
  source: "judgment" | "order" | "summary";
  bid?: string;
  buyer: string;
  /** What sank the bid, in plain words. */
  lost: string;
  /** The reason the buyer gave, where the case records it. */
  reason?: string;
  /** Our reason kinds (see REASON_KINDS) this case belongs to. */
  kinds: string[];
  cover: CaseCover;
  /** Did the bidder lose in court? */
  lostInCourt: boolean;
}

export const COURT_CASES: LedgerCase[] = [
  {
    id: "canwork",
    name: "Canwork Amenities v. Union of India",
    court: "Rajasthan High Court",
    date: "2026-09-16",
    url: "https://indiankanoon.org/doc/168731019/",
    source: "judgment",
    bid: "GEM/2026/B/7631777",
    buyer: "North Western Railway, Jodhpur",
    lost: "Relied on the bid page’s “MSE relaxation for turnover: Yes”; the bid’s own turnover clause gave small firms no exemption, and the court read the tender as a whole.",
    reason: "fails to qualify in Financial Turnover criterion",
    kinds: ["turnover", "mse_relief"],
    cover: "caught",
    lostInCourt: true,
  },
  {
    id: "masjid_moth",
    name: "Masjid Moth Cable Network v. Union of India",
    court: "Delhi High Court",
    date: "2026-08-31",
    url: "https://lawlens.in/stories/a-bidder-accepting-tender-conditions-is-estopped-from-challenging-them-after-disqualificat-541ba400032941208c1c84ec35f6d601/",
    source: "summary",
    bid: "GEM/2025/B/6030488",
    buyer: "Army Hospital (R&R), Ministry of Defence",
    lost: "Reported: the bid page said OEM turnover ₹100 lakh; the buyer’s terms said ₹100 crore. Reported holding: by bidding, it had accepted the terms.",
    kinds: ["turnover", "emd"],
    cover: "flagged",
    lostInCourt: true,
  },
  {
    id: "trijal",
    name: "Trijal Construction v. Union of India",
    court: "Patna High Court",
    date: "2026-04-28",
    url: "https://www.livelaw.in/pdf_upload/2026/05/14/cwjc-12740-final-673887.pdf",
    source: "order",
    bid: "GEM/2025/B/5878504",
    buyer: "BSNL, Patna",
    lost: "Experience certificates uploaded without the work order for each year.",
    kinds: ["experience"],
    cover: "partly",
    lostInCourt: true,
  },
  {
    id: "vertel",
    name: "Vertel Digital v. Central Reserve Police Force",
    court: "Delhi High Court",
    date: "2026-09-16",
    url: "https://delhihighcourt.nic.in/app/showFileJudgment/75916092026CW128452026_175957.pdf",
    source: "judgment",
    bid: "GEM/2025/B/6982301",
    buyer: "Central Reserve Police Force",
    lost: "A state police suspension not declared in the non-debarment undertaking.",
    reason: "unresponsive for submitting false declaration",
    kinds: ["declaration"],
    cover: "partly",
    lostInCourt: false,
  },
  {
    id: "digitech",
    name: "Digitech Call System v. India Post Payments Bank",
    court: "Delhi High Court",
    date: "2026-02-17",
    url: "https://delhihighcourt.nic.in/app/showFileJudgment/59417022026CW150352025_185416.txt",
    source: "judgment",
    bid: "GEM/2025/B/6646167",
    buyer: "India Post Payments Bank",
    lost: "The bid said MSE and startup relaxations were not provided (₹50 crore turnover); the court accepted the buyer’s exception for critical operations.",
    kinds: ["turnover", "experience", "mse_relief"],
    cover: "caught",
    lostInCourt: true,
  },
  {
    id: "bothra",
    name: "Bothra Shipping Services v. Union of India (NSIC)",
    court: "Delhi High Court",
    date: "2026-01-13",
    url: "https://delhihighcourt.nic.in/app/showFileJudgment/59413012026CW83972025_174103.pdf",
    source: "judgment",
    buyer: "National Small Industries Corporation",
    lost: "Letters of award or work-completion certificates not uploaded with the bid; sent later, not accepted.",
    reason: "non-submission of copies of relevant letters of acceptance/award or Work Completion Certificate",
    kinds: ["experience", "documents"],
    cover: "partly",
    lostInCourt: true,
  },
  {
    id: "manjeet",
    name: "Manjeet Plastic Industries v. Union of India (NSIC)",
    court: "Delhi High Court",
    date: "2025-05-06",
    url: "https://delhihighcourt.nic.in/app/showFileJudgment/59406052025CW20102025_152001.txt",
    source: "judgment",
    buyer: "National Small Industries Corporation",
    lost: "Invoices to a single buyer filed as retail sales; documents re-filed later were not accepted.",
    reason: "invoices to one vendor not valid as retail experience",
    kinds: ["experience"],
    cover: "no_rule_yet",
    lostInCourt: true,
  },
  {
    id: "mk_jee",
    name: "M K Jee Traders v. Government of NCT of Delhi",
    court: "Delhi High Court",
    date: "2025-10-28",
    url: "https://delhihighcourt.nic.in/app/showFileJudgment/59428102025CW162222025_144907.txt",
    source: "judgment",
    bid: "GEM/2025/B/6516763",
    buyer: "Sanjay Gandhi Memorial Hospital, Delhi",
    lost: "Bid filed from the same IP address as another bidder (a shared consultant).",
    reason: "bid submitted from the same IP address as another bidder",
    kinds: ["ip_address"],
    cover: "outside_documents",
    lostInCourt: true,
  },
];

/* ------------------------------------------------------------------ reason kinds */

/**
 * A kind of rejection reason, and the GeM-Ready checks that look for it before the bid. `rules` are
 * audit rule ids (RULE_*) and buyer-clause requirement ids (ATC_REQ_*), matched as prefixes.
 */
export interface ReasonKind {
  id: string;
  label: string;
  rx: RegExp;
  rules: string[];
  /**
   * True when this kind is a document reason that no pre-bid rule looks for yet. It has no rules, but it is not
   * "outside": the ledger queues it as new, for a person to turn into a rule. A kind with no rules and no flag
   * is outside any document check.
   */
  noRuleYet?: boolean;
}

export const REASON_KINDS: ReasonKind[] = [
  {
    id: "turnover",
    label: "Turnover",
    rx: /turn\s?over|financial\s+(?:criteri(?:on|a)|standing|capacity|eligibility)|\bnet\s*worth\b|balance\s+sheet|profit\s+(?:and|&)\s+loss/i,
    rules: ["RULE_TURNOVER_MATH", "ATC_REQ_TURNOVER", "ATC_REQ_DOCS_TURNOVER", "ATC_REQ_NET_WORTH", "ATC_REQ_BALANCE_SHEET", "ATC_REQ_CA_CERT", "RULE_CA_UDIN"],
  },
  {
    id: "experience",
    label: "Experience or past work",
    rx: /experience|past\s+(?:performance|orders?|supplies|work)|similar\s+(?:work|nature)|work\s+orders?|purchase\s+orders?|completion\s+certificate|\bWCC\b|letters?\s+of\s+(?:acceptance|award)|\bLoAs?\b|retail\s+(?:sales?|experience)|invoices?|letters?\s+from\s+(?:at\s+least\s+)?\d+\s+organi[sz]ations|only\s+for\s+(?:one|two|three|\d+)\s+years?|\(\s*\d+\s+years?\s*\)/i,
    rules: ["RULE_PAST_WORK_ORDER", "ATC_REQ_EXPERIENCE", "ATC_REQ_DOCS_EXPERIENCE", "ATC_REQ_PAST_ORDERS_GOVT", "ATC_REQ_PAST_GOVT_BUYERS", "ATC_REQ_COMPLETION_CERTS"],
  },
  {
    id: "mse_relief",
    label: "MSE or startup relief",
    rx: /\bMSEs?\b|\bMSMEs?\b|udyam|start-?ups?|DPIIT|exemption\s+(?:not|claimed)|relaxation/i,
    rules: ["RULE_UDYAM_NIC", "RULE_ATC_FIELD_CONFLICTS", "ATC_REQ_UDYAM", "ATC_REQ_MSE_TERMS"],
  },
  {
    id: "emd",
    label: "EMD or bid security",
    rx: /\bEMD\b|earnest\s+money|bid\s+secur(?:ity|ing)/i,
    rules: ["RULE_ATC_OEM_EMD", "ATC_REQ_EMD_TERMS", "ATC_REQ_BID_SECURING"],
  },
  {
    id: "oem",
    label: "OEM authorisation",
    rx: /\bMAF\b|(?:OEM|manufacturer'?s?)\s+authori[sz]ation|authori[sz]ation\s+(?:certificate|letter)/i,
    rules: ["RULE_ATC_OEM_EMD", "ATC_REQ_OEM_AUTHORISATION", "ATC_REQ_TURNOVER"],
  },
  {
    id: "declaration",
    label: "Declarations and undertakings",
    rx: /declaration|undertaking|debar|black-?list|suspen(?:ded|sion)|banned|integrity\s+pact/i,
    rules: ["RULE_MANDATORY_DECLARATIONS", "ATC_REQ_NON_DEBARMENT", "ATC_REQ_DECLARATION", "ATC_REQ_INTEGRITY_PACT", "ATC_REQ_LAND_BORDER"],
  },
  {
    id: "certificate",
    label: "A certificate or licence",
    rx: /\bISO\b|\bBIS\b|\bNABL\b|\bFSSAI\b|licen[cs]e|certificat(?:e|ion)\s+(?:not|expired|invalid|missing)|expired|validity/i,
    rules: ["RULE_ISO_EXPIRY_WINDOW", "ATC_REQ_ISO", "ATC_REQ_BIS", "ATC_REQ_NABL", "ATC_REQ_TRADE_LICENCE", "ATC_REQ_DRUG_LICENCE", "ATC_REQ_FSSAI", "ATC_REQ_LABOUR_LICENCE", "ATC_REQ_PSARA", "ATC_REQ_FACTORY_LICENCE"],
  },
  {
    id: "identity",
    label: "PAN, GST or registration",
    rx: /\bPAN\b(?!\s+India)|\bGST(?:IN)?\b|\bE(?:PF|SI)C?O?\b|registration\s+(?:certificate|not)|\bITR\b|income\s+tax\s+return/i,
    rules: ["RULE_IDENTITY_PAN_GST", "ATC_REQ_PAN_GST", "ATC_REQ_ITR", "ATC_REQ_EPF_ESIC"],
  },
  {
    id: "make_in_india",
    label: "Make in India",
    rx: /make\s+in\s+india|\bMII\b|local\s+content|class[-\s]?I{1,2}\b/i,
    rules: ["ATC_REQ_MAKE_IN_INDIA"],
  },
  {
    id: "technical",
    label: "Technical specification or samples",
    rx: /specification|technical(?:ly)?\s+(?:non[-\s]?(?:compliant|responsive)|not\s+(?:meeting|compliant|suitable))|(?:does|do)\s+not\s+(?:fully\s+)?compl(?:y|ies)|technical\s+requirements?|data\s?sheet|brochure|samples?/i,
    rules: ["ATC_REQ_SPEC_COMPLIANCE", "ATC_REQ_DATASHEET", "ATC_REQ_SAMPLES", "ATC_REQ_TYPE_TEST"],
  },
  {
    id: "documents",
    label: "A document missing or not readable",
    rx: /not\s+(?:been\s+)?(?:uploaded|submitted|attached|provided|legible|readable)(?!\s+(?:the\s+)?representation)|not\s+enclosed|supporting\s+documents|failed\s+to\s+(?:submit|upload)|non[-\s]?submission|missing|incomplete|illegible/i,
    rules: ["RULE_PACKET_SEQUENCE", "ATC_REQ_ALL_DOCUMENTS", "ATC_REQ_ATTACHED_DOCUMENT", "RULE_ATC_COVERAGE"],
  },
  {
    id: "letterhead_papers",
    label: "Supporting papers on the OEM's letterhead",
    rx: /letter\s*head|malicious\s+(?:certificate|code)|escalation\s+matrix|toll\s*free\s+number/i,
    rules: ["ATC_REQ_MALICIOUS_CODE", "ATC_REQ_ESCALATION_MATRIX", "ATC_REQ_TOLL_FREE", "ATC_REQ_SERVICE_PRESENCE"],
  },
  {
    id: "offices",
    label: "Offices or presence across India",
    rx: /\bPAN\s+India\b|registered\s+offices?|\boffices?\s+in\s+India/i,
    rules: ["ATC_REQ_LOCAL_OFFICE", "ATC_REQ_SERVICE_PRESENCE"],
  },
  /* Document reasons no pre-bid rule checks yet: the ledger queues them as new (a person turns them into rules). */
  {
    id: "past_order_size",
    label: "A past order of a stated size or quantity",
    rx: /previously\s+executed\s+order|\b\d+\s*(?:TB|PB)\b/i,
    rules: [],
    noRuleYet: true,
  },
  {
    id: "solution_size_limit",
    label: "A size or rack limit on the proposed solution",
    rx: /\b\d+\s*U\b|\bracks?\b|rack\s+units?/i,
    rules: [],
    noRuleYet: true,
  },
  /* Outside any document check: no seller document could have caught these before the bid. */
  {
    id: "ip_address",
    label: "Same IP address as another bidder",
    rx: /\bIP\s*address|same\s+(?:IP|device|system|computer)/i,
    rules: [],
  },
  {
    id: "presentation_not_attended",
    label: "Presentation or demonstration not attended",
    rx: /did\s+not\s+attend|not\s+attended/i,
    rules: [],
  },
  {
    id: "score_below_cutoff",
    label: "Technical or QCBS score below the cut-off",
    rx: /minimum\s+qualifying\s+(?:score|marks)|(?:score|marks)\s+(?:below|less\s+than|lower\s+than)\s+\d+|(?:below|less\s+than)\s+\d+\s+marks|cut-?off\s+(?:score|marks)/i,
    rules: [],
  },
  {
    id: "lack_of_understanding",
    label: "Committee found a lack of understanding",
    rx: /lack\s+of\s+understanding/i,
    rules: [],
  },
  {
    id: "did_not_participate",
    label: "Did not participate",
    rx: /did\s+not\s+participate/i,
    rules: [],
  },
  {
    id: "representation_not_filed",
    label: "Representation not filed on GeM",
    rx: /not\s+(?:submitted|filed|made|raised)\s+(?:a\s+|any\s+|the\s+)?representation/i,
    rules: [],
  },
];

/** The kinds a reason belongs to, in the order of REASON_KINDS, plus any rules taught since. */
export function classifyReason(reason: string | undefined, taught: ReasonKind[] = []): ReasonKind[] {
  const text = (reason ?? "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  return [...REASON_KINDS, ...taught].filter((k) => k.rx.test(text));
}

/** The court cases that lost a bid on this rule (by its id) or reason kind. */
export function casesFor(ruleOrKind: string): LedgerCase[] {
  const kinds = new Set(
    REASON_KINDS.filter((k) => k.id === ruleOrKind || k.rules.some((r) => ruleOrKind.startsWith(r))).map((k) => k.id)
  );
  return COURT_CASES.filter((c) => c.kinds.some((k) => kinds.has(k)));
}

/* ------------------------------------------------------------------ results */

export interface ResultReport {
  bidNumber: string;
  buyer?: string;
  result: "qualified" | "disqualified";
  /** The reason GeM showed the seller, pasted as it is. */
  reason?: string;
  /** When the technical evaluation result was published on GeM (ISO date-time). The 48-hour window starts here. */
  resultAt?: string;
  /** The seller kept a screenshot of the reason as GeM shows it (needed for a refund). */
  screenshot?: boolean;
  /** When the seller told us (ISO date-time). */
  reportedAt: string;
}

/** What GeM-Ready's check said about the bid before it went in: the audit's rows. */
export type CheckRow = Pick<AuditCheckResult, "rule_id" | "title" | "status" | "seller_confirmed">;

/**
 * qualified:     the bid passed technical evaluation.
 * warned:        disqualified on something our check had flagged (FAIL or VERIFY) before the bid.
 * missed:        disqualified on something our check marked PASS from the seller's documents. The refund applies.
 * you_confirmed: disqualified on something that was PASS only because the seller ticked "I meet this".
 * new:           disqualified for a reason no rule in this check covers. A person turns it into a rule.
 * outside:       disqualified for something no document check can see (a shared IP address, a presentation, a score).
 */
export type LedgerVerdict = "qualified" | "warned" | "missed" | "you_confirmed" | "new" | "outside";

export interface LedgerEntry extends ResultReport {
  kinds: string[];
  /** Our check's rows for those kinds, with what each said before the bid. */
  matched: { rule_id: string; title: string; status: RuleStatus; seller_confirmed?: boolean }[];
  verdict: LedgerVerdict;
  /** The check's fee back (demo: no money moves): only for a miss, and only with GeM's screenshot of the reason. */
  refund: "due" | "needs_screenshot" | null;
  /** The end of GeM's 48-hour representation window, if the result time is known. */
  representationDue: string | null;
  /** Court cases that lost a bid on the same kind of reason. */
  cases: string[];
}

/**
 * GeM seller FAQ (read 15 Dec 2026, https://gem.gov.in/userFaqs/seller): bidders disqualified in technical evaluation
 * may "raise a one-time representation" "within 48 hours after technical evaluation is completed", and the buyer
 * "shall respond to all such representations before proceeding with the financial Bid Opening".
 */
export const REPRESENTATION_HOURS = 48;
/** The buyer's record is shown only once this many results have been reported for that buyer. */
export const BUYER_RECORD_MIN_REPORTS = 5;

/** The end of the 48-hour window (ISO), or null without a valid result time. */
export function representationDue(resultAt: string | undefined): string | null {
  if (!resultAt) return null;
  const t = Date.parse(resultAt);
  if (Number.isNaN(t)) return null;
  return new Date(t + REPRESENTATION_HOURS * 3600_000).toISOString();
}

/** Whole hours left until `due`, never below zero. */
export function hoursLeft(due: string | null, nowISO: string): number | null {
  if (!due) return null;
  return Math.max(0, Math.floor((Date.parse(due) - Date.parse(nowISO)) / 3600_000));
}

/** Places a reported result against the check that ran before the bid. */
export function recordResult(report: ResultReport, check: CheckRow[], taught: ReasonKind[] = []): LedgerEntry {
  const base = {
    ...report,
    representationDue: report.result === "disqualified" ? representationDue(report.resultAt) : null,
  };
  if (report.result === "qualified") {
    return { ...base, kinds: [], matched: [], verdict: "qualified", refund: null, cases: [] };
  }
  const kinds = classifyReason(report.reason, taught);
  const ids = kinds.map((k) => k.id);
  const cases = COURT_CASES.filter((c) => c.kinds.some((k) => ids.includes(k))).map((c) => c.id);
  if (kinds.length && kinds.every((k) => k.rules.length === 0 && !k.noRuleYet)) {
    return { ...base, kinds: ids, matched: [], verdict: "outside", refund: null, cases };
  }
  const prefixes = kinds.flatMap((k) => k.rules);
  const matched = check
    .filter((row) => prefixes.some((p) => row.rule_id.startsWith(p)))
    .map(({ rule_id, title, status, seller_confirmed }) => ({ rule_id, title, status, ...(seller_confirmed ? { seller_confirmed } : {}) }));
  let verdict: LedgerVerdict;
  if (!matched.length) verdict = "new";
  else if (matched.some((m) => m.status !== "PASS")) verdict = "warned";
  else if (matched.some((m) => !m.seller_confirmed)) verdict = "missed";
  else verdict = "you_confirmed";
  const refund = verdict === "missed" ? (report.screenshot ? "due" : "needs_screenshot") : null;
  return { ...base, kinds: ids, matched, verdict, refund, cases };
}

/* ------------------------------------------------------------------ the ledger */

/** Buyer names as sellers type them: case, dots, "Ltd"/"Limited" and spacing do not matter. */
export function buyerKey(name: string | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/\b(?:the|ltd|limited|pvt|private)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The buyer's record, given back to sellers who report: of the results reported for this buyer, how many were
 * disqualifications and for which kinds of reason. Counts only: no seller, bid number or reason text, and nothing
 * at all until BUYER_RECORD_MIN_REPORTS results exist for the buyer, so no single report can be traced back.
 */
export function buyerRecord(entries: LedgerEntry[], buyer: string | undefined, min = BUYER_RECORD_MIN_REPORTS) {
  const key = buyerKey(buyer);
  const mine = key ? entries.filter((e) => buyerKey(e.buyer) === key) : [];
  const out = new Map<string, { kind: string; label: string; count: number }>();
  for (const e of mine) {
    if (e.result !== "disqualified") continue;
    for (const k of e.kinds.length ? e.kinds : ["unplaced"]) {
      const label = REASON_KINDS.find((r) => r.id === k)?.label ?? "Other reasons";
      const cur = out.get(k) ?? { kind: k, label, count: 0 };
      cur.count += 1;
      out.set(k, cur);
    }
  }
  const shown = mine.length >= min;
  return {
    reports: mine.length,
    needed: Math.max(0, min - mine.length),
    shown,
    disqualified: shown ? mine.filter((e) => e.result === "disqualified").length : null,
    kinds: shown ? [...out.values()].sort((a, b) => b.count - a.count) : [],
  };
}

/** Every rejection our rules did not catch before the bid: the queue a person turns into rules and tests. */
export function ruleQueue(entries: LedgerEntry[]) {
  return entries
    .filter((e) => e.verdict === "missed" || e.verdict === "new")
    .map((e) => ({
      bidNumber: e.bidNumber,
      buyer: e.buyer ?? "",
      reason: e.reason ?? "",
      verdict: e.verdict,
      /** For a miss, the rule that said PASS and must be fixed; for a new reason, the kinds it looks like. */
      fix: e.verdict === "missed" ? e.matched.filter((m) => !m.seller_confirmed).map((m) => m.rule_id) : e.kinds,
    }));
}

/** Totals for the seller's screen and for our own measuring. */
export function ledgerTotals(entries: LedgerEntry[]) {
  const by = (v: LedgerVerdict) => entries.filter((e) => e.verdict === v).length;
  return {
    reported: entries.length,
    qualified: by("qualified"),
    warned: by("warned"),
    missed: by("missed"),
    you_confirmed: by("you_confirmed"),
    new: by("new"),
    outside: by("outside"),
    refunds: entries.filter((e) => e.refund === "due").length,
  };
}

/* ------------------------------------------------------------------ worth raising? */

export type RaiseAdvice = "worth_raising" | "your_call" | "unlikely";

/**
 * Before drafting anything: is the one-time representation worth spending on this rejection? Plain rules on what
 * our check said before the bid. A representation can ask the buyer to re-read what was filed; it cannot add a
 * document that was not filed (Attal Plastics v. Union of India, Delhi HC, 6 May 2025: the buyer, NSIC, refused a
 * fresh CA certificate sent with the representation, and the court upheld the disqualification; the same buyer wording
 * is recorded in Manjeet Plastic Industries, same date). The buyer decides.
 */
export function raiseAdvice(entry: LedgerEntry): { advice: RaiseAdvice; why: string } | null {
  if (entry.result !== "disqualified") return null;
  const failed = entry.matched.filter((m) => m.status === "FAIL_FATAL");
  switch (entry.verdict) {
    case "missed":
      return {
        advice: "worth_raising",
        why: "Our check found this met in the documents you gave us. If those same documents were uploaded with your bid, ask the buyer to re-read them and name the page.",
      };
    case "warned":
      return failed.length
        ? {
            advice: "unlikely",
            why: `Our check found this short before you bid (${failed.map((m) => m.title).join("; ")}). A representation cannot add a document that was not in your bid. Raise it only if the document was in your bid.`,
          }
        : {
            advice: "your_call",
            why: "Our check asked you to confirm this before the bid. Raise it only if you can point to a document already in your bid.",
          };
    case "you_confirmed":
      return {
        advice: "your_call",
        why: "You ticked this yourself; our check could not read it from your documents. Raise it only if you can point to a document already in your bid.",
      };
    case "outside":
      return {
        advice: "unlikely",
        why: "This is about how or where the bid was filed, not its documents. In M K Jee Traders (Delhi HC, 28 Oct 2025) the court let the rejection stand.",
      };
    default:
      return {
        advice: "your_call",
        why: "No rule covers this reason yet. Raise it only if you can point to a document already in your bid.",
      };
  }
}

/* ------------------------------------------------------------------ the 48-hour representation */

/**
 * A short, polite representation against a technical disqualification, for the seller to paste into the
 * one-time representation window on GeM. It quotes the buyer's reason and points only to documents already
 * uploaded with the bid. It is a draft: GeM-Ready never sends it, and the buyer decides.
 */
export function disqualificationDraft(input: {
  bidNumber: string;
  reason: string;
  sellerName?: string;
  signatory?: string;
  designation?: string;
  /** Documents the seller uploaded with the bid that answer the reason, with the packet page if known. */
  evidence?: { title: string; page?: number | null }[];
}): string {
  const lines: string[] = [];
  lines.push(`Subject: Representation against technical disqualification, Bid No. ${input.bidNumber || "(bid number)"}`);
  lines.push("");
  lines.push("Respected Sir/Madam,");
  lines.push("");
  lines.push(`Our bid was disqualified in technical evaluation with the reason: “${input.reason.trim()}”.`);
  const ev = (input.evidence ?? []).filter((e) => e.title.trim());
  if (ev.length) {
    lines.push("We submit that this requirement is met by documents already uploaded with our bid:");
    ev.forEach((e, i) => lines.push(`${i + 1}. ${e.title}${e.page ? ` (page ${e.page} of our bid documents)` : ""}`));
  } else {
    lines.push("We request you to let us know which document was found short, and to consider the documents already uploaded with our bid.");
  }
  lines.push("We are not submitting any new document. We request you to kindly re-examine our bid on this point.");
  lines.push("");
  lines.push("Thanking you,");
  lines.push(input.sellerName || "(seller name)");
  if (input.signatory) lines.push(`${input.signatory}${input.designation ? `, ${input.designation}` : ""}`);
  return lines.join("\n");
}
