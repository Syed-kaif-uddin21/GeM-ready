// Public GeM disqualification reasons, copied verbatim from documents four buyers published on their own websites
// (IMD, Invest India, IIM Mumbai, NIFTEM; collected 16 Dec 2026), replayed through the reason classifier.
// lane: placed = a pre-bid rule looks for it; new = a document reason no rule checks yet (queued);
//       outside = no document check could have caught it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyReason, recordResult, REASON_KINDS } from "../src/lib/rejectionLedger.ts";

const CASES = [
  { buyer: "India Meteorological Department", bid: "GEM/2025/B/6044537", bidder: "ARIGEN TECHNOLOGY PRIVATE LIMITED", lane: "new", kinds: ["past_order_size"],
    reason: "the firm failed to provide proof of a previously executed order involving a minimum of four servers and 100TB of storage capacity." },
  { buyer: "IMD", bid: "GEM/2025/B/6044537", bidder: "ARIGEN TECHNOLOGY PRIVATE LIMITED", lane: "outside", kinds: ["presentation_not_attended"],
    reason: "\"the firm did not attend the scheduled presentation and demonstration, nor did it submit any documents pertaining to employee strength certificates, a list of domain experts, or records related to Comprehensive Annual Maintenance Contracts (CAMC).\" (QCBS score 10/100)" },
  { buyer: "IMD", bid: "GEM/2025/B/6044537", bidder: "NEWGEN IT TECHNOLOGIES LIMITED", lane: "outside", kinds: ["score_below_cutoff","lack_of_understanding"],
    reason: "\"failed to achieve the minimum qualifying score of 70 marks mainly due to lack of understanding about the requirement mentioned in the RFP and they were unable to explain and present the complete proposed solution in front of the committee.\" (QCBS score 52/100)" },
  { buyer: "IMD", bid: "GEM/2025/B/6044537", bidder: "NEWGEN IT TECHNOLOGIES LIMITED", lane: "outside", kinds: ["lack_of_understanding"],
    reason: "The committee observed a lack of understanding of the scope of work and an absence of the necessary subject matter experts required for the proposed solution." },
  { buyer: "IMD", bid: "GEM/2025/B/6044537", bidder: "SS INFORMATION SYSTEMS PRIVATE LIMITED", lane: "placed", kinds: ["technical"],
    reason: "proposed firewall solution does not fully comply with the defined technical requirements and is therefore not suitable for further consideration." },
  { buyer: "IMD", bid: "GEM/2025/B/6044537", bidder: "SS INFORMATION SYSTEMS PRIVATE LIMITED", lane: "new", kinds: ["solution_size_limit"],
    reason: "In RFP it was asked to provide solution within 84U, but the M/s SS INFORMATION SYSTEMS PRIVATE LIMITED submitted their proposed solution more than 100U, thus as per technical compliance the proposed solution is not acceptable." },
  { buyer: "IMD", bid: "GEM/2025/B/6044537", bidder: "SS INFORMATION SYSTEMS PRIVATE LIMITED", lane: "new", kinds: ["solution_size_limit"],
    reason: "\"Although the RFP clearly specifies that the complete solution must be provided within two racks, the bidder presented a solution based on three racks during their presentation\" (QCBS score 67/100)" },
  { buyer: "IMD", bid: "GEM/2025/B/6044537", bidder: "INFOVIRGIN TECHNOLOGY SOLUTIONS PRIVATE LIMITED", lane: "placed", kinds: ["make_in_india","documents"],
    reason: "\"The bidder had declared themselves as a \"Class I Local Supplier\" [...] However, during the verification process, the bidder failed to submit the requisite and authorized documents as mandated in the tender conditions, despite being provided sufficient time and opportunity to respond.\" (QCBS score 73/100, above the 70 cut-off)" },
  { buyer: "Invest India", bid: "GEM/2026/B/7474981", bidder: "Tuteck Technologies", lane: "outside", kinds: ["score_below_cutoff"],
    reason: "Did not qualify due to Pro-rated score below 70 marks" },
  { buyer: "Invest India", bid: "GEM/2026/B/7226023", bidder: "Amantya Technologies Private Limited", lane: "outside", kinds: ["score_below_cutoff"],
    reason: "Did not qualify due to score below 70 marks" },
  { buyer: "Invest India", bid: "GEM/2026/B/7226023", bidder: "Ally Wired Soft Solutions Private Limited, Hyperlink Infosystem Private Limited, Keypoint Technologies", lane: "outside", kinds: ["did_not_participate"],
    reason: "Did Not Participate & hence, did not qualify" },
  { buyer: "Indian Institute of Management", bid: "GEM/2024/B/5593160", bidder: "All Services Global Private Limited; M/s. Ex-Serviceman Security Services; M/s. National Security Services; M/s. Susheela Mediatech Private Limited", lane: "outside", kinds: ["representation_not_filed"],
    reason: "The bidder has not submitted representation on the GeM Portal regarding their initial disqualification and the remarks provided. Hence, technically disqualified for opening of price bid." },
  { buyer: "IIM Mumbai", bid: "GEM/2024/B/5593160", bidder: "Het-Chint Hospitalities Private Limited", lane: "placed", kinds: ["experience","documents"],
    reason: "\"the bidder has not fulfilled with supporting documents as per the eligibility criteria of the tender. Hence, technically disqualified for the opening of the price bid.\" The committee recorded that its representation had: \"The bidder has resubmitted the same work orders as previously provided.\"" },
  { buyer: "IIM Mumbai", bid: "GEM/2024/B/5593160", bidder: "Nitya Enterprises", lane: "placed", kinds: ["documents"],
    reason: "the bidder has not fulfilled with supporting documents as per the eligibility criteria of the tender. Hence, technically disqualified for the opening of the price bid." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6328169", bidder: "PKS COMPUTER", lane: "placed", kinds: ["documents","letterhead_papers"],
    reason: "Only one row fails. \"Malicious Certificate on OEM Letter Head duly signed & Seal with bid no.\": \"Not Submitted on OEM Letter Head\". Every other row reads \"Submitted\". Remarks: \"Please complie with not submitted documents, Upload on GEM portal\". Result: \"Disqulified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6328169", bidder: "MEGANET TECHNOLOGIES GLOBAL LIMITED", lane: "placed", kinds: ["turnover","mse_relief","documents"],
    reason: "Product name: \"Fusionstor\", in a bid for HP products. Udyam row: \"Udyam Not Submitted\". OEM turnover row: \"Document Not Submitted\". Remarks: \"Non HP Product - Not considered. Submit response on GEM portal\". Result: \"Disqulified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6328169", bidder: "CD Infoware", lane: "placed", kinds: ["oem","declaration","technical","documents","letterhead_papers"],
    reason: "\"OEM Authorization Certificate (MAF)\": \"Not Submitted\". Technical specifications: \"Not Submitted\". \"Warranty Declaration on OEM Letter Head\": \"Not Submitted\". Remarks: \"Please complie with not submitted documents, Upload on GEM portal\". Result: \"Disqulified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6328169", bidder: "MASCOM ELECTRONICS PRIVATE LIMITED", lane: "placed", kinds: ["technical","documents","letterhead_papers"],
    reason: "Technical specifications: \"Not Submitted\". Escalation Matrix, Service Centre List, Toll Free Number and Malicious Certificate rows: \"Not Submitted on OEM Letter Head\". Remarks: \"Please complie with not submitted documents, Upload on GEM portal\". Result: \"Disqulified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6328169", bidder: "SOLUTIONS COMPUTERS SYSTEM", lane: "placed", kinds: ["technical","documents","letterhead_papers"],
    reason: "Technical specifications: \"Not Submitted\". Malicious Certificate row: \"Not Submitted on OEM Letter Head\". \"We required material as per attached Specification in ATC\": \"Not Submitted\". Remarks: \"Please complie with not submitted documents, Upload on GEM portal\". Result: \"Disqulified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "SHIVAM CORPORATION", lane: "placed", kinds: ["certificate"],
    reason: "Row \"OEM should have [...] ii) ISO 27001:2013 Certified\": \"Valid upto-19/04/2025 (Expired)\" (underlined in the sheet). Result: \"Disqualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "TEAM COMPUTERS PVT LTD", lane: "placed", kinds: ["experience","certificate","documents"],
    reason: "3-year experience row: \"Document Not Submitted\". \"Past Performance 10 % of estimated cost\": \"Document Not Submitted\". ISO 27001 row: \"Valid upto-19/04/2025 (Expired)\". Result: \"Dis-qualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "TECHB INFOSOLUTION PRIVATE LIMITED", lane: "placed", kinds: ["experience","certificate","documents"],
    reason: "Experience row: \"Document Not Submitted for the related work\". Past Performance: \"Document Not Submitted\". OEM ISO certificates: \"Document Not Submitted\". Result: \"Dis-qualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "TECHNOPOINT SOLUTIONS PRIVATE LIMITED", lane: "placed", kinds: ["experience","documents"],
    reason: "Experience row (minimum three years): \"2024 (only for one year)\". Past Performance: \"Document Not Submitted\". Result: \"Dis-Qualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "TESCOM BUSINESS SOLUTIONS LLP", lane: "placed", kinds: ["turnover","experience","declaration","documents"],
    reason: "OEM turnover, experience, past performance and ATC items b) to j): \"Document Not Submitted\". Those items include \"Offered OEM should not be blacklisted or banned from any Central Govt, State Govt and PSU's in last 5 years\" and \"The Solution should have AV-Test Certification for Endpoint security.\" Result: \"Dis-qualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "ATRAKSH SOLUTIONS LLP", lane: "placed", kinds: ["turnover","experience","documents"],
    reason: "Bidder turnover row: \"Authenticate Document not Submitted\". Experience and past performance: \"Document Not Submitted\". ATC e) to j): \"Document Not Submitted\". Result: \"Disqualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "BIZ SECURE LABS PRIVATE LIMITED", lane: "placed", kinds: ["turnover","experience","certificate","documents"],
    reason: "Experience row: \"2023, 2024 (2 Years).\". OEM turnover: \"Document Not Submitted\". ISO row: \"Certificate Not Submitted\" (twice) and \"valid up to 26/12/2024 (Expired)\". Result: \"Disqualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "MICROWORLD SOFTWARE SERVICES PRIVATE LIMITED", lane: "placed", kinds: ["turnover","experience","documents","offices"],
    reason: "OEM average turnover: \"Document Not Submitted\". ATC b) \"OEM / Bidder should have office in PAN India presence with at least 15+ registered offices in India.\" plus e), f), g), h) and j) \"Solution should have 6+ Patents for Malware & Ransomware Protection.\": \"Document Not Submitted\". Its experience row (\"2020, 2021, 2022, 2023, 2024 (5 Years)\") was not marked. Result: \"Disqualified\"." },
  { buyer: "IIM Mumbai", bid: "GEM/2025/B/6201347", bidder: "PLUS BUSINESS INFOTECH PRIVATE LIMITED", lane: "placed", kinds: ["turnover","experience","documents"],
    reason: "Bidder turnover: \"Document Not Submitted\". 3-year experience: \"Document Not Submitted\". Every ATC item reads \"Submitted\". Result: \"Disqualified\"." },
  { buyer: "National Institute of Food Technology Entrepreneurship and Management", bid: "GEM/2023/B/3932925", bidder: "Kritika Hospitality", lane: "placed", kinds: ["turnover","experience","certificate","identity","documents"],
    reason: "Cells read \"Not Enclosed\" for: GST No.; ESI Registration No.; EPF Registration No.; License No. under Contract Labour (R&A) Act; Balance Sheet & Profit & Loss A/c; FSSAI Certificate; letters from at least 03 organizations. Eligibility row: \"Not Eligible\"." },
  { buyer: "NIFTEM", bid: "GEM/2023/B/3932925", bidder: "Dharam Hospitality", lane: "placed", kinds: ["turnover","experience","identity","documents"],
    reason: "Cells read \"Not Enclosed\" for: Year of Incorporation; Length of relevant experience; Work Registration No.; workplace list; PAN No.; Annual Turnover; Bank Details. Eligibility row: \"Not Eligible\"." },
  { buyer: "NIFTEM", bid: "GEM/2023/B/3932925", bidder: "Shourya Caterers", lane: "placed", kinds: ["documents"],
    reason: "Cells read \"Not Enclosed\" for Work Registration No. and No. of Staff on Roll, among others. Eligibility row: \"Not Eligible\"." },
];

