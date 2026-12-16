// The buyer's ATC checked against the banned-clause list in a GeM bid's own Disclaimer.
// Page texts follow the layout of two public GeM bids (Jan 2026: 16-item list with a 4-day
// representation limit; Sep 2026: 14-item list, no limit, EMD named only as an exception).
import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewAtc, representationDays, representationDeadline, representationDraft } from "../src/lib/atcReview.ts";
import { extractTender, buildTenderSpec } from "../src/lib/tenderExtractor.ts";
import { runDeterministicAudit } from "../src/lib/rulesEngine.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS } from "../src/lib/mockData.ts";

const H = "बड बड ववरण ववरण";

const janList = [
  "Disclaimer",
  "The additional terms and conditions have been incorporated by the Buyer after approval of the Competent",
  "Authority in Buyer Organization. If any clause(s) is / are incorporated by the Buyer regarding following, the bid and",
  "resultant contracts shall be treated as null and void and such bids may be cancelled by GeM at any stage of",
  "bidding process without any notice:-",
  "1. Definition of Class I and Class II suppliers in the bid not in line with the extant Order / Office Memorandum issued by DPIIT in this regard.",
  "2. Seeking EMD submission from bidder(s), including via Additional Terms & Conditions, in contravention to exemption provided to such sellers under GeM GTC.",
  "3. Mentioning specific Brand or Make or Model or Manufacturer or Dealer name.",
  "4. Mandating submission of documents in physical form as a pre-requisite to qualify bidders.",
  "5. Seeking sample with bid or approval of samples during bid evaluation process.",
  "6. Seeking experience from specific organization / department / institute only or from foreign / export",
  "6 / 7",
  "experience.",
  "7. Incorporating any clause against the MSME policy and Preference to Make in India Policy.",
  "8. Reference of conditions published on any external site or reference to external documents/clauses.",
  "9. Asking for any Tender fee / Bid Participation fee / Auction fee in case of Bids / Forward Auction, as the case may be.",
  "Further, if any seller has any objection/grievance against these additional clauses or otherwise on any aspect of",
  "this bid, they can raise their representation against the same by using the Representation window provided in",
  "the bid details field in Seller dashboard after logging in as a seller within 4 days of bid publication on GeM. Buyer",
  "is duty bound to reply to all such representations and would not be allowed to open bids if he fails to reply to",
  "such representations.",
  "All GeM Sellers/Service Providers shall ensure full compliance with all applicable labour laws.",
].join("\n");

const janBid = [
  [
    `${H} /Bid Number: GEM/2026/B/7000002`,
    `${H} /Dated: 30-01-2026`,
    `${H} / / Bid Details`,
    `${H} / / /Bid End Date/Time 20-02-2026 09:00:00`,
    `${H} /Organisation Name Demo Machine Tools Limited`,
    "Make in India purchase preference applies as per the Order.",
  ].join("\n"),
  [
    "Buyer Added Bid Specific Terms and Conditions",
    "Buyer Added text based ATC clauses",
    "1. ITEM TO BE SUPPLIED AS PER STANDARD DRAWING",
    "2. QTY REQUIRED ONLY ONE",
    "3. PAYMENT TERM IS 60 DAYS CREDIT AFTER ACCEPT OF MATERIAL.",
    "4. AUTHORIZATION CERTIFICATE IS REQUIRED FOR MAKE AS PER DRAWING NO. 1674225B.",
    "5. Two samples shall be submitted along with the bid for approval.",
    "6. Hard copy of all documents to be sent by courier before bid opening.",
    "7. No tender fee is applicable.",
  ].join("\n"),
  janList,
];

