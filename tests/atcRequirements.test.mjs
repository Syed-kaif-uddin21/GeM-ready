// The rule engine's clause reader in the app: the 81-pattern library, reading the buyer's ATC,
// the generic evaluators and the coverage guarantee. A port of the engine's own tests
// (engine/tests/test_requirements.py, branch feature/python-engine), on the same made-up bid text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ATC_PATTERNS, ATC_BOILERPLATE } from "../src/lib/atcPatterns.ts";
import { atcClauses, boilerplateId, evaluateAtcRequirements, readAtcRequirements } from "../src/lib/atcRequirements.ts";
import { runDeterministicAudit } from "../src/lib/rulesEngine.ts";

const load = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8"));
const PAGES = load("atc_sample_pages.json").pages;
const CASE = load("atc_sample_case.json");
const TODAY = "2026-12-09";

function audit({ company, vault, tender, pages = PAGES, confirmed } = {}) {
  const c = structuredClone(CASE);
  const co = company ?? c.company;
  const v = vault ?? c.vault;
  const t = tender ?? c.tender;
  const spec = readAtcRequirements(pages, t.docs_required, 1);
  const base = runDeterministicAudit(co, v, t, false);
  const ev = evaluateAtcRequirements(spec, { company: co, vault: v, tender: { ...t, atc_confirmed: confirmed }, checks: base.checks, today: TODAY });
  const reqs = spec.requirements.map((r) => ({ ...r, status: ev.statuses[r.id] }));
  return { spec, ev, reqs };
}
const req = (r, words) => {
  const hit = r.reqs.find((x) => x.quote.toLowerCase().includes(words.toLowerCase()));
  assert.ok(hit, `no requirement for ${words}`);
  return hit;
};
const checkFor = (r, q) => r.ev.checks.find((c) => c.rule_id === `ATC_REQ_${q.id.toUpperCase().replace(/-/g, "_")}`);
const coverage = (r) => r.ev.checks.find((c) => c.rule_id === "RULE_ATC_COVERAGE");

test("every pattern compiles in JavaScript and matches its own examples", () => {
  assert.ok(ATC_PATTERNS.length >= 81);
  assert.equal(new Set(ATC_PATTERNS.map((p) => p.id)).size, ATC_PATTERNS.length);
  for (const p of ATC_PATTERNS) {
    assert.ok(p.examples?.length, `${p.id} has no example`);
    for (const e of p.examples) assert.ok(new RegExp(p.regex, "i").test(e), `${p.id} misses its example: ${e}`);
  }
});

test("every boilerplate example is information only, and a seller duty never is", () => {
  for (const e of ATC_BOILERPLATE) for (const ex of e.examples ?? []) assert.ok(boilerplateId(ex), `${e.id}: ${ex}`);
  for (const s of ["Any dispute shall be settled by arbitration.", "Buyers are advised to read the category notes."]) assert.ok(boilerplateId(s), s);
  for (const s of [
    "Turnover certificate",
    "The purchaser may ask the supplier to replace defective items free of cost",
    "In case of dispute the supplier shall continue supplies",
    "Bidders must upload the datasheet",
    "Once the maximum is reached the purchaser may consider termination of the contract",
  ]) assert.equal(boilerplateId(s), null, s);
});

test("reads only the buyer's clauses, between the ATC heading and GeM's Disclaimer", () => {
  const quotes = atcClauses(PAGES).map((c) => c.text).join(" ");
  assert.match(quotes, /ISO 14001/);
  assert.doesNotMatch(quotes, /45001/);
  assert.doesNotMatch(quotes, /27001/);
});

test("every clause is accounted for, and ids are stable", () => {
  const r = audit();
  assert.equal(r.spec.atc_found, true);
  const n = Object.values(r.ev.counts).reduce((a, b) => a + b, 0);
  assert.equal(n, r.spec.clauses.length);
  assert.deepEqual(audit().spec.requirements.map((x) => x.id), r.spec.requirements.map((x) => x.id));
});

test("a bid without an ATC heading is read whole", () => {
  const r = audit({ pages: ["Bid Details only. The bidder must keep spare parts for five years."] });
  assert.equal(r.spec.atc_found, false);
  assert.equal(r.spec.whole_bid_read, true);
  assert.ok(r.reqs.some((x) => x.quote.includes("spare parts")));
});

