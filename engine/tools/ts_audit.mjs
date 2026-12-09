// Runs the app's TypeScript engine (src/lib/rulesEngine.ts) on the sample bids and a set of edge
// cases, and prints every input with its report as JSON. engine/tests/test_parity.py feeds the same
// inputs to the Python engine and requires the same result for every check.
// Usage: node --no-warnings engine/tools/ts_audit.mjs
import { runDeterministicAudit } from "../../src/lib/rulesEngine.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../../src/lib/mockData.ts";

const clone = (x) => JSON.parse(JSON.stringify(x));
const withDoc = (vault, type, patch) => vault.map((d) => (d.doc_type === type ? { ...d, ...patch } : d));

const atcWithFindings = {
  disclaimerPage: 9,
  banned: [
    { n: 1, text: "Seeking EMD submission in contravention to exemption", page: 9 },
    { n: 12, text: "Clauses contradicting the bid details", page: 9 },
  ],
  flags: [
    { kind: "emd", label: "EMD from exempt sellers", page: 6, quote: "All bidders must submit EMD.", rule: { n: 1, text: "x", page: 9 } },
    { kind: "brand", label: "Specific Brand", page: 7, quote: "Make: Siemens only.", rule: { n: 4, text: "y", page: 9 } },
  ],
  representation: { days: 4, quote: "within 4 days", page: 9 },
  conflicts: [
    {
      kind: "mse_exemption",
      label: "MSE exemption",
      bidField: { label: "MSE Exemption", value: "Yes", page: 2 },
      atc: { value: "No exemption", page: 6, quote: "No exemption to MSE on turnover." },
      note: "",
    },
    {
      kind: "oem_turnover",
      label: "OEM turnover",
      bidField: { label: "OEM Average Turnover", value: "₹100 lakh", page: 2 },
      atc: { value: "₹100 crore", page: 6, quote: "OEM turnover 100 crore." },
      note: "",
    },
  ],
  contravention: { n: 12, text: "Clauses contradicting the bid details", page: 9 },
};
const atcClean = { disclaimerPage: 9, banned: [{ n: 1, text: "No brand names", page: 9 }], flags: [], representation: { days: null, quote: "", page: 9 } };

const cases = [];
const add = (name, company, vault, tender, declarationsGenerated) =>
  cases.push({ name, company, vault, tender, declarationsGenerated, report: runDeterministicAudit(company, vault, tender, declarationsGenerated) });

for (const t of SAMPLE_TENDERS) {
  const co = INITIAL_COMPANY;
  const v = INITIAL_VAULT_DOCS;
  for (const decl of [false, true]) add(`${t.id} decl=${decl}`, co, v, t, decl);
  add(`${t.id} reseller`, { ...co, seller_type: "reseller" }, v, t, false);
  add(`${t.id} low turnover`, { ...co, avg_turnover_lakhs: 5 }, v, t, false);
  add(`${t.id} iso renewed + wo verified`, co, withDoc(withDoc(v, "iso", { expiry_date: "2028-03-20" }), "work_order", { verified_by_user: true }), t, true);
  add(`${t.id} no udyam`, co, v.filter((d) => d.doc_type !== "udyam"), t, false);
  add(`${t.id} empty extracted pan`, co, withDoc(v, "pan", { extracted_pan: "" }), t, false);
  add(`${t.id} bad gstin check digit`, { ...co, gstin: co.gstin.slice(0, 14) + (co.gstin[14] === "A" ? "B" : "A") }, v, t, false);
  add(`${t.id} no udin`, co, withDoc(v, "ca_turnover", { udin_number: null }), t, false);
  add(`${t.id} no iso doc`, co, v.filter((d) => d.doc_type !== "iso"), t, false);

  const pdf = clone(t);
  Object.assign(pdf, {
    source: "pdf",
    unknown_fields: ["bid_end_date", "min_turnover_lakhs", "min_single_work_order_lakhs", "emd_amount_inr", "mandatory_declarations", "packet_sequence"],
    past_order_pct: { single: 35, two: 20, three: 15, page: 5 },
    oem_min_turnover_lakhs: 500,
  });
  add(`${t.id} pdf unknowns`, co, v, pdf, false);
  add(`${t.id} pdf unknowns reseller`, { ...co, seller_type: "reseller" }, v, pdf, true);

  const exempt = clone(t);
  Object.assign(exempt, { mse_exempt_turnover_experience: true, atc_review: atcWithFindings, bid_date: "2026-12-01", oem_min_turnover_lakhs: 50 });
  add(`${t.id} exempt + atc findings`, { ...co, avg_turnover_lakhs: 3, years_in_operation: 1 }, v, exempt, false);
  add(`${t.id} exempt, no conflict`, co, v, { ...exempt, atc_review: atcClean }, true);

  const easy = clone(t);
  Object.assign(easy, {
    emd_amount_inr: 0, min_turnover_lakhs: 0, min_experience_years: 0, min_single_work_order_lakhs: 0,
    requires_iso_9001: false, requires_udin: false, mandatory_declarations: [], required_nic_codes: [],
    oem_only_mse_emd: false, packet_order_source: "gem_list", max_packet_mb: 25,
  });
  add(`${t.id} nothing asked`, co, v, easy, false);
  add(`${t.id} reseller, no trader clause`, { ...co, seller_type: "reseller" }, v, { ...easy, emd_amount_inr: 125000, packet_order_source: "standard" }, true);
  add(`${t.id} manufacturer, no trader clause`, co, v, { ...easy, emd_amount_inr: 4850000.5 }, false);
}

process.stdout.write(JSON.stringify(cases));
