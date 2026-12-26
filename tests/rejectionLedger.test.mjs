// The rejection ledger: results reported after the bid, placed against the check that ran before it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COURT_CASES,
  REASON_KINDS,
  classifyReason,
  casesFor,
  recordResult,
  representationDue,
  hoursLeft,
  buyerRecord,
  ruleQueue,
  ledgerTotals,
  raiseAdvice,
  disqualificationDraft,
} from "../src/lib/rejectionLedger.ts";
import { ATC_PATTERNS } from "../src/lib/atcPatterns.ts";

const auditSource = readFileSync(new URL("../src/lib/rulesEngine.ts", import.meta.url), "utf8") +
  readFileSync(new URL("../src/lib/atcRequirements.ts", import.meta.url), "utf8");
const atcIds = ATC_PATTERNS.map((p) => `ATC_REQ_${p.id.toUpperCase().replace(/-/g, "_")}`);

test("every rule a reason kind points to exists in the engine, so a ledger link can never dangle", () => {
  for (const k of REASON_KINDS) {
    for (const r of k.rules) {
      const ok = r.startsWith("ATC_REQ_") ? atcIds.some((id) => id.startsWith(r)) : auditSource.includes(`"${r}"`);
      assert.ok(ok, `${k.id}: ${r} matches no rule`);
    }
  }
});