test("a missing certificate fails and becomes a check with its page", () => {
  const r = audit();
  const q = req(r, "ISO 14001");
  assert.equal(q.kind, "certificate");
  assert.equal(q.status, "FAIL_FATAL");
  const c = checkFor(r, q);
  assert.equal(c.status, "FAIL_FATAL");
  assert.equal(c.source_page, 2);
  assert.equal(c.clause_ref, "Buyer ATC (p.2)");
  assert.equal(c.fix_action, "upload_document");
});

test("a clause the app already checks is covered, not checked twice", () => {
  assert.equal(req(audit(), "ISO 9001").status, "COVERED");
});

test("an office the bid asks for is matched against the profile address", () => {
  assert.equal(req(audit(), "service centre").status, "PASS");
  const co = structuredClone(CASE.company);
  co.registered_address = "Plot 4, MIDC, Pune, Maharashtra 411019";
  assert.equal(req(audit({ company: co }), "service centre").status, "FAIL_FATAL");
});

test("proof asked for each year is never passed on one work order (Trijal, Patna HC)", () => {
  // Trijal lost a bid with experience certificates but no work order for each year. One work order
  // in the Vault cannot show that, so the clause goes to the seller to check, year by year.
  const each = audit({ pages: ["Copies of the relevant contracts must be uploaded to show supplies in each year."] });
  const q = req(each, "each year");
  assert.equal(q.rule, "experience_proof");
  assert.equal(q.status, "VERIFY");
  assert.match(checkFor(each, q).explanation_en, /each year/);
  const fy = audit({ pages: ["Bidder shall upload execution certificates for each of the last three financial years."] });
  assert.equal(req(fy, "execution certificates").status, "VERIFY");
  // without a per-year ask, a matching work order still passes
  assert.equal(req(audit({ pages: ["Bidder shall upload previous purchase orders."] }), "previous purchase orders").status, "PASS");
  // the same holds when the clause is read as an experience certificate
  const cert = req(audit({ pages: ["Experience certificate for each of the last three years must be uploaded."] }), "each of the last three years");
  assert.equal(cert.rule, "docs_experience");
  assert.equal(cert.status, "VERIFY");
  assert.equal(req(audit({ pages: ["Experience certificate from a government buyer must be uploaded."] }), "government buyer").status, "COVERED");
});

test("an ATC turnover that contradicts the bid details", () => {
  const q = req(audit(), "1 Crore");
  assert.equal(q.status, "VERIFY");
  const c = checkFor(audit(), q);
  assert.equal(c.title, "Average turnover of ₹100.00 lakh");
  assert.match(c.explanation_en, /Canwork/);
  const co = structuredClone(CASE.company);
  co.avg_turnover_lakhs = 10;
  assert.equal(req(audit({ company: co }), "1 Crore").status, "FAIL_FATAL");
  co.avg_turnover_lakhs = 150;
  assert.equal(req(audit({ company: co }), "1 Crore").status, "PASS");
});

test("an optional clause never fails, and 'need not' asks nothing", () => {
  const r = audit();
  const q = req(r, "NABL");
  assert.equal(q.optional, true);
  assert.equal(q.status, "VERIFY");
  assert.ok(!r.reqs.some((x) => x.quote.includes("need not submit samples")));
});

test("declarations, registrations, payment terms and unrecognised clauses", () => {
  const r = audit();
  assert.equal(req(r, "not refurbished").status, "VERIFY");
  assert.equal(req(r, "not blacklisted").status, "COVERED");
  assert.equal(req(r, "EPF and ESIC").status, "FAIL_FATAL");
  const v = structuredClone(CASE.vault);
  v.push({ doc_type: "registration", title: "EPF and ESIC registration", expiry_date: null });
  assert.equal(req(audit({ vault: v }), "EPF and ESIC").status, "PASS");
  const pay = req(r, "Payment will be released");
  assert.equal(pay.rule, "payment_terms");
  assert.equal(pay.status, "CONFIRM");
  const spares = req(r, "critical spares");
  assert.equal(spares.kind, "unrecognised");
  assert.equal(spares.status, "CONFIRM");
  assert.ok(spares.title.startsWith('"The bidder must keep'));
});

