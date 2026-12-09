"""Buyer clauses no fixed rule foresaw: reading the ATC, the pattern library (as data), the generic
evaluators, taught rules, confirmations and the coverage guarantee. Uses the made-up ATC in
engine/examples/sample_atc_pages.json."""
from __future__ import annotations

import copy
import json
import re
import unittest
from pathlib import Path

from gem_ready_engine import run_audit
from gem_ready_engine.requirements import KINDS, atc_clauses, compile_rules, load_library, make_rule, validate_rule

EX = Path(__file__).resolve().parents[1] / "examples"
CASE = json.loads((EX / "sample_case.json").read_text(encoding="utf-8"))
PAGES = json.loads((EX / "sample_atc_pages.json").read_text(encoding="utf-8"))["pages"]


def case():
    c = copy.deepcopy(CASE)
    return c["company"], c["vault"], c["tender"]


def audit(company=None, vault=None, tender=None, **kw):
    co, v, t = case()
    return run_audit(company or co, vault if vault is not None else v, tender or t, False, today="2026-12-09",
                     bid_pages=kw.pop("pages", PAGES), **kw)


def req(report, words):
    hits = [r for r in report["atc_requirements"] if words.lower() in r["quote"].lower()]
    if not hits:
        raise AssertionError(f"no requirement for {words!r}")
    return hits[0]


def check_for(report, r):
    return next((c for c in report["checks"] if c["rule_id"] == f"ATC_REQ_{r['id'].upper().replace('-', '_')}"), None)


def coverage_check(report):
    return next(c for c in report["checks"] if c["rule_id"] == "RULE_ATC_COVERAGE")


class LibraryTest(unittest.TestCase):
    def test_every_pattern_is_valid_and_matches_its_examples(self):
        lib = load_library()
        self.assertGreaterEqual(len(lib), 40)
        for p in lib:
            self.assertEqual(validate_rule(p), [], p["id"])
            self.assertTrue(p["examples"], f"{p['id']} has no example")
            for e in p["examples"]:
                self.assertTrue(re.search(p["regex"], e, re.I), f"{p['id']} misses its example: {e}")

    def test_ids_are_unique(self):
        ids = [p["id"] for p in load_library()]
        self.assertEqual(len(ids), len(set(ids)))

    def test_bad_taught_rules_are_refused(self):
        with self.assertRaises(ValueError):
            compile_rules([{"id": "x", "kind": "magic", "title": "X", "regex": "x"}])
        with self.assertRaises(ValueError):
            compile_rules([{"id": "x", "kind": "document", "title": "X", "regex": "(unclosed"}])
        with self.assertRaises(ValueError):
            make_rule("", "document", "Nothing")
        self.assertIn("seller_confirm", KINDS)


class ReadingTest(unittest.TestCase):
    def test_reads_only_the_buyers_clauses(self):
        quotes = " ".join(c["text"] for c in atc_clauses(PAGES))
        self.assertIn("ISO 14001", quotes)
        self.assertNotIn("45001", quotes)  # GeM's Disclaimer, after the ATC
        self.assertNotIn("27001", quotes)  # bid details, before the ATC

    def test_every_clause_is_accounted_for(self):
        cov = audit()["atc_coverage"]
        self.assertTrue(cov["atc_found"])
        self.assertTrue(cov["accounted"])
        self.assertEqual(cov["checked"] + cov["covered"] + cov["to_confirm"] + cov["confirmed"] + cov["info"], cov["clauses"])

    def test_ids_are_stable(self):
        a = [r["id"] for r in audit()["atc_requirements"]]
        b = [r["id"] for r in audit()["atc_requirements"]]
        self.assertEqual(a, b)

    def test_no_pages_no_coverage(self):
        co, v, t = case()
        self.assertIsNone(run_audit(co, v, t, False, today="2026-12-09")["atc_coverage"])

    def test_bid_without_atc_heading(self):
        r = audit(pages=["Bid Details only. Bid End Date 15-01-2027."])
        self.assertEqual(r["atc_coverage"], {"atc_found": False, "clauses": 0})

    def test_parity_mode_ignores_the_clauses(self):
        co, v, t = case()
        r = run_audit(co, v, t, False, mode="parity", bid_pages=PAGES)
        self.assertEqual(len(r["checks"]), 9)


