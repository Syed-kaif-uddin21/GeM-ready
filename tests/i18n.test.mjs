// Internationalization unit tests (EN | ಕನ್ನಡ | हिंदी)
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TEXT,
  tr,
  translateAuditText,
  translateClosingLabel,
  translateExtractionLabel,
  translateFixLabel,
  translateRuleTitle,
  translateVaultDocTitle,
  translateVaultLabel,
} from "../src/lib/i18n.ts";
import { runDeterministicAudit } from "../src/lib/rulesEngine.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";

function placeholders(str) {
  return [...str.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();
}

test("all TEXT entries have non-empty en, kn, hi strings with matching placeholders", () => {
  const keys = Object.keys(TEXT);
  assert.ok(keys.length >= 60);
  for (const key of keys) {
    const entry = TEXT[key];
    for (const lang of ["en", "kn", "hi"]) {
      assert.equal(typeof entry[lang], "string", `${key}.${lang} must be string`);
      assert.ok(entry[lang].trim().length > 0, `${key}.${lang} must not be empty`);
    }
    const basePh = placeholders(entry.en);
    assert.deepEqual(
      placeholders(entry.kn),
      basePh,
      `${key}.kn placeholders must match ${key}.en`
    );
    assert.deepEqual(
      placeholders(entry.hi),
      basePh,
      `${key}.hi placeholders must match ${key}.en`
    );
  }
});

test("tr interpolates placeholders and leaves numbers intact", () => {
  assert.equal(tr("en", "source_pdf_btn", { n: 22 }), "Source PDF · 22 pp");
  assert.match(tr("kn", "source_pdf_btn", { n: 22 }), /22/);
  assert.match(tr("hi", "source_pdf_btn", { n: 22 }), /22/);
  assert.match(tr("kn", "unlock_pay_cta", { amt: "₹299" }), /₹299/);
  assert.match(tr("hi", "unlock_pay_cta", { amt: "₹1,999" }), /₹1,999/);
});

test("translateClosingLabel preserves exact day counts", () => {
  for (const lang of ["kn", "hi"]) {
    assert.match(translateClosingLabel(31, lang), /31/);
    assert.match(translateClosingLabel(-5, lang), /5/);
    assert.ok(translateClosingLabel(0, lang).length > 0);
  }
});

test("translateVaultLabel translates statuses while keeping day numbers intact", () => {
  for (const lang of ["kn", "hi"]) {
    assert.ok(translateVaultLabel("Valid past cutoff", lang) !== "Valid past cutoff");
    assert.ok(translateVaultLabel("Pending verification", lang) !== "Pending verification");
    const expired = translateVaultLabel("Expired (12d ago)", lang);
    assert.match(expired, /12/);
    const expiring = translateVaultLabel("Expiring in 24d", lang);
    assert.match(expiring, /24/);
  }
});

test("translateAuditText preserves currency, codes, dates, and PAN/GSTIN/UDIN values", () => {
  const cases = [
    ["₹4.00L below ₹20.00L threshold", ["4.00L", "20.00L"]],
    ["Avg turnover ₹14.50L vs bid min ₹20.00L", ["14.50L", "20.00L"]],
    ["CA Turnover Certificate carrying UDIN 260123456789012345", ["260123456789012345"]],
    ["NIC codes match: 29299 (31201)", ["29299", "31201"]],
    ["ISO expires 18 Aug 2026 (bid cutoff 12 Nov 2026)", ["18 Aug 2026", "12 Nov 2026"]],
    ["PAN AABCS4821K · GSTIN 29AABCS4821K1Z5", ["AABCS4821K", "29AABCS4821K1Z5"]],
    ["2 of 2 banned/conflict items flagged", ["2", "2"]],
    ["Clause 5.1 · ₹4.00L below threshold", ["5.1", "₹4.00L"]],
  ];

  for (const [input, mustKeep] of cases) {
    for (const lang of ["kn", "hi"]) {
      const out = translateAuditText(input, lang);
      assert.notEqual(out, input, `Expected translation for "${input}" in ${lang}`);
      for (const token of mustKeep) {
        assert.ok(out.includes(token), `Expected "${out}" (${lang}) to keep "${token}"`);
      }
    }
  }
});

test("audit rule titles, fix buttons, vault doc titles, and extraction labels translate cleanly", () => {
  const report = runDeterministicAudit(INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS[0], false);
  for (const check of report.checks) {
    for (const lang of ["kn", "hi"]) {
      const title = translateRuleTitle(check.title, lang);
      assert.ok(title.length > 0);
      if (check.fix_action) {
        const fix = translateFixLabel(check.fix_action, check.rule_id, lang);
        assert.ok(fix.length > 0 && fix !== check.fix_action);
      }
    }
  }
  for (const doc of INITIAL_VAULT_DOCS) {
    assert.notEqual(translateVaultDocTitle(doc.title, "kn"), doc.title);
    assert.notEqual(translateVaultDocTitle(doc.title, "hi"), doc.title);
  }
  assert.notEqual(translateExtractionLabel("Bid end date", "kn"), "Bid end date");
  assert.notEqual(translateExtractionLabel("EMD amount", "hi"), "EMD amount");
});
