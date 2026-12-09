"""Catalogue mode: the sourced catalogue itself, the corrections to the app's checks, every new check,
and the checklist. Runs on the sample case in engine/examples (no Node needed)."""
from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

from gem_ready_engine import run_audit
from gem_ready_engine.catalogue import CATALOGUE, CORE_COVERAGE, SOURCES
from gem_ready_engine.catalogue_checks import add_working_days

CASE = json.loads((Path(__file__).resolve().parents[1] / "examples" / "sample_case.json").read_text(encoding="utf-8"))
TODAY = "2026-12-09"
STATUSES = {"PASS", "FAIL_FATAL", "VERIFY"}


def case():
    c = copy.deepcopy(CASE)
    return c["company"], c["vault"], c["tender"]


def audit(company, vault, tender, decl=False, **kw):
    return run_audit(company, vault, tender, decl, today=kw.pop("today", TODAY), **kw)


def find(report, rule_id):
    hits = [c for c in report["checks"] if c["rule_id"] == rule_id]
    return hits[0] if hits else None


def item(report, cid):
    hits = [i for i in report["checklist"] if i["id"] == cid]
    return hits[0] if hits else None


def doc(vault, doc_type):
    return next(d for d in vault if d["doc_type"] == doc_type)


class CatalogueTest(unittest.TestCase):
    def test_size_and_shape(self):
        self.assertEqual(len(CATALOGUE), 59)
        for cid, c in CATALOGUE.items():
            self.assertIn(c["kind"], {"auto", "confirm", "reminder", "info"}, cid)
            self.assertIn(c["evidence"], {"V", "R", "U"}, cid)
            for s in c["sources"]:
                self.assertIn(s, SOURCES, f"{cid} cites unknown source {s}")
            if c["evidence"] != "U":
                self.assertTrue(c["sources"], f"{cid} is graded {c['evidence']} but cites nothing")

    def test_sources_have_title_and_date_or_flag(self):
        for sid, s in SOURCES.items():
            self.assertTrue(s["title"], sid)
            self.assertIn("url", s, sid)
            if not s["url"]:
                self.assertIn("not re-checked", s["title"], f"{sid} has no URL and does not say so")

    def test_core_coverage_ids_exist(self):
        for rule, ids in CORE_COVERAGE.items():
            for cid in ids:
                self.assertIn(cid, CATALOGUE, rule)


class ReportShapeTest(unittest.TestCase):
    def test_every_check_carries_its_basis(self):
        r = audit(*case())
        self.assertEqual(r["mode"], "catalogue")
        for c in r["checks"]:
            self.assertIn(c["status"], STATUSES, c["rule_id"])
            self.assertTrue(c["clause_ref"], c["rule_id"])
            self.assertIsInstance(c["quote"], str)
            self.assertTrue(c["source_page"] is None or isinstance(c["source_page"], int), c["rule_id"])
            self.assertTrue(c["explanation_en"], c["rule_id"])
            self.assertTrue(set(c["catalogue_ids"]) <= set(CATALOGUE), c["rule_id"])
            self.assertIn(c["evidence"], {"V", "R", "U"})
            for s in c["sources"]:
                self.assertIn("url", s)

    def test_verdict_counts_add_up(self):
        r = audit(*case())
        self.assertEqual(r["pass_count"] + r["fail_count"] + r["verify_count"], len(r["checks"]))
        self.assertEqual(r["overall_verdict"], "NO_GO" if r["fail_count"] else "CONDITIONAL" if r["verify_count"] else "GO")

    def test_no_text_claims_filing_or_signing_for_the_seller(self):
        r = audit(*case())
        text = " ".join(c["explanation_en"] for c in r["checks"]) + " ".join(i["detail"] for i in r["checklist"])
        for banned in ("we will submit", "auto-bid", "we sign", "scrap", "30-35%", "30–35%"):
            self.assertNotIn(banned, text.lower())

    def test_parity_mode_has_no_catalogue_fields(self):
        r = audit(*case(), mode="parity")
        self.assertNotIn("checklist", r)
        self.assertEqual(len(r["checks"]), 9)