class EvaluatorTest(unittest.TestCase):
    def test_missing_certificate_fails_and_becomes_a_check(self):
        r = audit()
        q = req(r, "ISO 14001")
        self.assertEqual((q["kind"], q["status"]), ("certificate", "FAIL_FATAL"))
        c = check_for(r, q)
        self.assertEqual(c["status"], "FAIL_FATAL")
        self.assertEqual((c["source_page"], c["clause_ref"]), (2, "Buyer ATC (p.2)"))
        self.assertIn("I6", c["catalogue_ids"])

    def test_clause_already_checked_elsewhere_is_covered(self):
        q = req(audit(), "ISO 9001")
        self.assertEqual((q["status"], q["covered_by"]), ("COVERED", "RULE_ISO_EXPIRY_WINDOW"))

    def test_location(self):
        self.assertEqual(req(audit(), "service centre")["status"], "PASS")
        co, v, t = case()
        co["registered_address"] = "Plot 4, MIDC, Pune, Maharashtra 411019"
        q = req(audit(company=co), "service centre")
        self.assertEqual((q["status"], q["fix"]), ("FAIL_FATAL", "add_branch_address"))
        co["branch_addresses"] = ["Peenya Industrial Area, Bengaluru, Karnataka"]
        self.assertEqual(req(audit(company=co), "service centre")["status"], "PASS")

    def test_atc_turnover_that_contradicts_the_bid_details(self):
        q = req(audit(), "1 Crore")
        self.assertEqual(q["title"], "Average turnover of ₹100.00 lakh")
        self.assertEqual(q["status"], "VERIFY")  # meets the bid's ₹24 lakh, not the ATC's ₹1 crore
        self.assertIn("Canwork", q["detail"])
        co, v, t = case()
        co["avg_turnover_lakhs"] = 10
        self.assertEqual(req(audit(company=co), "1 Crore")["status"], "FAIL_FATAL")
        co["avg_turnover_lakhs"] = 150
        self.assertEqual(req(audit(company=co), "1 Crore")["status"], "PASS")

    def test_optional_clause_never_fails(self):
        q = req(audit(), "NABL")
        self.assertTrue(q["optional"])
        self.assertEqual(q["status"], "VERIFY")
        self.assertEqual(req(audit(), "need not submit samples")["status"], "INFO")

    def test_declarations(self):
        r = audit()
        self.assertEqual(req(r, "not refurbished")["status"], "VERIFY")  # not in the bid's declaration list
        q = req(r, "not blacklisted")
        self.assertEqual((q["status"], q["covered_by"]), ("COVERED", "RULE_MANDATORY_DECLARATIONS"))

    def test_registration_document(self):
        self.assertEqual(req(audit(), "EPF and ESIC")["status"], "FAIL_FATAL")
        co, v, t = case()
        v.append({"doc_type": "registration", "title": "EPF and ESIC registration", "expiry_date": None})
        self.assertEqual(req(audit(vault=v), "EPF and ESIC")["status"], "PASS")

    def test_unrecognised_requirement_is_listed_not_dropped(self):
        r = audit()
        q = req(r, "critical spares")
        self.assertEqual((q["kind"], q["status"]), ("unrecognised", "CONFIRM"))
        self.assertTrue(q["title"].startswith('"The bidder must keep'))
        self.assertIn("critical spares", coverage_check(r)["explanation_en"] + " ".join(x["quote"] for x in r["atc_requirements"]))

    def test_plain_information_is_not_a_requirement(self):
        r = audit()
        self.assertFalse(any("Payment will be released" in x["quote"] for x in r["atc_requirements"]))

    def test_documents_required_list(self):
        co, v, t = case()
        t["docs_required"] = ["Experience Criteria", "Bidder Turnover", "Certificate (Requested in ATC)", "OEM Authorization Certificate"]
        r = audit(tender=t)
        self.assertEqual(req(r, "Experience Criteria")["covered_by"], "RULE_PAST_WORK_ORDER")
        self.assertEqual(req(r, "Bidder Turnover")["covered_by"], "RULE_TURNOVER_MATH")
        self.assertEqual(req(r, "OEM Authorization")["status"], "PASS")  # a manufacturer is the OEM
        co["seller_type"] = "reseller"
        self.assertEqual(req(audit(company=co, tender=t), "OEM Authorization")["covered_by"], "RULE_OEM_AUTHORISATION")


class ConfirmAndTeachTest(unittest.TestCase):
    def test_confirming_closes_open_clauses_but_never_a_failure(self):
        r = audit()
        self.assertEqual(coverage_check(r)["status"], "VERIFY")
        open_ids = [x["id"] for x in r["atc_requirements"] if x["status"] == "CONFIRM"]
        fail_id = req(r, "ISO 14001")["id"]
        r2 = audit(confirmations={**{i: "yes" for i in open_ids}, fail_id: "yes"})
        self.assertEqual(coverage_check(r2)["status"], "PASS")
        self.assertEqual(r2["atc_coverage"]["open"], 0)
        self.assertEqual(req(r2, "ISO 14001")["status"], "FAIL_FATAL")

    def test_teaching_a_rule_once_turns_a_clause_into_a_check(self):
        before = req(audit(), "Legal Metrology")
        self.assertEqual(before["status"], "CONFIRM")
        rule = make_rule("legal metrology", "document", "Legal Metrology licence", names=["legal metrology"])
        r = audit(custom_rules=[rule])
        q = req(r, "Legal Metrology")
        self.assertEqual((q["kind"], q["status"], q["taught"]), ("document", "FAIL_FATAL", True))
        self.assertIn("taught rule", check_for(r, q)["clause_ref"])
        co, v, t = case()
        v.append({"doc_type": "licence", "title": "Legal Metrology Licence", "expiry_date": "2028-01-01"})
        self.assertEqual(req(audit(vault=v, custom_rules=[rule]), "Legal Metrology")["status"], "PASS")


if __name__ == "__main__":
    unittest.main()
