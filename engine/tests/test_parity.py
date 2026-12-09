"""Both engines, same answer: runs the TypeScript engine through Node on the sample bids and edge
cases (engine/tools/ts_audit.mjs), feeds the same inputs to the Python port, and compares every
field of every check (English text included). Skipped when Node is not installed."""
from __future__ import annotations

import json
import shutil
import subprocess
import unittest
from pathlib import Path

from gem_ready_engine import run_audit

REPO = Path(__file__).resolve().parents[2]
COMPARED = [
    "rule_id", "category", "title", "status", "source_page", "clause_ref", "is_atc_override", "quote",
    "deterministic_formula", "evaluated_values", "explanation_en", "fix_action",
]


def ts_cases() -> list[dict]:
    out = subprocess.run(
        ["node", "--no-warnings", "engine/tools/ts_audit.mjs"],
        cwd=REPO, capture_output=True, text=True, encoding="utf-8", check=True, timeout=120,
    )
    return json.loads(out.stdout)


@unittest.skipUnless(shutil.which("node"), "Node is needed to run the TypeScript engine")
class ParityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = ts_cases()

    def test_has_cases(self):
        self.assertGreaterEqual(len(self.cases), 30)

    def test_every_check_matches(self):
        for case in self.cases:
            ts = case["report"]
            py = run_audit(case["company"], case["vault"], case["tender"], case["declarationsGenerated"], mode="parity")
            with self.subTest(case=case["name"]):
                self.assertEqual([c["rule_id"] for c in py["checks"]], [c["rule_id"] for c in ts["checks"]])
                for a, b in zip(py["checks"], ts["checks"]):
                    for key in COMPARED:
                        self.assertEqual(a.get(key), b.get(key), f"{case['name']} / {b['rule_id']} / {key}")
                for key in ["overall_verdict", "pass_count", "fail_count", "verify_count", "required_cert_valid_until"]:
                    self.assertEqual(py[key], ts[key], f"{case['name']} / {key}")


if __name__ == "__main__":
    unittest.main()
