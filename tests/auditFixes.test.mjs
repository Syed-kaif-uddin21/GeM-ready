// "What to do": every check row that can be FAIL_FATAL or VERIFY carries a short fix in all three languages.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FIXES, fixText } from "../src/lib/auditFixes.ts";
import { runDeterministicAudit } from "../src/lib/rulesEngine.ts";
import { atcTier, evaluateAtcRequirements, readAtcRequirements } from "../src/lib/atcRequirements.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";

const load = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8"));
const PAGES = load("atc_sample_pages.json").pages;
const CASE = load("atc_sample_case.json");
const bid = SAMPLE_TENDERS[0];
const without = (...types) => INITIAL_VAULT_DOCS.filter((d) => !types.includes(d.doc_type));
const run = (o = {}) =>
  runDeterministicAudit({ ...INITIAL_COMPANY, ...o.company }, o.docs ?? INITIAL_VAULT_DOCS, { ...bid, ...o.tender }, o.declared ?? false);
const row = (r, id) => r.checks.find((c) => c.rule_id === id);

const review = {
  disclaimerPage: 20,
  banned: [{ n: 4, page: 20, text: "Sample banned item" }],
  flags: [{ kind: "brand", label: "Specific brand", page: 18, quote: "Only brand X.", rule: { n: 3, page: 20, text: "Sample" } }],
  representation: { days: 4, quote: "q", page: 20 },
  conflicts: [
    { kind: "turnover", label: "Turnover", bidField: { label: "Turnover", value: "₹24 lakh", page: 1 }, atc: { value: "₹1 crore", page: 2, quote: "q" }, note: "n" },
  ],
};

// Scenarios that push each core rule to FAIL_FATAL or VERIFY, in each of its variants.
const SCENARIOS = [
  {},
  { declared: true },
  { docs: without("pan", "gst") },
  { docs: without("udyam"), tender: { mse_exempt_turnover_experience: false } },
  { company: { seller_type: "reseller" } },
  { company: { seller_type: "reseller" }, tender: { oem_only_mse_emd: false } },
  { company: { avg_turnover_lakhs: 0 }, tender: { mse_exempt_turnover_experience: false } },
  { company: { gstin: "29AABCS4821K1Z6" } },
  { docs: without("ca_turnover"), tender: { requires_udin: true } },
  { docs: without("work_order"), tender: { mse_exempt_turnover_experience: false } },
  { docs: without("work_order"), tender: { mse_exempt_turnover_experience: true } },
  { docs: without("iso"), tender: { requires_iso_9001: true } },
  { docs: INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "iso" ? { ...d, expiry_date: "2020-01-01" } : d)), tender: { requires_iso_9001: true } },
  { docs: INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "iso" ? { ...d, expiry_date: null } : d)), tender: { requires_iso_9001: true } },
  { docs: INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "iso" ? { ...d, expiry_date: "2027-01-20" } : d)), tender: { requires_iso_9001: true, iso_window_printed: false } },
  { tender: { unknown_fields: ["bid_end_date", "min_turnover_lakhs", "min_experience_years", "emd_amount_inr", "mandatory_declarations"] } },
  { tender: { atc_review: review } },
  { company: { seller_type: "reseller" }, tender: { oem_min_turnover_lakhs: 5000 } },
  { tender: { oem_min_turnover_lakhs: 5000, mse_exempt_turnover_experience: true }, company: { avg_turnover_lakhs: 1 } },
];

const CORE = [
  "RULE_IDENTITY_PAN_GST", "RULE_UDYAM_NIC", "RULE_ATC_OEM_EMD", "RULE_TURNOVER_MATH", "RULE_CA_UDIN", "RULE_PAST_WORK_ORDER",
  "RULE_ISO_EXPIRY_WINDOW", "RULE_MANDATORY_DECLARATIONS", "RULE_PACKET_SEQUENCE", "RULE_ATC_BANNED_CLAUSES", "RULE_ATC_FIELD_CONFLICTS",
];

function atcRows() {
  const out = [];
  const cases = [
    {},
    { vault: [] },
    { vault: CASE.vault.map((d) => ({ ...d, expiry_date: "2020-01-01" })) },
    { vault: CASE.vault.map((d) => ({ ...d, expiry_date: null })) },
    { company: { ...CASE.company, seller_type: "reseller", avg_turnover_lakhs: 1, years_in_operation: 0, registered_address: "" } },
    { company: { ...CASE.company, avg_turnover_lakhs: 1, years_in_operation: 0, registered_address: "" }, tender: { ...CASE.tender, mse_exempt_turnover_experience: true } },
  ];
  for (const c of cases) {
    const co = c.company ?? CASE.company;
    const v = c.vault ?? CASE.vault;
    const t = c.tender ?? CASE.tender;
    const spec = readAtcRequirements(PAGES, t.docs_required, 1);
    const base = runDeterministicAudit(co, v, t, false);
    out.push(...evaluateAtcRequirements(spec, { company: co, vault: v, tender: t, checks: base.checks, today: "2026-12-09" }).checks);
  }
  return out;
}

test("every fix text exists in English, Kannada and Hindi and is short enough to read", () => {
  for (const [key, f] of Object.entries(FIXES)) {
    for (const l of ["en", "kn", "hi"]) {
      assert.ok(f[l] && f[l].trim().length > 10, `${key}.${l}`);
    }
    assert.ok(f.en.length <= 260, `${key} is too long for a small seller to read at a glance`);
    assert.doesNotMatch(f.en, /guarantee|buyer will accept|certainly accept|hide|conceal|mislead/i, `${key} promises or misleads`);
  }
});

