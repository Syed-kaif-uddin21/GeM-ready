"""Command line.

  python -m gem_ready_engine audit CASE.json [--mode parity|catalogue] [--today YYYY-MM-DD]
  python -m gem_ready_engine catalogue

CASE.json holds {"company": {...}, "vault": [...], "tender": {...}, "declarations_generated": false,
"confirmations": {"H2": "yes"}}. The report is printed as JSON.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .catalogue import CATALOGUE, SOURCES
from .engine import run_audit
from .extractor import JsonExtractor


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(prog="gem_ready_engine", description="GeM-Ready's deterministic bid checks.")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("audit", help="check one bid against one seller's records")
    a.add_argument("case", type=Path)
    a.add_argument("--mode", choices=["catalogue", "parity"], default="catalogue")
    a.add_argument("--today", help="date to check expiry against (default: today)")
    sub.add_parser("catalogue", help="list every check with its kind, evidence grade and sources")
    args = p.parse_args(argv)

    if args.cmd == "catalogue":
        for c in CATALOGUE.values():
            srcs = ", ".join(c["sources"]) or "none found"
            print(f"{c['id']:3} {c['kind']:8} {c['evidence']}  {c['area']}: {c['title']}  [{srcs}]")
        print(f"\n{len(CATALOGUE)} checks, {len(SOURCES)} sources. V = primary source, R = reported, U = unverified.")
        return 0

    case = json.loads(args.case.read_text(encoding="utf-8"))
    tender = JsonExtractor().extract(case["tender"])
    report = run_audit(
        case["company"], case["vault"], tender, bool(case.get("declarations_generated")),
        mode=args.mode, today=args.today, confirmations=case.get("confirmations"),
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
