// The real GeM bid layout, as pdfjs reads it from two public GeM bid PDFs (Dec 2026):
// bilingual labels with garbled, doubled Hindi; values on the next line; standard terms and a
// standard disclaimer that mention turnover/experience without asking for them. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractTender, buildTenderSpec, cleanQuote } from "../src/lib/tenderExtractor.ts";
import { runDeterministicAudit } from "../src/lib/rulesEngine.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS } from "../src/lib/mockData.ts";

const H = "बड बड ववरण ववरण"; // garbled Hindi as it comes out of GeM PDFs

const smallBid = [
  [
    `${H} / / Bid Details`,
    `${H} / / /Bid End Date/Time 20-02-2026 09:00:00`,
    `${H} ( ( ) ) /Bid Offer`,
    `Validity (From End Date)`,
    `180 (Days)`,
    `${H} /Ministry/State Name Ministry Of Heavy Industries And Public Enterprises`,
    `${H} /Organisation Name Demo Machine Tools Limited`,
    `${H} /Item Category`,
    `HYDRAULIC POWER PACK`,
    `${H} : : % % 5 5`,
    `/MSE Relaxation for Years of`,
    `Experience and Turnover`,
    `No`,
    `B/ Bid Number: GEM/2026/B/7000001`,
  ].join("\n"),
  [
    `${H} /Type of Bid Two Packet Bid`,
    `${H} / / Bid Details`,
    `${H} /EMD Detail`,
    `A /Required No`,
    `${H} /ePBG Detail`,
    `A /Required No`,
    `${H} /MSE Purchase Preference`,
    `${H} /MSE Purchase Preference Yes`,
    `${H} / Purchase Preference to MSE OEMs available upto price within L1+X%`,
    `15`,
    `${H} / Maximum Percentage of Bid quantity for MSE purchase preference`,
    `25`,
  ].join("\n"),
  "1. Purchase preference will be given to MSEs. If the bidder wants to avail themselves of the Purchase preference, the bidder must be the manufacturer / OEM of the offered product on GeM. Traders are excluded from the purview of Public Procurement Policy for Micro and Small Enterprises and hence resellers offering products manufactured by some other OEM are not eligible for any purchase preference. 2. Estimated Bid Value indicated above is being declared solely for the purpose of guidance on EMD amount and for determining the Eligibility Criteria related to Turn Over, Past Performance and Project / Past Experience etc.",
  "Buyer Added Bid Specific Terms and Conditions\n1. Delivery to consignee stores.\nDisclaimer\nThe additional terms and conditions have been incorporated by the Buyer after approval of the Competent Authority. 10. Seeking experience from specific organization / department / institute only.",
];

test("small GeM bid: no EMD, no ePBG, no turnover/experience asked, purchase preference read", () => {
  const ex = extractTender(smallBid);
  assert.equal(ex.gemFormat, true);
  assert.equal(ex.bidNumber.value, "GEM/2026/B/7000001");
  assert.equal(ex.organisation.value, "Demo Machine Tools Limited");
  assert.equal(ex.validityDays.value, 180);
  assert.equal(ex.emdInr.value, 0);
  assert.equal(ex.epbgPct.value, 0);
  assert.equal(ex.mseExemption.value, false);
  assert.deepEqual(ex.msePreference.value, { l1PlusPct: 15, maxQtyPct: 25 });
  assert.equal(ex.emdOemOnly, undefined, "the purchase-preference trader clause is not an EMD rule");
  assert.equal(ex.bidType.value, "Two Packet Bid");
  const spec = buildTenderSpec(ex, smallBid, { id: "a", fileName: "a.pdf", pdfUrl: "" });
  assert.deepEqual(spec.unknown_fields, [], "boilerplate and the disclaimer don't count as criteria");
  assert.equal(spec.min_turnover_lakhs, 0);
  assert.equal(spec.min_experience_years, 0);
  assert.equal(spec.packet_order_source, "standard");
  const r = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, spec, false);
  const decl = r.checks.find((c) => c.rule_id === "RULE_MANDATORY_DECLARATIONS");
  assert.equal(decl.status, "PASS", "no declarations asked is a pass, not '0 declarations are required'");
  const pk = r.checks.find((c) => c.rule_id === "RULE_PACKET_SEQUENCE");
  assert.doesNotMatch(pk.explanation_en, /specified on Page/, "never claim the bid sets an order it does not set");
  assert.match(pk.explanation_en, /standard order/);
});

