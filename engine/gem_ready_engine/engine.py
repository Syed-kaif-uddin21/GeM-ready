"""run_audit: one call that runs the checks and returns a report.

mode="parity"    the app's 11 checks exactly as src/lib/rulesEngine.ts runs them (for regression tests).
mode="catalogue" (default) the same checks with the corrections from the sourced catalogue, plus every
                 catalogue check the inputs allow, each carrying its sources and evidence grade. Given the bid's
                 page texts, it also reads every buyer clause (requirements.py): clauses no fixed rule foresaw
                 are matched to generic requirement kinds, or listed for the seller to confirm.
"""
from __future__ import annotations

from datetime import date
from typing import Any

from .catalogue_checks import Ctx, apply_catalogue
from .core import run_core_checks
from .requirements import read_requirements
from .util import add_days_iso


def summarise(tender: dict, checks: list[dict], required_until: str) -> dict[str, Any]:
    pass_count = sum(c["status"] == "PASS" for c in checks)
    fail_count = sum(c["status"] == "FAIL_FATAL" for c in checks)
    verify_count = sum(c["status"] == "VERIFY" for c in checks)
    verdict = "NO_GO" if fail_count else "CONDITIONAL" if verify_count else "GO"
    return {
        "tender_id": tender["id"],
        "overall_verdict": verdict,
        "pass_count": pass_count,
        "fail_count": fail_count,
        "verify_count": verify_count,
        "required_cert_valid_until": required_until,
        "checks": checks,
    }


def _required_until(tender: dict) -> str:
    unknown = set(tender.get("unknown_fields") or [])
    if "bid_end_date" in unknown or "bid_validity_days" in unknown:
        return ""
    return add_days_iso(tender["bid_end_date"], tender["bid_validity_days"])


def run_audit(
    company: dict,
    vault_docs: list[dict],
    tender: dict,
    declarations_generated: bool,
    *,
    mode: str = "catalogue",
    today: str | None = None,
    confirmations: dict[str, str] | None = None,
    bid_pages: list[str] | None = None,
    custom_rules: list[dict] | None = None,
) -> dict[str, Any]:
    if mode not in ("parity", "catalogue"):
        raise ValueError(f"unknown mode {mode!r}")
    checks = run_core_checks(company, vault_docs, tender, declarations_generated)
    if mode == "parity":
        return summarise(tender, checks, _required_until(tender))

    today = today or date.today().isoformat()
    checks, checklist = apply_catalogue(checks, company, vault_docs, tender, declarations_generated, today, confirmations or {})
    x = Ctx(company, vault_docs, tender, declarations_generated, today)
    atc_checks, requirements, coverage = read_requirements(x, checks, bid_pages, custom_rules, confirmations)
    checks = checks + atc_checks
    report = summarise(tender, checks, _required_until(tender))
    report["mode"] = "catalogue"
    report["today"] = today
    report["checklist"] = checklist
    report["open_confirmations"] = sum(i["status"] == "OPEN" for i in checklist)
    report["atc_requirements"] = requirements
    report["atc_coverage"] = coverage
    return report
