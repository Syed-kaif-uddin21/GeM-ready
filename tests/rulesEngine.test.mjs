// The nine rules, run on the demo company and the demo bid with one thing changed at a time.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { runDeterministicAudit, addDaysISO } from "../src/lib/rulesEngine.ts";
import { cleanClauseRef } from "../src/lib/auditFormat.ts";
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

test("ISO lapsing inside the offer validity: fatal only when the bid prints the window", () => {
  const rule = "RULE_ISO_EXPIRY_WINDOW";
  const withIso = (expiry) => INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "iso" ? { ...d, expiry_date: expiry } : d));
  const inside = withIso(addDaysISO(bid.bid_end_date, 5));
  const printed = { iso_window_printed: true };
  const notPrinted = { iso_window_printed: false };
  // (i) window printed, lapses inside the validity: FAIL_FATAL, with the renew action
  const i = audit({ docs: inside, tender: printed }).checks.find((c) => c.rule_id === rule);
  assert.equal(i.status, "FAIL_FATAL");
  assert.equal(i.fix_action, "renew_iso");
  // (ii) window not printed, lapses inside the validity: VERIFY, no blocker action, new takeaway and fix
  const ii = audit({ docs: inside, tender: notPrinted }).checks.find((c) => c.rule_id === rule);
  assert.equal(ii.status, "VERIFY");
  assert.equal(ii.fix_action, undefined);
  assert.equal(ii.takeaway, "Lapses during the offer validity: check the bid");
  assert.match(ii.explanation_en, /does not say the certificate must stay valid through the offer validity/);
  assert.match(ii.fix_en, /^Renew the ISO certificate before you bid, or ask the buyer/);
  // (iii) expired before the bid end date: FAIL_FATAL either way
  const expired = withIso(addDaysISO(bid.bid_end_date, -1));
  assert.equal(status(audit({ docs: expired, tender: printed }), rule), "FAIL_FATAL");
  assert.equal(status(audit({ docs: expired, tender: notPrinted }), rule), "FAIL_FATAL");
  // valid on the bid end date itself still counts as valid at close
  assert.equal(status(audit({ docs: withIso(bid.bid_end_date), tender: notPrinted }), rule), "VERIFY");
  // (iv) valid past bid end + validity: PASS either way
  const ok = withIso(addDaysISO(bid.bid_end_date, bid.bid_validity_days));
  assert.equal(status(audit({ docs: ok, tender: printed }), rule), "PASS");
  assert.equal(status(audit({ docs: ok, tender: notPrinted }), rule), "PASS");
  // a tender saved before this field existed is treated as printed
  const { iso_window_printed, ...legacy } = bid;
  assert.equal(status(runDeterministicAudit(INITIAL_COMPANY, inside, legacy, false), rule), "FAIL_FATAL");
});

test("audit copy hygiene: cleanClauseRef strips page & ATC duplicates, and empty fields never emit ()", () => {
  assert.equal(cleanClauseRef("ATC Cl. 14.3(b) & Cl. 24.1 (p.24)", true), "Cl. 14.3(b) & Cl. 24.1");
  assert.equal(cleanClauseRef("ATC Sec IV, Cl. 14.3(a)", true), "Sec IV, Cl. 14.3(a)");
  assert.equal(cleanClauseRef("Page 1 EMD Block"), "EMD Block");
  assert.equal(cleanClauseRef("ATC Page 18"), "ATC");

  const r = audit({ company: { udyam_number: "", pan: "", gstin: "" }, tender: { required_nic_codes: [] } });
  for (const c of r.checks) {
    assert.equal(c.explanation_en.includes("()"), false, `${c.rule_id} EN had ()`);
    assert.equal(c.explanation_kn.includes("()"), false, `${c.rule_id} KN had ()`);
    assert.equal(c.explanation_hi.includes("()"), false, `${c.rule_id} HI had ()`);
    assert.ok(c.requirement_summary && c.requirement_summary.length > 0, `${c.rule_id} missing requirement_summary`);
    assert.ok(c.vault_summary && c.vault_summary.length > 0, `${c.rule_id} missing vault_summary`);
  }

  const mismatchedDocs = INITIAL_VAULT_DOCS.map((d) =>
    d.doc_type === "gst" ? { ...d, extracted_gstin: "29AABCT1332L1Z5" } : d
  );
  const mr = audit({ company: { pan: "AABCS4821K", gstin: "29AABCS4821K1Z5" }, docs: mismatchedDocs });
  const idCheck = mr.checks.find((c) => c.rule_id === "RULE_IDENTITY_PAN_GST");
  assert.equal(idCheck?.status, "FAIL_FATAL");
  assert.deepEqual(idCheck?.mismatch_pair, {
    leftLabel: "PAN",
    leftValue: "AABCS4821K",
    operator: "≠",
    rightLabel: "GSTIN PAN",
    rightValue: "AABCT1332L",
  });
});
