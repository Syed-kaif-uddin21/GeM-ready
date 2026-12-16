// Regression tests from 64 public GeM bids (corpus fetched 9 Dec 2026; buyer-hosted copies, not bidplus).
// On 15 Dec 2026 the banned-clause check raised 35 flags on those bids and only 1 was right. Each wrong
// flag below is a real buyer clause, quoted as the PDF text gives it, with its bid number, so the same
// false alarm cannot come back. The one right flag must stay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewAtc } from "../src/lib/atcReview.ts";

const H = "बड बड ववरण ववरण";

// GeM's banned list as the Jan 2026 bids print it (items for brand, paper, samples, MSE policy, outside sites).
const list = [
  "Disclaimer",
  "The additional terms and conditions have been incorporated by the Buyer after approval of the Competent",
  "Authority in Buyer Organization. If any clause(s) is / are incorporated by the Buyer regarding following, the bid and",
  "resultant contracts shall be treated as null and void and such bids may be cancelled by GeM at any stage of",
  "bidding process without any notice:-",
  "1. Mentioning specific Brand or Make or Model or Manufacturer or Dealer name.",
  "2. Mandating submission of documents in physical form as a pre-requisite to qualify bidders.",
  "3. Seeking sample with bid or approval of samples during bid evaluation process.",
  "4. Incorporating any clause against the MSME policy and Preference to Make in India Policy.",
  "5. Reference of conditions published on any external site or reference to external documents/clauses.",
  "Further, if any seller has any objection/grievance against these additional clauses or otherwise on any aspect of",
  "this bid, they can raise their representation against the same by using the Representation window provided in",
  "the bid details field in Seller dashboard after logging in as a seller within 4 days of bid publication on GeM. Buyer",
  "is duty bound to reply to all such representations and would not be allowed to open bids if he fails to reply to",
  "such representations.",
].join("\n");

/** A one-clause bid: page 1 header, page 2 the buyer's clause, page 3 GeM's list. */
function bid(clause) {
  return [
    [`${H} /Bid Number: GEM/2026/B/7000009`, `${H} /Dated: 10-03-2026`, `${H} / / Bid Details`].join("\n"),
    ["Buyer Added Bid Specific Terms and Conditions", "Buyer Added text based ATC clauses", `1. ${clause}`].join("\n"),
    list,
  ];
}

const flagsFor = (clause) => (reviewAtc(bid(clause))?.flags ?? []).map((f) => f.kind);

const notBanned = [
  ["GEM/2025/B/6618066 and 14 more: the EMD draft on paper within 5 days, which GeM allows",
    "Bidder has to upload scanned copy / proof of the DD along with bid and has to ensure delivery of hardcopy to the Buyer within 5 days of Bid End date / Bid Opening date."],
  ["GEM/2026/B/7212525: the EMD as a fixed deposit, same rule",
    "Bidder has to upload scanned copy/ proof of the FDR along with bid and has to ensure delivery of hardcopy to the Buyer within 5 days of Bid End date/ Bid Opening date."],
  ["GEM/2024/B/5260026: performance security after award",
    "After award of contract, Successful Bidder can upload scanned copy of the DD in place of PBG and has to ensure delivery of hard copy to the original DD to the Buyer within 15 days of award of contract."],
  ["GEM/2026/B/7311083: asked only of the L-1 bidder, before the contract",
    "However, only the L-1 bidder must then provide a hard copy on ₹100 non-judicial stamp paper before issuing the GeM Contract/PO, please see ATC_Document or IP Document."],
  ["GEM/2025/B/6360763: an advance sample after award",
    "After award of contract – Successful Bidder shall have to get advance sample approved from buyer before bulk manufacturing / starting bulk supplies."],
  ["GEM/2025/B/6360763: the same bid's delivery-period clause on the advance sample",
    "If there is delay from buyer side in approval of advance sample – the delivery period shall be refixed without LD for the period of delay in sample approval."],
  ["GEM/2026/B/7418286: samples at the purchase order, with the PDF's broken word",
    "The competent authority has the right to reduce or increase the number of sample at the time of issue of P urchase Order"],
  ["GEM/2026/B/7076589: a link to join the pre-bid meeting",
    "Interested bidders may join the meeting through the following link: URL: https://bharatvc.nic.in/join/9397495812 Conference ID: 9397495812"],
  ["GEM/2026/B/7676747: 'branded' and the brand named on the letter head",
    "All materials must be new, branded, and ISI-marked Brand must be mention on letter head which is to be supplied by bidder."],
  ["GEM/2025/B/6855365 and 3 more: traders and dealers get no MSE benefit (GeM's own text excludes traders)",
    "It may be noted that benefit of EMD exemption and purchase preference to MSME will be given only to the manufacturers for the respective goods and service providers for respective services. Any trader including authorized dealer of OEM submitting MSME certificate will not be considered under MSME category for this bid and these benefits will not be applicable to such firm."],
  ["GEM/2026/B/7269802: a bid reserved for SC/ST micro and small enterprises",
    "Procurement under this bid is reserved for purchase from Micro and Small SC/ST Enterprises only whose credentials are validated online through UDYAM Portal. Bids from bidders other than MSE SC/ST enterprises shall be considered non responsive and shall not be considered for Technical and Financial evaluation and shall be technically disqualified."],
  ["GEM/2026/B/7525851: claim the EMD exemption under the right option",
    "For example if a firm wants to claim EMD exemption on the basis of MSME Udyam Certificate, the firm has to claim EMD exemption under MSE Category option on Gem Portal. If the firm claims exemption under any other category and submits MSME Udyam Certificate, his claim will not be considered and the bid will be rejected."],
];

for (const [name, clause] of notBanned) {
  test(`no false alarm: ${name}`, () => {
    assert.deepEqual(flagsFor(clause), []);
  });
}

test("the one right flag in the 64 bids stays: samples from every bidder for technical evaluation (GEM/2026/B/7090640)", () => {
  assert.deepEqual(
    flagsFor("As per the bid conditions, all participating bidders are required to submit samples of the quoted items before the last date of bid submission."),
    ["samples"],
  );
});

test("still flagged: paper copies of all documents before opening, a named make, and an MSE benefit taken away", () => {
  assert.deepEqual(flagsFor("Hard copy of all documents to be sent by courier before bid opening."), ["physical_docs"]);
  assert.deepEqual(flagsFor("Make: Siemens only."), ["brand"]);
  assert.deepEqual(flagsFor("EMD exemption is not applicable to MSEs for this bid."), ["against_mse_policy"]);
});