const sepList = [
  "Disclaimer",
  "The Additional Terms and Conditions (ATC) have been incorporated by the Buyer after approval of their",
  "Competent Authority. If any of the clause(s) is/are incorporated by the Buyer regarding the following, the bid &",
  "resultant contract shall be treated as null & void. Further, GeM reserves the right, at its sole discretion, to cancel",
  "the bid forthwith, without issuance of any prior notice or intimation :-",
  "1. Mandating procurement of / from specific Brand / Make / Model / Manufacturer / Dealer except in case of Single Bid / Proprietary Article Certificate (PAC) Buying.",
  "2. Mandating submission of documents (other than EMD and signed Integrity Pact - which can be submitted within 5 days of bid opening) in physical form as a pre-requisite to qualify bidders.",
  "3. Asking for any Tender fee / Bid Participation fee, as the case may be.",
  "4. Buyer added ATC Clauses which are in contravention of clauses defined in bid detail section, including specifications, EMD Detail, ePBG Detail and MII and MSE Purchase Preference sections of the bid, unless otherwise allowed by the applicable GeM GTC.",
  "Further, if any seller has any objection/grievance against these additional clauses or otherwise on any aspect of",
  "this bid, they can raise their representation against the same by using the Representation window provided in",
  "the bid details field in Seller dashboard after logging in as a seller. Buyer is duty bound to reply to all such",
  "representations and would not be allowed to open bids if he fails to reply to such representations.",
].join("\n");

const sepBid = [
  [`${H} /Bid Number: GEM/2026/B/7000003`, `${H} /Dated: 23-09-2026`, `${H} / / Bid Details`].join("\n"),
  [
    "Buyer Added Bid Specific Terms and Conditions",
    "1. EMD exemption is not applicable to MSEs for this bid; all bidders shall deposit EMD.",
    "2. Bid participation fee of Rs. 1000 shall be paid by demand draft.",
  ].join("\n"),
  sepList,
];

