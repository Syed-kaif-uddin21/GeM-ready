// Unit tests for ICP-aware GeM bidder notifications
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildComplianceNotifications } from "../src/lib/notifications.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, REFERENCE_TODAY, SAMPLE_TENDERS } from "../src/lib/mockData.ts";
import { addDaysISO, runDeterministicAudit } from "../src/lib/rulesEngine.ts";

test("empty workspace notifies seller to upload first bid and Vault certificates", () => {
  const list = buildComplianceNotifications({
    company: INITIAL_COMPANY,
    vaultDocs: [],
    activeTender: null,
    auditReport: null,
    lang: "en",
  });
  assert.ok(list.some((n) => n.id === "vault-empty" && n.action.type === "tab"));
  assert.ok(list.some((n) => n.id === "no-active-bid" && n.action.tab === "intake"));
});

test("flags urgent bid closing deadline, active blockers, and Vault cutoff risks", () => {
  const soonEnd = addDaysISO(REFERENCE_TODAY, 3);
  const tender = { ...SAMPLE_TENDERS[0], bid_end_date: soonEnd };
  const resellerCompany = { ...INITIAL_COMPANY, seller_type: "reseller" };
  const report = runDeterministicAudit(resellerCompany, INITIAL_VAULT_DOCS, tender, false);

  const list = buildComplianceNotifications({
    company: resellerCompany,
    vaultDocs: INITIAL_VAULT_DOCS,
    activeTender: tender,
    auditReport: report,
    lang: "en",
  });

  const deadlineNotif = list.find((n) => n.category === "deadline");
  assert.ok(deadlineNotif, "expected urgent bid closing notification");
  assert.equal(deadlineNotif.severity, "critical");

  const blockerNotif = list.find((n) => n.category === "blocker");
  assert.ok(blockerNotif, "expected bid blocker notification");
  assert.equal(blockerNotif.action.type, "audit_rule");
});

test("flags incomplete signatory / company profile and navigates to Settings", () => {
  const incompleteCompany = {
    ...INITIAL_COMPANY,
    signatory_name: "",
    registered_address: "",
  };
  const list = buildComplianceNotifications({
    company: incompleteCompany,
    vaultDocs: INITIAL_VAULT_DOCS,
    activeTender: null,
    auditReport: null,
    lang: "hi",
  });
  const profileNotif = list.find((n) => n.category === "profile");
  assert.ok(profileNotif, "expected incomplete signatory notification");
  assert.equal(profileNotif.action.type, "settings");
  assert.equal(profileNotif.action.section, "company");
});

test("flags upcoming ATC buyer representation window when ATC clauses are flagged", () => {
  const bidDate = addDaysISO(REFERENCE_TODAY, -2);
  const tenderWithAtc = {
    ...SAMPLE_TENDERS[0],
    bid_date: bidDate,
    atc_review: {
      disclaimerPage: 20,
      banned: [],
      flags: [
        {
          kind: "turnover",
          label: "Restrictive brand/turnover clause",
          page: 18,
          quote: "Sample quote",
          rule: { n: 4, page: 20, text: "Sample rule" },
        },
      ],
      representation: { days: 4, page: 20 },
    },
  };
  const report = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, tenderWithAtc, false);

  const list = buildComplianceNotifications({
    company: INITIAL_COMPANY,
    vaultDocs: INITIAL_VAULT_DOCS,
    activeTender: tenderWithAtc,
    auditReport: report,
    lang: "kn",
  });
  const repNotif = list.find((n) => n.category === "atc");
  assert.ok(repNotif, "expected urgent ATC representation notification");
  assert.equal(repNotif.severity, "critical");
  assert.equal(repNotif.action.type, "audit_rule");
});