class UnknownGivesVerifyTest(unittest.TestCase):
    def test_unknown_fields_never_fail(self):
        co, v, t = case()
        t["unknown_fields"] = ["bid_end_date", "bid_validity_days", "min_turnover_lakhs", "emd_amount_inr",
                               "min_experience_years", "min_single_work_order_lakhs", "mandatory_declarations"]
        r = audit(co, v, t, True)
        for rid in ["RULE_TURNOVER_MATH", "RULE_ISO_EXPIRY_WINDOW", "RULE_ATC_OEM_EMD", "RULE_MANDATORY_DECLARATIONS"]:
            self.assertEqual(find(r, rid)["status"], "VERIFY", rid)
        self.assertIsNone(find(r, "RULE_EMD_AMOUNT"))


class IsoReworded(unittest.TestCase):
    def setUp(self):
        self.co, self.v, self.t = case()
        # ISO lapses after bid end (15 Jan 2027) but inside the 90-day offer validity.
        doc(self.v, "iso")["expiry_date"] = "2027-02-28"

    def test_plain_clause_needs_validity_on_opening_only(self):
        self.t["clauses"]["iso_validity"]["quote"] = "Bidder shall upload a valid ISO 9001:2015 certificate."
        cat = find(audit(self.co, self.v, self.t), "RULE_ISO_EXPIRY_WINDOW")
        par = find(audit(self.co, self.v, self.t, mode="parity"), "RULE_ISO_EXPIRY_WINDOW")
        self.assertEqual(cat["status"], "PASS")
        self.assertIn("lapses during the offer validity", cat["explanation_en"])
        self.assertEqual(par["status"], "FAIL_FATAL")

    def test_clause_asking_for_offer_validity_keeps_the_window(self):
        cat = find(audit(self.co, self.v, self.t), "RULE_ISO_EXPIRY_WINDOW")
        self.assertEqual(cat["status"], "FAIL_FATAL")

    def test_explicit_field_overrides_the_text(self):
        self.t["iso_valid_through"] = "bid_opening"
        self.assertEqual(find(audit(self.co, self.v, self.t), "RULE_ISO_EXPIRY_WINDOW")["status"], "PASS")

    def test_expired_before_opening_fails(self):
        self.t["iso_valid_through"] = "bid_opening"
        doc(self.v, "iso")["expiry_date"] = "2027-01-10"
        c = find(audit(self.co, self.v, self.t), "RULE_ISO_EXPIRY_WINDOW")
        self.assertEqual((c["status"], c["fix_action"]), ("FAIL_FATAL", "renew_iso"))


class PacketReworded(unittest.TestCase):
    def test_missing_listed_document_fails(self):
        co, v, t = case()
        v = [d for d in v if d["doc_type"] != "gst"]
        c = find(audit(co, v, t, True), "RULE_PACKET_SEQUENCE")
        self.assertEqual(c["status"], "FAIL_FATAL")
        self.assertIn("GST Registration Certificate", c["explanation_en"])
        self.assertNotIn("10 MB", c["title"])

    def test_standard_list_only_warns(self):
        co, v, t = case()
        t["packet_order_source"] = "standard"
        v = [d for d in v if d["doc_type"] != "gst"]
        self.assertEqual(find(audit(co, v, t, True), "RULE_PACKET_SEQUENCE")["status"], "VERIFY")

    def test_all_present_and_drafted_passes(self):
        self.assertEqual(find(audit(*case(), decl=True), "RULE_PACKET_SEQUENCE")["status"], "PASS")


class IdentityChecks(unittest.TestCase):
    def test_bad_pan_shape_is_verify(self):
        co, v, t = case()
        co["pan"] = "AABC4821K"
        self.assertEqual(find(audit(co, v, t), "RULE_PAN_FORMAT")["status"], "VERIFY")

    def test_llp_with_company_pan_is_verify(self):
        co, v, t = case()
        co["legal_name"] = "Sri Lakshmi Precision LLP"
        c = find(audit(co, v, t), "RULE_PAN_FORMAT")
        self.assertEqual(c["status"], "VERIFY")
        self.assertIn("firm or LLP", c["explanation_en"])

    def test_gstin_state_mismatch_is_verify(self):
        co, v, t = case()
        co["registered_address"] = "Plot 4, MIDC, Pune, Maharashtra 411019"
        self.assertEqual(find(audit(co, v, t), "RULE_GSTIN_STATE")["status"], "VERIFY")

    def test_gstin_state_alias(self):
        co, v, t = case()
        co["registered_address"] = "Peenya Industrial Area, Bangalore 560058"
        self.assertEqual(find(audit(co, v, t), "RULE_GSTIN_STATE")["status"], "PASS")


