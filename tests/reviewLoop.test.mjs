// What-to-do lines and the upload → review → fix → re-check loop, on the demo company and demo bid.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { runDeterministicAudit } from "../src/lib/rulesEngine.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";
import { nextStep } from "../src/lib/nextStep.ts";
import { snapshot, changesSince, loopState } from "../src/lib/reviewLoop.ts";

const bid = SAMPLE_TENDERS[0];
const audit = (docs = INITIAL_VAULT_DOCS, generated = false, tender = bid) =>
  runDeterministicAudit(INITIAL_COMPANY, docs, tender, generated);
const check = (r, id) => r.checks.find((c) => c.rule_id === id);
const withDoc = (type, patch) => INITIAL_VAULT_DOCS.map((d) => (d.doc_type === type ? { ...d, ...patch } : d));

test("every check that is not passed gets a what-to-do line; passed ones say there is nothing to fix", () => {
  const r = audit();
  for (const c of r.checks) {
    const line = nextStep(c);
    assert.ok(line.length > 10 && line.length < 140, `${c.rule_id}: ${line}`);
    if (c.status === "PASS") assert.match(line, /^Nothing to fix/);
    else assert.doesNotMatch(line, /^Nothing to fix/, c.rule_id);
  }
});

test("the demo ISO blocker says to upload a renewed certificate; the unconfirmed order says to confirm CRAC", () => {
  const r = audit();
  assert.equal(check(r, "RULE_ISO_EXPIRY_WINDOW").status, "FAIL_FATAL");
  assert.match(nextStep(check(r, "RULE_ISO_EXPIRY_WINDOW")), /renewed ISO 9001/);
  assert.equal(check(r, "RULE_PAST_WORK_ORDER").status, "VERIFY");
  assert.match(nextStep(check(r, "RULE_PAST_WORK_ORDER")), /CRAC/);
});

test("a value the PDF did not show sends the seller to its page instead of guessing", () => {
  const r = audit(INITIAL_VAULT_DOCS, false, { ...bid, unknown_fields: ["emd_amount_inr"] });
  const c = check(r, "RULE_ATC_OEM_EMD");
  assert.equal(c.status, "VERIFY");
  assert.equal(nextStep(c), `Open the bid at page ${c.source_page} and check this value yourself before you bid.`);
});

test("re-check: fixing the ISO and confirming the order shows what changed, round over round", () => {
  const r1 = audit();
  const round1 = snapshot(r1, 1, "2026-12-09T10:00:00Z");
  assert.equal(round1.fail, r1.fail_count);
  assert.deepEqual(changesSince(round1, r1), []);

  const fixed = withDoc("iso", { expiry_date: "2028-03-20" }).map((d) =>
    d.doc_type === "work_order" ? { ...d, verified_by_user: true } : d
  );
  const r2 = audit(fixed);
  const changes = changesSince(round1, r2);
  assert.deepEqual(
    changes.map((c) => [c.rule_id, c.from, c.to]),
    [
      ["RULE_PAST_WORK_ORDER", "VERIFY", "PASS"],
      ["RULE_ISO_EXPIRY_WINDOW", "FAIL_FATAL", "PASS"],
    ]
  );
  assert.equal(r2.fail_count, 0);
});

test("loop stages: blockers first, then pending, then ready once the packet is built", () => {
  assert.equal(loopState(audit()).stage, "fix_blockers");
  const fixed = withDoc("iso", { expiry_date: "2028-03-20" }).map((d) =>
    d.doc_type === "work_order" ? { ...d, verified_by_user: true } : d
  );
  const pendingOnly = audit(fixed);
  assert.equal(loopState(pendingOnly).stage, pendingOnly.verify_count ? "settle_pending" : "ready");
  const built = audit(fixed, true);
  assert.equal(built.fail_count, 0);
  assert.equal(built.verify_count, 0);
  assert.equal(loopState(built).stage, "ready");
});

test("a pending item the seller marks as checked needs a note, and never counts as passed", () => {
  const r = audit(withDoc("iso", { expiry_date: "2028-03-20" }));
  assert.equal(r.fail_count, 0);
  const pendingIds = r.checks.filter((c) => c.status === "VERIFY").map((c) => c.rule_id);
  assert.ok(pendingIds.length > 0);
  const blank = Object.fromEntries(pendingIds.map((id) => [id, { note: "  ", at: "x" }]));
  assert.equal(loopState(r, blank).stage, "settle_pending");
  const noted = Object.fromEntries(pendingIds.map((id) => [id, { note: "Buyer replied on GeM", at: "x" }]));
  const s = loopState(r, noted);
  assert.equal(s.stage, "ready");
  assert.equal(s.sellerChecked, pendingIds.length);
  assert.equal(r.pass_count + r.verify_count, r.checks.length);
});

test("a blocker cannot be marked away: the loop stays on fixing blockers", () => {
  const r = audit();
  const all = Object.fromEntries(r.checks.map((c) => [c.rule_id, { note: "done", at: "x" }]));
  assert.equal(loopState(r, all).stage, "fix_blockers");
});
