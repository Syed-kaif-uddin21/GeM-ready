"""Helpers (numbers, dates, GSTIN) and the extractor interface."""
from __future__ import annotations

import copy
import json
import math
import unittest
from pathlib import Path

from gem_ready_engine.extractor import JsonExtractor, validate_tender, verify_provenance
from gem_ready_engine.util import (
    add_days_iso, diff_days_iso, en_in, format_display_date, gst_state, gstin_check_digit_ok, mii_class, pan_holder_type,
)

TENDER = json.loads((Path(__file__).resolve().parents[1] / "examples" / "sample_case.json").read_text(encoding="utf-8"))["tender"]


class UtilTest(unittest.TestCase):
    def test_en_in_grouping(self):
        self.assertEqual(en_in(97000), "97,000")
        self.assertEqual(en_in(4850000), "48,50,000")
        self.assertEqual(en_in(123456789), "12,34,56,789")
        self.assertEqual(en_in(4850000.5), "48,50,000.5")
        self.assertEqual(en_in(999), "999")

    def test_dates(self):
        self.assertEqual(add_days_iso("2027-01-15", 90), "2027-04-15")
        self.assertEqual(add_days_iso("", 90), "")
        self.assertTrue(math.isnan(diff_days_iso("", "2027-01-01")))
        self.assertEqual(format_display_date("2027-04-15"), "15-Apr-2027")
        self.assertEqual(format_display_date(""), "date not found")

    def test_gstin(self):
        self.assertTrue(gstin_check_digit_ok("29AABCS4821K1Z5"))
        self.assertFalse(gstin_check_digit_ok("29AABCS4821K1Z6"))
        self.assertFalse(gstin_check_digit_ok("not a gstin"))
        self.assertEqual(gst_state("29AABCS4821K1Z5"), "Karnataka")

    def test_pan_and_mii(self):
        self.assertEqual(pan_holder_type("AABCS4821K"), "Company")
        self.assertEqual(pan_holder_type("ABCFD1234E"), "Firm / LLP")
        self.assertEqual((mii_class(50), mii_class(21), mii_class(20)), ("Class-I", "Class-II", "Non-local"))


class ExtractorTest(unittest.TestCase):
    def test_json_extractor_accepts_the_sample(self):
        t = JsonExtractor().extract(copy.deepcopy(TENDER))
        self.assertEqual(t["gem_bid_number"], "GEM/2026/B/5489210")
        self.assertEqual(validate_tender(t), [])

    def test_json_extractor_rejects_a_tender_without_clauses(self):
        bad = copy.deepcopy(TENDER)
        del bad["clauses"]["turnover"]
        with self.assertRaises(ValueError):
            JsonExtractor().extract(bad)

    def test_provenance_marks_unsupported_values_unknown(self):
        pages = [""] * 45
        q = TENDER["clauses"]["turnover"]["quote"]
        pages[6] = "Header text. " + q.upper() + " Footer."  # page 7, case and spacing differ
        t = verify_provenance(TENDER, pages)
        self.assertNotIn("min_turnover_lakhs", t["unknown_fields"])
        self.assertIn("emd_amount_inr", t["unknown_fields"])  # its quote is not on page 41 here
        self.assertTrue(any("mse_emd_atc" in n for n in t["extraction_notes"]))
        self.assertNotIn("emd_amount_inr", TENDER.get("unknown_fields") or [])  # input left unchanged


if __name__ == "__main__":
    unittest.main()