test("reads GeM's banned list from the bid itself, with item numbers, pages and the 4-day representation limit", () => {
  const r = reviewAtc(janBid);
  assert.ok(r);
  assert.equal(r.disclaimerPage, 3);
  assert.equal(r.banned.length, 9);
  assert.deepEqual(r.banned.map((b) => b.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.match(r.banned[5].text, /foreign \/ export experience\.$/, "an item split by a page footer is joined, footer dropped");
  assert.doesNotMatch(r.banned[5].text, /6 \/ 7/);
  assert.equal(r.representation.days, 4);
  assert.match(r.representation.quote, /^Further, if any seller has any objection/);
  assert.match(r.representation.quote, /such representations\.$/);
});

test("flags buyer clauses that match an item on this bid's list, quoting both, and skips 'no tender fee'", () => {
  const r = reviewAtc(janBid);
  const byKind = Object.fromEntries(r.flags.map((f) => [f.kind, f]));
  assert.deepEqual(Object.keys(byKind).sort(), ["brand", "physical_docs", "samples"]);
  assert.equal(byKind.brand.rule.n, 3);
  assert.equal(byKind.brand.page, 2);
  assert.equal(byKind.brand.quote, "AUTHORIZATION CERTIFICATE IS REQUIRED FOR MAKE AS PER DRAWING NO. 1674225B.");
  assert.equal(byKind.samples.rule.n, 5);
  assert.equal(byKind.physical_docs.rule.n, 4);
  assert.equal(byKind.fee, undefined, "'No tender fee is applicable' is not a fee demand");
  assert.deepEqual(r.paymentTerm, { days: 60, page: 2, quote: "PAYMENT TERM IS 60 DAYS CREDIT AFTER ACCEPT OF MATERIAL." });
});

test("a list that names EMD only as an exception does not turn an EMD clause into an 'EMD' flag; the MSE item catches it", () => {
  const r = reviewAtc(sepBid);
  assert.equal(r.banned.length, 4);
  assert.equal(r.representation.days, null, "this bid gives no time limit");
  const kinds = r.flags.map((f) => f.kind).sort();
  assert.deepEqual(kinds, ["against_mse_policy", "fee"]);
  assert.equal(r.flags.find((f) => f.kind === "against_mse_policy").rule.n, 4);
  assert.equal(r.flags.find((f) => f.kind === "fee").rule.n, 3);
});

test("nothing to compare with: a bid with no GeM disclaimer list gives no review", () => {
  assert.equal(reviewAtc(["Some tender", "Terms: deliver in 30 days. Samples required."]), null);
});

test("representation deadline is the bid date plus the bid's limit, and none without a limit", () => {
  assert.equal(representationDeadline("2026-01-30", 4), "2026-02-03");
  assert.equal(representationDeadline("2026-12-30", 4), "2027-01-03");
  assert.equal(representationDeadline("2026-09-23", null), null);
  assert.equal(representationDeadline(undefined, 4), null);
});

// GeM seller FAQ (read 15 Dec 2026, https://gem.gov.in/userFaqs/seller): "within 1 day for Bids with Bid duration
// between 3 to 5 days, within 2 days for Bid duration between 6 to 9 days" and "within 4 days for Bids with Bid
// duration of 10 or above days". 35 of our 64 public bids (Sep 2026 template) print no number.
test("no number printed: the window follows GeM's rule for the bid's length, and the bid's own number wins", () => {
  assert.equal(representationDays("2026-09-23", null, "2026-09-26"), 1, "3-day bid");
  assert.equal(representationDays("2026-09-23", null, "2026-09-28"), 1, "5-day bid");
  assert.equal(representationDays("2026-09-23", null, "2026-09-29"), 2, "6-day bid");
  assert.equal(representationDays("2026-09-23", null, "2026-10-02"), 2, "9-day bid");
  assert.equal(representationDays("2026-09-23", null, "2026-10-03"), 4, "10-day bid");
  assert.equal(representationDays("2026-09-23", null, "2026-10-14"), 4, "21-day bid");
  assert.equal(representationDays("2026-09-23", null, "2026-09-25"), null, "under 3 days: no rule");
  assert.equal(representationDays("2026-09-23", null, undefined), null, "no end date: no guess");
  assert.equal(representationDays("2026-09-23", 4, "2026-09-26"), 4, "the bid's printed limit wins");
  assert.equal(representationDeadline("2026-09-23", null, "2026-10-14"), "2026-09-27");
  assert.equal(representationDeadline("2026-12-30", null, "2027-01-04"), "2026-12-31");
});

test("the audit shows the check as VERIFY with the deadline, and PASS when nothing matches", () => {
  const spec = buildTenderSpec(extractTender(janBid), janBid, { id: "j", fileName: "j.pdf", pdfUrl: "" });
  assert.equal(spec.bid_date, "2026-01-30");
  const r = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, spec, false);
  const c = r.checks.find((x) => x.rule_id === "RULE_ATC_BANNED_CLAUSES");
  assert.equal(c.status, "VERIFY");
  assert.match(c.explanation_en, /3 buyer clauses may fall under GeM's own banned list/);
  assert.match(c.explanation_en, /within 4 days of the bid date \(until 03-Feb-2026; you can raise it only once\)/);
  assert.match(c.explanation_en, /you decide whether to send it/);
  assert.match(c.explanation_kn, /Representation window/);
  assert.match(c.explanation_hi, /Representation window/);

  const clean = janBid.slice();
  clean[1] = "Buyer Added Bid Specific Terms and Conditions\n1. Delivery to consignee stores within 30 days.";
  const spec2 = buildTenderSpec(extractTender(clean), clean, { id: "k", fileName: "k.pdf", pdfUrl: "" });
  const c2 = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, spec2, false).checks.find((x) => x.rule_id === "RULE_ATC_BANNED_CLAUSES");
  assert.equal(c2.status, "PASS");
  assert.match(c2.explanation_en, /read the ATC yourself/);
});

test("sample tenders (no PDF) get no ATC check, so their verdicts do not change", async () => {
  const { SAMPLE_TENDERS } = await import("../src/lib/mockData.ts");
  for (const t of SAMPLE_TENDERS) {
    const r = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, t, false);
    assert.equal(r.checks.some((x) => x.rule_id === "RULE_ATC_BANNED_CLAUSES"), false);
  }
});

test("the buyer's own payment term in the ATC is read with its page, and a bid without one has none", () => {
  const spec = buildTenderSpec(extractTender(janBid), janBid, { id: "j", fileName: "j.pdf", pdfUrl: "" });
  assert.equal(spec.atc_review.paymentTerm.days, 60);
  assert.equal(spec.atc_review.paymentTerm.page, 2);
  const plain = buildTenderSpec(extractTender(sepBid), sepBid, { id: "s", fileName: "s.pdf", pdfUrl: "" });
  assert.equal(plain.atc_review?.paymentTerm, undefined);
});