const laneOf = (reason) => {
  const kinds = classifyReason(reason);
  if (!kinds.length) return "unplaced";
  const e = recordResult({ bidNumber: "B", result: "disqualified", reason, reportedAt: "2026-12-16T00:00:00Z" }, []);
  if (e.verdict === "outside") return "outside";
  return kinds.some((k) => k.rules.length) ? "placed" : "new";
};

for (const [i, c] of CASES.entries()) {
  test(`public reason ${i + 1}: ${c.buyer}, ${c.bid}, ${c.bidder}`, () => {
    assert.deepEqual(classifyReason(c.reason).map((k) => k.id), c.kinds);
    assert.equal(laneOf(c.reason), c.lane);
  });
}

test("public reasons, totals: 31 reasons, every one placed, queued as new, or outside; none wrongly placed or unplaced", () => {
  assert.equal(CASES.length, 31);
  const lanes = CASES.map((c) => laneOf(c.reason));
  const n = (l) => lanes.filter((x) => x === l).length;
  assert.deepEqual([n("placed"), n("new"), n("outside"), n("unplaced")], [21, 3, 7, 0]);
  // a "new" reason is queued: with no rule row in the check, the ledger says so
  for (const c of CASES.filter((x) => x.lane === "new")) {
    const e = recordResult({ bidNumber: c.bid, result: "disqualified", reason: c.reason, reportedAt: "2026-12-16T00:00:00Z" }, []);
    assert.equal(e.verdict, "new", c.reason);
  }
  assert.ok(REASON_KINDS.filter((k) => k.noRuleYet).every((k) => k.rules.length === 0));
});

test("a representation not filed is not a missing document, and PAN India is not a PAN card", () => {
  assert.deepEqual(classifyReason("The bidder has not submitted representation on the GeM Portal").map((k) => k.id), ["representation_not_filed"]);
  assert.ok(!classifyReason("OEM should have office in PAN India presence").some((k) => k.id === "identity"));
  assert.ok(!classifyReason("Not Submitted on OEM Letter Head").some((k) => k.id === "oem"));
});
