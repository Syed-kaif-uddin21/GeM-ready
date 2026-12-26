"""Where a bid's values come from.

The engine never reads a PDF itself. An Extractor turns a bid into the tender dict that run_audit
expects. JsonExtractor reads a tender saved as JSON, for example one the app's own regex extractor
(src/lib/tenderExtractor.ts) produced.

An AI extractor (Gemini, say) could implement the same Protocol later. It is not built. If one is
added, it may only fill fields, never decide a check, and every value must carry the page and the
exact quote it came from. Run verify_provenance on its output: a quote that is not on its page in
the PDF text turns the fields it supports into unknown fields, so their checks show VERIFY.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Protocol

REQUIRED_FIELDS = [
    "id", "gem_bid_number", "emd_amount_inr", "bid_end_date", "bid_validity_days", "min_turnover_lakhs",
    "mse_turnover_relaxation_pct", "required_nic_codes", "oem_only_mse_emd", "min_experience_years",
    "min_single_work_order_lakhs", "requires_iso_9001", "requires_udin", "mandatory_declarations",
    "packet_sequence", "clauses",
]
CLAUSE_KEYS = [
    "identity_pan_gst", "udyam_nic", "mse_emd_atc", "turnover", "udin", "past_experience",
    "iso_validity", "declarations", "packet_order",
]
# Which bid fields each clause's quote supports.
CLAUSE_FIELDS = {
    "mse_emd_atc": ["emd_amount_inr"],
    "turnover": ["min_turnover_lakhs"],
    "past_experience": ["min_experience_years", "min_single_work_order_lakhs"],
    "declarations": ["mandatory_declarations"],
    "packet_order": ["packet_sequence"],
}


class Extractor(Protocol):
    def extract(self, source: Any) -> dict:
        """Return a tender dict with every REQUIRED_FIELDS key; list what it could not find in unknown_fields."""
        ...


def validate_tender(tender: dict) -> list[str]:
    """Problems that would stop the engine, as plain sentences (empty when the tender is usable)."""
    problems = [f"missing field: {k}" for k in REQUIRED_FIELDS if k not in tender]
    clauses = tender.get("clauses") or {}
    for k in CLAUSE_KEYS:
        c = clauses.get(k)
        if not isinstance(c, dict) or not {"source_page", "clause_ref", "quote"} <= set(c):
            problems.append(f"clause {k} needs source_page, clause_ref and quote")
    return problems


class JsonExtractor:
    """A tender saved as JSON: a path, a JSON string, or an already-parsed dict."""

    def extract(self, source: str | Path | dict) -> dict:
        if isinstance(source, dict):
            tender = dict(source)
        else:
            text = Path(source).read_text(encoding="utf-8") if Path(str(source)).suffix == ".json" else str(source)
            tender = json.loads(text)
        tender.setdefault("unknown_fields", [])
        problems = validate_tender(tender)
        if problems:
            raise ValueError("; ".join(problems))
        return tender


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").lower()).strip()


def verify_provenance(tender: dict, page_texts: list[str]) -> dict:
    """Check each clause quote is on its page; if not, mark the fields it supports unknown.

    page_texts[0] is page 1. Returns a new tender; extraction_notes says what was dropped.
    """
    t = json.loads(json.dumps(tender))
    unknown = set(t.get("unknown_fields") or [])
    notes = list(t.get("extraction_notes") or [])
    for key, c in (t.get("clauses") or {}).items():
        quote, page = _norm(c.get("quote", "")), c.get("source_page")
        if not quote:
            continue
        on_page = isinstance(page, int) and 1 <= page <= len(page_texts) and quote in _norm(page_texts[page - 1])
        if not on_page:
            fields = CLAUSE_FIELDS.get(key, [])
            unknown.update(fields)
            notes.append(f"Quote for {key} not found on page {page}; {', '.join(fields) or 'no field'} set to unknown.")
    t["unknown_fields"] = sorted(unknown)
    t["extraction_notes"] = notes
    return t
