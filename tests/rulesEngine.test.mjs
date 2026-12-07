// The nine rules, run on the demo company and the demo bid with one thing changed at a time.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { runDeterministicAudit, addDaysISO } from "../src/lib/rulesEngine.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";

const bid = SAMPLE_TENDERS[0];
const status = (report, id) => report.checks.find((c) => c.rule_id === id)?.status;
const audit = (over = {}) =>
  runDeterministicAudit(
    { ...INITIAL_COMPANY, ...over.company },
    over.docs ?? INITIAL_VAULT_DOCS,
    { ...bid, ...over.tender },
    false
  );

test("every rule runs and cites a bid page", () => {
  const r = audit();
  assert.equal(r.checks.length, 9);
  for (const c of r.checks) assert.ok(c.source_page >= 1, c.rule_id);
  assert.equal(r.pass_count + r.fail_count + r.verify_count, 9);
});

test("EMD: a reseller fails when the ATC limits the exemption to OEMs; a manufacturer passes", () => {
  assert.equal(status(audit({ company: { seller_type: "reseller" } }), "RULE_ATC_OEM_EMD"), "FAIL_FATAL");
  assert.equal(status(audit({ company: { seller_type: "manufacturer" } }), "RULE_ATC_OEM_EMD"), "PASS");
});

test("EMD: a reseller gets VERIFY (Glomet case) even when the bid has no trader clause", () => {
  const r = audit({ company: { seller_type: "reseller" }, tender: { oem_only_mse_emd: false } });
  assert.equal(status(r, "RULE_ATC_OEM_EMD"), "VERIFY");
  assert.match(r.checks.find((c) => c.rule_id === "RULE_ATC_OEM_EMD").explanation_en, /Glomet/);
});

test("a GSTIN with a wrong check digit is flagged, not passed", () => {
  const docs = INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "gst" ? { ...d, extracted_gstin: "29AABCS4821K1Z6" } : d));
  assert.notEqual(status(audit({ company: { gstin: "29AABCS4821K1Z6" }, docs }), "RULE_IDENTITY_PAN_GST"), "PASS");
});

test("turnover: a value not found in the bid gives VERIFY; the MSE exemption passes a low turnover", () => {
  assert.equal(status(audit({ tender: { unknown_fields: ["min_turnover_lakhs"] } }), "RULE_TURNOVER_MATH"), "VERIFY");
  const low = { avg_turnover_lakhs: 1 };
  assert.equal(status(audit({ company: low }), "RULE_TURNOVER_MATH"), "FAIL_FATAL");
  assert.equal(status(audit({ company: low, tender: { mse_exempt_turnover_experience: true } }), "RULE_TURNOVER_MATH"), "PASS");
});

test("ISO must stay valid through bid end + validity, not just until bid end", () => {
  const endPlusValidity = addDaysISO(bid.bid_end_date, bid.bid_validity_days);
  const withIso = (expiry) => INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "iso" ? { ...d, expiry_date: expiry } : d));
  assert.equal(status(audit({ docs: withIso(addDaysISO(bid.bid_end_date, 5)) }), "RULE_ISO_EXPIRY_WINDOW"), "FAIL_FATAL");
  assert.equal(status(audit({ docs: withIso(endPlusValidity) }), "RULE_ISO_EXPIRY_WINDOW"), "PASS");
  assert.equal(status(audit({ tender: { unknown_fields: ["bid_end_date"] } }), "RULE_ISO_EXPIRY_WINDOW"), "VERIFY");
});