test("the representation draft quotes each clause and GeM's item, signs as the seller, and never claims it was sent", () => {
  const r = reviewAtc(janBid);
  const text = representationDraft({ review: r, bidNumber: "GEM/2026/B/7000002", title: "Hydraulic pump", sellerName: "Demo Seller Pvt Ltd", signatory: "A. Owner", designation: "Proprietor" });
  assert.match(text, /^Subject: Representation on Bid No\. GEM\/2026\/B\/7000002/);
  assert.match(text, /ATC clause \(page 2\): "AUTHORIZATION CERTIFICATE IS REQUIRED FOR MAKE AS PER DRAWING NO\. 1674225B\."/);
  assert.match(text, /Disclaimer item 3 \(page 3\): "Mentioning specific Brand/);
  assert.match(text, /Demo Seller Pvt Ltd\nA\. Owner, Proprietor$/);
  assert.doesNotMatch(text, /has been (sent|submitted)|we have submitted/i);
});

// Bid fields vs the buyer's ATC. Modelled on two court cases: a bid field said OEM turnover ₹100 lakh
// while the ATC said ₹100 crore (Masjid Moth Cable Network v. UoI, Delhi HC, 2026, reported), and a
// micro enterprise relying on "MSE relaxation: Yes" lost to the tender's own 1.5x turnover clause
// (Canwork Amenities v. UoI, Rajasthan HC, 16 Sep 2026).
const fieldsBid = [
  [
    `${H} /Bid Number: GEM/2026/B/7000004`,
    `${H} /Dated: 01-09-2026`,
    `${H} / / Bid Details`,
    "Minimum Average Annual Turnover of the bidder (For 3 Years) 32 Lakh (s)",
    "OEM Average Turnover (Last 3 Years) 100 Lakh (s)",
    "Years of Past Experience Required for same/similar service 3 Year (s)",
    "MSE Exemption for Years of Experience and Turnover Yes",
  ].join("\n"),
  [
    "Buyer Added Bid Specific Terms and Conditions",
    "1. The OEM of the offered product shall have an average annual turnover of Rs. 100 Crore in the last three financial years.",
    "2. The bidder must have 5 years of experience in similar supplies.",
    "3. Bidder turnover: the bidder shall have aggregate turnover of 1.5 times the estimated bid value in the last three financial years.",
  ].join("\n"),
  sepList,
];

test("bid fields vs ATC: OEM turnover ₹100 lakh vs ₹100 crore, 3 vs 5 years, and an MSE exemption the ATC does not repeat", () => {
  const ex = extractTender(fieldsBid);
  assert.equal(ex.minTurnoverLakhs.value, 32);
  assert.equal(ex.oemTurnoverLakhs.value, 100);
  assert.equal(ex.mseExemption.value, true);
  const r = buildTenderSpec(ex, fieldsBid, { id: "f", fileName: "f.pdf", pdfUrl: "" }).atc_review;
  assert.deepEqual(r.conflicts.map((c) => c.kind), ["oem_turnover", "experience", "mse_exemption"]);
  const [oem, exp, mse] = r.conflicts;
  assert.deepEqual(oem.bidField, { label: "OEM average turnover", value: "₹100 lakh", page: 1 });
  assert.equal(oem.atc.value, "Rs. 100 Crore");
  assert.equal(oem.atc.page, 2);
  assert.equal(exp.bidField.value, "3 years");
  assert.equal(exp.atc.value, "5 years");
  assert.equal(mse.atc.value, "1.5 times the estimated bid value");
  assert.equal(
    mse.atc.quote,
    "Bidder turnover: the bidder shall have aggregate turnover of 1.5 times the estimated bid value in the last three financial years.",
    "the quote is not cut at the dot in 1.5"
  );
  assert.equal(r.contravention.n, 4, "the Disclaimer item that bans ATC clauses contradicting the bid details");
});

test("the audit: the MSE exemption no longer passes silently, and the new check lists each mismatch", () => {
  const spec = buildTenderSpec(extractTender(fieldsBid), fieldsBid, { id: "f", fileName: "f.pdf", pdfUrl: "" });
  const r = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, spec, false);
  const turnover = r.checks.find((x) => x.rule_id === "RULE_TURNOVER_MATH");
  assert.equal(turnover.status, "VERIFY");
  assert.match(turnover.explanation_en, /sets its own turnover rule \(1\.5 times the estimated bid value\)/);
  assert.match(turnover.explanation_en, /Canwork Amenities v\. Union of India, Rajasthan HC, 16 Sep 2026/);
  assert.match(turnover.explanation_kn, /Canwork/);
  assert.match(turnover.explanation_hi, /Canwork/);
  const c = r.checks.find((x) => x.rule_id === "RULE_ATC_FIELD_CONFLICTS");
  assert.equal(c.status, "VERIFY");
  assert.match(c.explanation_en, /OEM average turnover: ₹100 lakh in the bid details vs Rs\. 100 Crore in the ATC \(p\.2\)/);
  assert.match(c.explanation_en, /item 4, p\.3/);
  assert.match(c.explanation_en, /this bid gives no time limit, so raise it early/);
  assert.match(c.explanation_en, /you decide whether to send it/);

  // The same bid without the ATC clauses: the exemption text is back and the new check passes.
  // (The check can still be VERIFY for the separate OEM-turnover reason, so compare the wording.)
  const plain = fieldsBid.slice();
  plain[1] = "Buyer Added Bid Specific Terms and Conditions\n1. Delivery to consignee stores within 30 days.";
  const r2 = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, buildTenderSpec(extractTender(plain), plain, { id: "p", fileName: "p.pdf", pdfUrl: "" }), false);
  const turnover2 = r2.checks.find((x) => x.rule_id === "RULE_TURNOVER_MATH");
  assert.doesNotMatch(turnover2.explanation_en, /Canwork/);
  assert.match(turnover2.explanation_en, /The bid grants MSEs an exemption/);
  assert.equal(r2.checks.find((x) => x.rule_id === "RULE_ATC_FIELD_CONFLICTS").status, "PASS");
});