class UdyamChecks(unittest.TestCase):
    def test_medium_enterprise_cannot_lean_on_mse_benefits(self):
        co, v, t = case()
        doc(v, "udyam")["enterprise_type"] = "Medium"
        c = find(audit(co, v, t), "RULE_UDYAM_CATEGORY")
        self.assertEqual((c["status"], c["fix_action"]), ("FAIL_FATAL", "pay_emd"))

    def test_category_not_applicable_without_mse_benefit(self):
        co, v, t = case()
        t["emd_amount_inr"] = 0
        self.assertIsNone(find(audit(co, v, t), "RULE_UDYAM_CATEGORY"))

    def test_trading_udyam_fails(self):
        co, v, t = case()
        doc(v, "udyam")["major_activity"] = "Trading"
        self.assertEqual(find(audit(co, v, t), "RULE_UDYAM_TRADER")["status"], "FAIL_FATAL")

    def test_mixed_trading_nic_is_verify(self):
        co, v, t = case()
        doc(v, "udyam")["extracted_nic_codes"] = ["2812", "46593"]
        self.assertEqual(find(audit(co, v, t), "RULE_UDYAM_TRADER")["status"], "VERIFY")


class EmdChecks(unittest.TestCase):
    def test_emd_on_bid_under_5_lakh(self):
        co, v, t = case()
        t["estimated_value_lakhs"], t["emd_amount_inr"] = 4, 8000
        self.assertEqual(find(audit(co, v, t), "RULE_EMD_AMOUNT")["status"], "VERIFY")

    def test_emd_above_5_percent(self):
        co, v, t = case()
        t["emd_amount_inr"] = 300000  # 6.2% of Rs 48.5 lakh
        self.assertEqual(find(audit(co, v, t), "RULE_EMD_AMOUNT")["status"], "VERIFY")

    def test_emd_in_range(self):
        self.assertEqual(find(audit(*case()), "RULE_EMD_AMOUNT")["status"], "PASS")

    def test_expired_dpiit_fails(self):
        co, v, t = case()
        v.append({"doc_type": "dpiit", "title": "DPIIT recognition", "expiry_date": "2026-12-31", "issue_date": "2017-01-01"})
        self.assertEqual(find(audit(co, v, t), "RULE_STARTUP_EMD")["status"], "FAIL_FATAL")


class PastOrderShare(unittest.TestCase):
    def setUp(self):
        self.co, self.v, self.t = case()
        self.t["past_order_pct"] = {"single": 35, "two": 20, "three": 15, "page": 12}
        self.t["estimated_value_lakhs"] = 100.0
        self.v = [d for d in self.v if d["doc_type"] != "work_order"]

    def order(self, value):
        self.v.append({"doc_type": "work_order", "title": f"PO {value}L", "work_order_value_lakhs": value, "issue_date": "2025-06-01"})

    def test_two_orders_of_20_percent_pass(self):
        self.order(22.0)
        self.order(21.0)
        self.assertEqual(find(audit(self.co, self.v, self.t), "RULE_PAST_ORDER_SHARE")["status"], "PASS")

    def test_one_small_order_fails(self):
        self.order(30.0)
        self.assertEqual(find(audit(self.co, self.v, self.t), "RULE_PAST_ORDER_SHARE")["status"], "FAIL_FATAL")

    def test_mse_exemption_does_not_settle_past_performance(self):
        self.order(30.0)
        self.t["mse_exempt_turnover_experience"] = True
        c = find(audit(self.co, self.v, self.t), "RULE_PAST_ORDER_SHARE")
        self.assertEqual(c["status"], "VERIFY")
        self.assertIn("D5", c["catalogue_ids"])

    def test_window(self):
        self.order(40.0)
        self.t["past_order_window_years"] = 2  # bid ends 15 Jan 2027, so from 15 Jan 2025; the order is Jun 2025
        self.assertEqual(find(audit(self.co, self.v, self.t), "RULE_WORK_ORDER_WINDOW")["status"], "PASS")
        self.v[-1]["issue_date"] = "2023-01-01"
        self.assertEqual(find(audit(self.co, self.v, self.t), "RULE_WORK_ORDER_WINDOW")["status"], "FAIL_FATAL")