const bigBid = [
  [
    `${H} / / Bid Details`,
    `${H} / / /Bid End Date/Time 14-10-2026 19:00:00`,
    `/Bid Offer Validity (From End Date)`,
    `100 (Days)`,
    `${H} /Organisation Name Indian Institute Of Technology (iit)`,
    `${H} 7 7 % % (3 (3 = = ) )`,
    `/Minimum Average Annual Turnover of the`,
    `bidder (For 3 Years)`,
    `32 Lakh (s)`,
    `${H} ) ) /OEM Average Turnover (Last 3 Years)`,
    `200 Lakh (s)`,
    `% % /Years of Past Experience Required for`,
    `same/similar service`,
    `3 Year (s)`,
    `= = % % 5A 5A /`,
    `MSE Relaxation for Years Of Experience`,
    `and Turnover`,
    `Yes | Complete`,
    `B/ Bid Number: GEM/2026/B/8000002`,
  ].join("\n"),
  [
    `K K ' ' /Document required`,
    `from seller`,
    `Experience Criteria,Past Performance,Bidder`,
    `Turnover,Certificate (Requested in ATC),OEM Authorization`,
    `Certificate,OEM Annual Turnover,Additional Doc 1`,
    `(Requested in ATC)`,
    `*In case any bidder is seeking exemption from Experience / Turnover Criteria, the supporting documents must be uploaded`,
    `${H} 5% 5% /Past Performance 80 %`,
    `${H} /EMD Detail`,
    `P /Advisory Bank State Bank of India`,
    `/EMD Amount 201000`,
    `${H} /ePBG Detail`,
    `5 (%) /ePBG Percentage(%) 4.00`,
    `T () /Duration of ePBG`,
    `required (Months).`,
    `38`,
  ].join("\n"),
  "Buyer Added Bid Specific ATC\n21. Past Project Experience: The Bidder / OEM should have executed project for supply of same or similar Category Products during preceding 3 financial years, as per following criteria: (i) Single order of at least 35% of estimated bid value; or (ii) Two orders of at least 20% each of estimated bid value; or (iii) Three orders of at least 15% each of estimated bid value.",
];

test("big GeM bid: values on the next line, GeM's document list, OEM turnover, ePBG, past orders as % of value", () => {
  const ex = extractTender(bigBid);
  assert.equal(ex.minTurnoverLakhs.value, 32);
  assert.match(ex.minTurnoverLakhs.quote, /32 Lakh/);
  assert.equal(ex.oemTurnoverLakhs.value, 200);
  assert.equal(ex.minExperienceYears.value, 3);
  assert.equal(ex.mseExemption.value, true);
  assert.equal(ex.pastPerformancePct.value, 80);
  assert.equal(ex.emdInr.value, 201000);
  assert.equal(ex.epbgPct.value, 4);
  assert.equal(ex.epbgMonths.value, 38);
  assert.deepEqual(ex.pastOrderPct.value, { single: 35, two: 20, three: 15 });
  assert.deepEqual(ex.docsRequired.value, [
    "Experience Criteria", "Past Performance", "Bidder Turnover", "Certificate (Requested in ATC)",
    "OEM Authorization Certificate", "OEM Annual Turnover", "Additional Doc 1 (Requested in ATC)",
  ]);
  const spec = buildTenderSpec(ex, bigBid, { id: "b", fileName: "b.pdf", pdfUrl: "" });
  assert.deepEqual(spec.unknown_fields, ["min_single_work_order_lakhs"], "no estimated value, so the order value is unknown");
  assert.ok(spec.extraction_notes.some((n) => /35%/.test(n) && /estimated value/.test(n)));
  const labels = spec.packet_sequence.map((p) => p.label);
  assert.ok(labels.includes("Experience Criteria / Past Performance"), "same Vault document, one section");
  assert.ok(labels.includes("Bidder Turnover / OEM Annual Turnover"));
  assert.equal(spec.epbg_pct, 4);
  assert.equal(spec.packet_order_source, "gem_list");
  assert.equal(spec.clauses.packet_order.source_page, 2, "the packet order cites GeM's list");
});

test("turnover rule: a manufacturer below GeM's OEM turnover gets VERIFY, not PASS", () => {
  const ex = extractTender(bigBid);
  const spec = buildTenderSpec(ex, bigBid, { id: "b", fileName: "b.pdf", pdfUrl: "" });
  const r = runDeterministicAudit({ ...INITIAL_COMPANY, seller_type: "manufacturer", avg_turnover_lakhs: 64.2 }, INITIAL_VAULT_DOCS, spec, false);
  const t = r.checks.find((c) => c.rule_id === "RULE_TURNOVER_MATH");
  assert.equal(t.status, "VERIFY");
  assert.match(t.explanation_en, /OEM/);
  const wo = r.checks.find((c) => c.rule_id === "RULE_PAST_WORK_ORDER");
  assert.equal(wo.status, "VERIFY");
  assert.equal(wo.source_page, 3, "cites the ATC clause that asks for past orders");
  assert.match(wo.explanation_en, /35%/);
  assert.match(wo.explanation_en, /estimated value/);
});

test("quotes keep the English and drop garbled Hindi", () => {
  assert.equal(cleanQuote("बड बड ववरण ववरण / / Bid Details बड बड / / /Bid End Date/Time 20-02-2026 09:00:00"), "Bid Details Bid End Date/Time 20-02-2026 09:00:00");
  assert.equal(cleanQuote("Item Category Simultaneous DSC & TGA"), "Item Category Simultaneous DSC & TGA");
});