test("an explicit 'no exemption' clause is caught, and the draft quotes it once even when it is also a banned-list flag", () => {
  const pages = [
    `${H} / / Bid Details`,
    "Buyer Added Bid Specific Terms and Conditions\n1. No exemption from the turnover or experience criteria shall be given to MSEs or startups.",
    sepList,
  ];
  const r = reviewAtc(pages, { mseExemption: { value: true, page: 1, index: 0 } });
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].atc.value, "No exemption");
  assert.equal(r.conflicts[0].atc.quote, "No exemption from the turnover or experience criteria shall be given to MSEs or startups.");
  assert.ok(r.flags.some((f) => f.kind === "against_mse_policy"));
  const text = representationDraft({ review: r, bidNumber: "GEM/2026/B/7000005" });
  assert.equal(text.split("No exemption from the turnover").length - 1, 1);
});

test("no false alarms: an MSE ceiling, 'as indicated in the bid document', a matching figure, and values found inside the ATC", () => {
  const pages = [
    `${H} / / Bid Details`,
    [
      "Buyer Added Bid Specific Terms and Conditions",
      "1. MSEs are firms with turnover up to Rs 250 crore as per the MSMED Act.",
      "2. The minimum average annual financial turnover of the bidder should be as indicated in the bid document.",
      "3. The bidder shall have minimum average annual turnover of Rs. 32 Lakh, and MSEs are exempted from this criterion.",
    ].join("\n"),
    sepList,
  ];
  const fields = { turnoverLakhs: { value: 32, page: 1, index: 0 }, mseExemption: { value: true, page: 1, index: 0 } };
  assert.deepEqual(reviewAtc(pages, fields).conflicts, []);
  // A "field" that was actually read from the ATC page is not a bid field.
  assert.deepEqual(reviewAtc(pages, { turnoverLakhs: { value: 50, page: 2, index: 999 } }).conflicts, []);
});

test("the draft for bid-field conflicts names the bid details, cites GeM's contravention item, and asks which applies", () => {
  const spec = buildTenderSpec(extractTender(fieldsBid), fieldsBid, { id: "f", fileName: "f.pdf", pdfUrl: "" });
  const text = representationDraft({ review: spec.atc_review, bidNumber: "GEM/2026/B/7000004", sellerName: "Demo Seller Pvt Ltd" });
  assert.match(text, /^Subject: Representation on Bid No\. GEM\/2026\/B\/7000004: ATC clause\(s\) that may conflict with the bid details$/m);
  assert.match(text, /differ from the Bid Details of this bid\./);
  assert.match(text, /1\. ATC clause \(page 2\): "The OEM of the offered product shall have an average annual turnover of Rs\. 100 Crore/);
  assert.match(text, /Bid Details \(page 1\): OEM average turnover: ₹100 lakh/);
  assert.match(text, /Disclaimer item 4 \(page 3\): "Buyer added ATC Clauses which are in contravention/);
  assert.match(text, /confirm which requirement applies/);
  assert.doesNotMatch(text, /has been (sent|submitted)|we have submitted/i);
});