test("every court case has a source, a date, known kinds, and the 8 we reviewed are all there", () => {
  assert.equal(COURT_CASES.length, 8);
  const kinds = new Set(REASON_KINDS.map((k) => k.id));
  for (const c of COURT_CASES) {
    assert.match(c.url, /^https:\/\//);
    assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(c.kinds.length && c.kinds.every((k) => kinds.has(k)), c.id);
  }
  assert.equal(COURT_CASES.filter((c) => c.lostInCourt).length, 7, "bidders lost 7 of the 8 in court");
  assert.equal(COURT_CASES.filter((c) => c.cover === "outside_documents").length, 1, "the shared IP address is outside any document check");
});

test("the reasons the courts recorded are placed in the right kinds", () => {
  const ids = (r) => classifyReason(r).map((k) => k.id);
  assert.deepEqual(ids("fails to qualify in Financial Turnover criterion"), ["turnover"]); // Canwork, as the portal gave it
  assert.deepEqual(ids("unresponsive for submitting false declaration"), ["declaration"]); // Vertel
  assert.deepEqual(
    ids("non-submission of copies of relevant letters of acceptance/award or Work Completion Certificate"),
    ["experience", "documents"],
  ); // Bothra
  assert.deepEqual(ids("bid submitted from the same IP address as another bidder"), ["ip_address"]); // M K Jee
  assert.deepEqual(ids(""), []);
});

test("a flag can show the real bids lost on it", () => {
  assert.deepEqual(casesFor("RULE_TURNOVER_MATH").map((c) => c.id), ["canwork", "masjid_moth", "digitech"]);
  assert.ok(casesFor("ATC_REQ_EXPERIENCE_PROOF").some((c) => c.id === "trijal"));
  assert.ok(casesFor("RULE_MANDATORY_DECLARATIONS").some((c) => c.id === "vertel"));
  assert.deepEqual(casesFor("RULE_SOMETHING_ELSE"), []);
});

const check = (status) => [
  { rule_id: "RULE_IDENTITY_PAN_GST", title: "PAN and GST match", status: "PASS" },
  { rule_id: "RULE_TURNOVER_MATH", title: "Turnover meets the bid", status },
];

test("we warned you: disqualified on turnover after our check failed turnover", () => {
  const e = recordResult(
    { bidNumber: "GEM/2026/B/7000010", buyer: "Demo Railway Division", result: "disqualified", reason: "fails to qualify in Financial Turnover criterion", resultAt: "2026-09-01T10:00:00+05:30", reportedAt: "2026-09-01T12:00:00+05:30" },
    check("FAIL_FATAL"),
  );
  assert.equal(e.verdict, "warned");
  assert.deepEqual(e.matched.map((m) => m.rule_id), ["RULE_TURNOVER_MATH"]);
  assert.equal(e.refund, null);
  assert.equal(e.representationDue, "2026-09-03T04:30:00.000Z");
  assert.ok(e.cases.includes("canwork"));
  assert.equal(raiseAdvice(e).advice, "unlikely", "we found it short before the bid: a representation cannot add the document");
});

test("we missed it: PASS from the seller's documents means the fee back (with GeM's screenshot) and a rule to fix", () => {
  const report = { bidNumber: "GEM/2026/B/7000011", buyer: "Demo Railway Division", result: "disqualified", reason: "Turnover criteria not met", reportedAt: "2026-09-01T12:00:00Z" };
  const e = recordResult(report, check("PASS"));
  assert.equal(e.verdict, "missed");
  assert.equal(e.refund, "needs_screenshot");
  assert.equal(recordResult({ ...report, screenshot: true }, check("PASS")).refund, "due");
  assert.equal(e.representationDue, null, "no result time, no deadline: we don't guess one");
  assert.equal(raiseAdvice(e).advice, "worth_raising");
  assert.deepEqual(ruleQueue([e]), [{ bidNumber: "GEM/2026/B/7000011", buyer: "Demo Railway Division", reason: "Turnover criteria not met", verdict: "missed", fix: ["RULE_TURNOVER_MATH"] }]);
});

test("no refund for what the seller ticked themselves: PASS only because they clicked 'I meet this'", () => {
  const rows = [{ rule_id: "ATC_REQ_EXPERIENCE_YEARS", title: "3 years of experience", status: "PASS", seller_confirmed: true }];
  const e = recordResult({ bidNumber: "B9", result: "disqualified", reason: "experience certificate not as per ATC", reportedAt: "2026-11-01T00:00:00Z", screenshot: true }, rows);
  assert.equal(e.verdict, "you_confirmed");
  assert.equal(e.refund, null);
  assert.equal(raiseAdvice(e).advice, "your_call");
  assert.deepEqual(ruleQueue([e]), [], "not a rule miss");
});

test("outside any document check, and a pass: a shared IP address, and a qualified bid", () => {
  const ip = recordResult({ bidNumber: "B1", result: "disqualified", reason: "same IP address as another bidder", reportedAt: "2026-10-13T00:00:00Z" }, check("PASS"));
  assert.equal(ip.verdict, "outside");
  assert.equal(raiseAdvice(ip).advice, "unlikely");
  const ok = recordResult({ bidNumber: "B2", result: "qualified", reportedAt: "2026-10-13T00:00:00Z" }, check("PASS"));
  assert.deepEqual([ok.verdict, ok.refund, ok.representationDue, raiseAdvice(ok)], ["qualified", null, null, null]);
});

test("never twice: a reason no rule covers is queued; once a person teaches the rule, the same reason is placed and checked", () => {
  const reason = "Bidder has not quoted for all items of the BoQ";
  const rows = [...check("PASS"), { rule_id: "ATC_REQ_SCOPE_OF_SUPPLY", title: "Scope of supply", status: "VERIFY" }];
  const before = recordResult({ bidNumber: "B3", result: "disqualified", reason, reportedAt: "2026-11-01T00:00:00Z" }, rows);
  assert.equal(before.verdict, "new");
  assert.equal(ruleQueue([before]).length, 1);
  const taught = [{ id: "boq_all_items", label: "Quote for every item", rx: /all\s+items|\bBoQ\b/i, rules: ["ATC_REQ_SCOPE_OF_SUPPLY"] }];
  const after = recordResult({ bidNumber: "B4", result: "disqualified", reason, reportedAt: "2026-11-20T00:00:00Z" }, rows, taught);
  assert.equal(after.verdict, "warned", "the next seller's check already shows it");
  assert.deepEqual(after.kinds, ["boq_all_items"]);
});

test("the 48-hour window and the hours left", () => {
  const due = representationDue("2026-09-01T10:00:00Z");
  assert.equal(due, "2026-09-03T10:00:00.000Z");
  assert.equal(hoursLeft(due, "2026-09-03T00:30:00Z"), 9);
  assert.equal(hoursLeft(due, "2026-09-04T00:00:00Z"), 0);
  assert.equal(representationDue("not a date"), null);
});

test("the buyer's record: counts only, however sellers typed the name, and nothing until 5 reports", () => {
  const r = (buyer, reason, result = "disqualified") => recordResult({ bidNumber: "X", buyer, result, reason, reportedAt: "2026-11-01T00:00:00Z" }, check("FAIL_FATAL"));
  const entries = [
    r("Demo Hospital Ltd.", "Turnover not as per bid"),
    r("demo hospital limited", "fails in turnover criterion"),
    r("DEMO HOSPITAL", "experience certificate without work order"),
    r("Another Buyer", "Turnover short"),
  ];
  const four = buyerRecord(entries, "Demo Hospital");
  assert.deepEqual([four.reports, four.needed, four.shown, four.disqualified, four.kinds], [3, 2, false, null, []]);
  const five = buyerRecord([...entries, r("Demo Hospital", "", "qualified"), r("Demo Hospital", "turnover below the bid")], "Demo Hospital");
  assert.deepEqual([five.reports, five.shown, five.disqualified], [5, true, 4]);
  assert.deepEqual(five.kinds.map((m) => [m.kind, m.count]), [["turnover", 3], ["experience", 1]]);
  assert.ok(five.kinds.every((k) => Object.keys(k).join() === "kind,label,count"), "no seller, bid number or reason text");
  assert.equal(buyerRecord(entries, "").shown, false);
  const t = ledgerTotals(entries);
  assert.equal(t.reported, 4);
  assert.equal(t.warned, 3, "the experience reason had no row in this check, so it is new");
  assert.equal(t.new, 1);
});

test("the representation draft quotes the reason, points only to documents already uploaded, and never says it was sent", () => {
  const d = disqualificationDraft({
    bidNumber: "GEM/2026/B/7000012",
    reason: "fails to qualify in Financial Turnover criterion",
    sellerName: "Demo Engineering Works",
    signatory: "Demo Signatory",
    designation: "Proprietor",
    evidence: [{ title: "CA certificate of turnover, FY 2023-24 to 2025-26", page: 7 }],
  });
  assert.match(d, /Bid No\. GEM\/2026\/B\/7000012/);
  assert.match(d, /“fails to qualify in Financial Turnover criterion”/);
  assert.match(d, /already uploaded with our bid/);
  assert.match(d, /not submitting any new document/);
  assert.match(d, /page 7 of our bid documents/);
  assert.doesNotMatch(d, /we have sent|GeM-Ready|submitted on your behalf/i);
  assert.match(disqualificationDraft({ bidNumber: "", reason: "x" }), /which document was found short/);
});