test("every core rule that can be FAIL or VERIFY has a non-empty fix in all three languages", () => {
  const seen = new Set();
  for (const s of SCENARIOS) {
    for (const c of run(s).checks) {
      if (c.status === "PASS") {
        assert.equal(c.fix_en, undefined, `${c.rule_id} passes, so it has nothing to fix`);
        continue;
      }
      seen.add(c.rule_id);
      for (const f of [c.fix_en, c.fix_kn, c.fix_hi]) assert.ok(f && f.trim().length > 10, `${c.rule_id} (${c.status}) has no fix`);
    }
  }
  for (const id of CORE) assert.ok(seen.has(id), `${id} was never flagged in the scenarios, so its fix is untested`);
});

test("every flagged buyer-clause row (ATC_REQ_*) and the coverage row has a fix; passes have none", () => {
  const rows = atcRows();
  const flagged = rows.filter((c) => c.status !== "PASS");
  assert.ok(flagged.length >= 8, "the scenarios should flag several buyer clauses");
  for (const c of flagged) {
    assert.ok(c.fix_en?.trim() && c.fix_kn?.trim() && c.fix_hi?.trim(), `${c.rule_id} (${c.title}) has no fix`);
  }
  for (const c of rows.filter((c) => c.status === "PASS")) assert.equal(c.fix_en, undefined, c.rule_id);
  assert.ok(flagged.some((c) => c.rule_id === "RULE_ATC_COVERAGE"));
});

test("fix wording: ISO that lapses early, turnover, per-year proof, clause to confirm", () => {
  const iso = row(run({ docs: INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "iso" ? { ...d, expiry_date: "2020-01-01" } : d)), tender: { requires_iso_9001: true } }), "RULE_ISO_EXPIRY_WINDOW");
  assert.equal(iso.fix_en, "Renew the ISO certificate and upload the new one, or ask the buyer in the pre-bid window whether the renewal will be accepted.");

  const lapse = row(run({ docs: INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "iso" ? { ...d, expiry_date: "2027-01-20" } : d)), tender: { requires_iso_9001: true, iso_window_printed: false } }), "RULE_ISO_EXPIRY_WINDOW");
  assert.equal(lapse.status, "VERIFY");
  assert.equal(lapse.fix_en, "Renew the ISO certificate before you bid, or ask the buyer in the pre-bid window whether it must stay valid through the offer validity.");

  const turn = row(run({ company: { avg_turnover_lakhs: 0 }, tender: { mse_exempt_turnover_experience: false } }), "RULE_TURNOVER_MATH");
  assert.match(turn.fix_en, /^Check whether the bid gives MSE relief on turnover; if it is unclear, ask the buyer in the pre-bid window before you bid\./);

  const spec = readAtcRequirements(
    ["Buyer Added Bid Specific Additional Terms and Conditions 1. Copies of the relevant contracts must be uploaded to show supplies in each year."],
    [],
    null
  );
  const co = { ...CASE.company };
  const vault = [...CASE.vault, { id: "wo", doc_type: "work_order", title: "Work order", file_name: "wo.pdf", extracted_summary: "work order completion", expiry_date: null }];
  const ev = evaluateAtcRequirements(spec, { company: co, vault, tender: CASE.tender, checks: runDeterministicAudit(co, vault, CASE.tender, false).checks, today: "2026-12-09" });
  const perYear = ev.checks.find((c) => c.fix_en === "Upload the work order for each year the bid asks about, not only the completion certificate.");
  assert.ok(perYear, "a clause asking for proof for each year gets the per-year fix");

  const cov = atcRows().find((c) => c.rule_id === "RULE_ATC_COVERAGE" && c.status === "VERIFY");
  assert.match(cov.fix_en, /^Read the clause on page \d+ and upload the proof it names/);
});

test("fix wording: an OEM paper, the packet, and the Kannada and Hindi rows carry the page and size", () => {
  const pack = row(run({}), "RULE_PACKET_SEQUENCE");
  assert.match(pack.fix_en, /under 10 MB/);
  assert.match(fixText(pack, "kn"), /10 MB/);
  assert.match(fixText(pack, "hi"), /10 MB/);
  assert.equal(fixText({ fix_en: "x" }, "kn"), "x", "English when a language has no text");
});

// IIM Mumbai GEM/2025/B/6328169: PKS COMPUTER was disqualified on "Malicious Certificate on OEM Letter Head
// duly signed & Seal with bid no." ("Not Submitted on OEM Letter Head"); MASCOM on the escalation matrix,
// service centre list and toll-free number.
test("the PKS COMPUTER clause: a paper that can sink the bid, on the OEM's letterhead, with the bid number", () => {
  const clause = "1. Malicious Certificate on OEM Letter Head duly signed & Seal with bid no.";
  const pages = [`Buyer Added Bid Specific Additional Terms and Conditions ${clause} 2. Delivery within 30 days.`];
  const spec = readAtcRequirements(pages, [], null);
  const req = spec.requirements.find((r) => /malicious/i.test(r.quote));
  assert.ok(req, "the clause is recognised");
  assert.equal(req.rule, "malicious_code");
  assert.equal(atcTier(req.rule), "sink");
  assert.equal(atcTier("escalation_matrix"), "sink");

  const tender = { ...CASE.tender, mandatory_declarations: [] };
  const checks = runDeterministicAudit(CASE.company, CASE.vault, tender, false).checks;
  const ev = evaluateAtcRequirements(spec, { company: CASE.company, vault: CASE.vault, tender, checks, today: "2026-12-09" });
  const r = ev.checks.find((c) => /malicious/i.test(c.title));
  assert.ok(r, "the clause has a row");
  assert.notEqual(r.status, "PASS");
  assert.match(r.title, /on the OEM's letterhead/);
  assert.equal(r.fix_en, "Get it from the OEM on their letterhead, signed and sealed, with the bid number.");
});