class CertificateChecks(unittest.TestCase):
    def test_expired_certificate_is_flagged(self):
        co, v, t = case()
        doc(v, "ca_turnover")["expiry_date"] = "2026-11-30"
        c = find(audit(co, v, t), "RULE_CERT_EXPIRY_RADAR")
        self.assertEqual(c["status"], "VERIFY")
        self.assertIn("Expired", c["explanation_en"])

    def test_bis_needed_and_missing(self):
        co, v, t = case()
        t["requires_bis"] = True
        self.assertEqual(find(audit(co, v, t), "RULE_BIS_LICENCE")["status"], "FAIL_FATAL")
        v.append({"doc_type": "bis", "title": "BIS licence", "expiry_date": "2027-06-30", "issue_date": "2025-07-01"})
        self.assertEqual(find(audit(co, v, t), "RULE_BIS_LICENCE")["status"], "PASS")


class OemAndMii(unittest.TestCase):
    def test_reseller_without_maf_when_bid_asks(self):
        co, v, t = case()
        co["seller_type"] = "reseller"
        t["docs_required"] = ["OEM Authorization Certificate", "Experience Criteria"]
        self.assertEqual(find(audit(co, v, t), "RULE_OEM_AUTHORISATION")["status"], "FAIL_FATAL")
        v.append({"doc_type": "maf", "title": f"MAF for {t['gem_bid_number']}", "file_name": "maf.pdf", "extracted_summary": ""})
        self.assertEqual(find(audit(co, v, t), "RULE_OEM_AUTHORISATION")["status"], "PASS")

    def test_oem_verified_catalogue_needs_no_maf(self):
        co, v, t = case()
        co["seller_type"] = "reseller"
        t["catalogue_oem_verified"] = True
        self.assertEqual(find(audit(co, v, t), "RULE_OEM_AUTHORISATION")["status"], "PASS")

    def test_manufacturer_skips_maf(self):
        self.assertIsNone(find(audit(*case()), "RULE_OEM_AUTHORISATION"))

    def test_class_ii_seller_must_not_sign_class_i(self):
        co, v, t = case()
        co["local_content_pct"] = 35
        c = find(audit(co, v, t), "RULE_MAKE_IN_INDIA")
        self.assertEqual(c["status"], "VERIFY")
        self.assertIn("Do not sign a Class-I declaration", c["explanation_en"])

    def test_above_10_crore_needs_accountant_certificate(self):
        co, v, t = case()
        t["estimated_value_lakhs"] = 1500
        c = find(audit(co, v, t), "RULE_MAKE_IN_INDIA")
        self.assertEqual(c["status"], "VERIFY")
        self.assertIn("G4", c["catalogue_ids"])


class ChecklistTest(unittest.TestCase):
    def test_confirmation_closes_an_item(self):
        r1 = audit(*case())
        r2 = audit(*case(), confirmations={"H2": "yes"})
        self.assertEqual(item(r1, "H2")["status"], "OPEN")
        self.assertEqual(item(r2, "H2")["status"], "CONFIRMED")
        self.assertEqual(r2["open_confirmations"], r1["open_confirmations"] - 1)
        self.assertEqual(r1["overall_verdict"], r2["overall_verdict"])

    def test_emd_reminders_for_a_reseller_who_must_pay(self):
        co, v, t = case()
        co["seller_type"] = "reseller"
        r = audit(co, v, t)
        self.assertEqual(item(r, "B7")["due"], "2027-01-22")  # bid ends Fri 15 Jan 2027; 5 working days on
        self.assertIn("30-May-2027", item(r, "B6")["detail"])  # offer validity to 15 Apr 2027, + 45 days

    def test_no_emd_reminders_for_an_exempt_manufacturer(self):
        r = audit(*case())
        self.assertIsNone(item(r, "B7"))
        self.assertIsNone(item(r, "B6"))

    def test_late_flag(self):
        r = audit(*case(), today="2027-01-14")
        self.assertTrue(item(r, "F5")["late"])

    def test_working_days_skip_weekends(self):
        self.assertEqual(add_working_days("2027-01-15", 1), "2027-01-18")


if __name__ == "__main__":
    unittest.main()