test("a duty after 'not required' is still read; words broken across lines are mended", () => {
  const a = audit({ pages: ["Buyer Added Bid Specific Terms and Conditions. Samples are not required with the bid, but the successful bidder shall supply one sample before bulk supply."] });
  assert.ok(a.reqs.some((x) => x.quote.includes("successful bidder shall supply")));
  const b = audit({ pages: ["Buyer Added Bid Specific Terms and Conditions. The bidder must keep a service centre in Karnataka. The reimbursement of travel is the seller's own. The bidder must claim reimbursemen\nt only after delivery."] });
  assert.ok(b.reqs.some((x) => x.quote.includes("reimbursement only after")));
});

test("GeM's document list: covered, the OEM, and 'requested in ATC'", () => {
  const t = structuredClone(CASE.tender);
  t.docs_required = ["Experience Criteria", "Bidder Turnover", "Certificate (Requested in ATC)", "OEM Authorization Certificate"];
  const r = audit({ tender: t });
  assert.equal(req(r, "Experience Criteria").status, "COVERED");
  assert.equal(req(r, "Bidder Turnover").status, "COVERED");
  assert.equal(req(r, "OEM Authorization").status, "PASS"); // a manufacturer is the OEM
  assert.ok(!r.reqs.some((x) => x.quote.includes("Requested in ATC")));
});

test("confirming closes open clauses but never a failure", () => {
  const r = audit();
  assert.equal(coverage(r).status, "VERIFY");
  const open = r.reqs.filter((x) => x.status === "CONFIRM").map((x) => x.id);
  const fail = req(r, "ISO 14001").id;
  const r2 = audit({ confirmed: [...open, fail] });
  assert.equal(coverage(r2).status, "PASS");
  assert.equal(r2.ev.open, 0);
  assert.equal(req(r2, "ISO 14001").status, "FAIL_FATAL");
});

test("the audit adds the buyer-clause checks when the bid was read with them", () => {
  const t = { ...structuredClone(CASE.tender), atc_requirements: readAtcRequirements(PAGES) };
  const report = runDeterministicAudit(CASE.company, CASE.vault, t, false);
  assert.ok(report.checks.some((c) => c.rule_id === "RULE_ATC_COVERAGE"));
  assert.ok(report.checks.some((c) => c.category === "Buyer ATC" && c.status === "FAIL_FATAL"));
  assert.equal(report.overall_verdict, "NO_GO");
});

test("a clause the bid prints twice is read and ticked once", () => {
  const pages = ["Buyer Added Bid Specific Terms and Conditions. The bidder must keep critical spares for five years. The bidder must keep critical spares for five years."];
  const r = audit({ pages });
  const items = coverage(r).atc_items.filter((i) => i.quote.includes("critical spares"));
  assert.equal(items.length, 1);
  assert.equal(items[0].ids.length, 2);
  const r2 = audit({ pages, confirmed: items[0].ids });
  assert.equal(coverage(r2).atc_items.find((i) => i.quote.includes("critical spares")).confirmed, true);
});

// The seller's list starts with what can lose the bid. On 64 public bids (16 Dec 2026): median 9.5 "sink",
// 9 "read" (no rule placed them) and 18 "order" items per bid.
test("clauses to confirm are split into can-sink-you, read-yourself and terms of the order", async () => {
  const { atcTier, ATC_PATTERNS: P } = { ...(await import("../src/lib/atcRequirements.ts")), ...(await import("../src/lib/atcPatterns.ts")) };
  assert.equal(atcTier("datasheet"), "sink");
  assert.equal(atcTier("samples"), "sink");
  assert.equal(atcTier("emd_terms"), "sink");
  assert.equal(atcTier("warranty_general"), "order");
  assert.equal(atcTier("ld_penalty"), "order");
  assert.equal(atcTier(null), "read");
  const confirmKinds = P.filter((p) => p.kind === "seller_confirm").map((p) => p.id);
  assert.ok(confirmKinds.length > 30);
  for (const id of confirmKinds) assert.ok(["sink", "order"].includes(atcTier(id)), id);
});
