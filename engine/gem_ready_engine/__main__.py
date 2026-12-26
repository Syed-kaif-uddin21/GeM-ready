"""Command line.

  python -m gem_ready_engine audit CASE.json [--mode parity|catalogue] [--today YYYY-MM-DD]
  python -m gem_ready_engine catalogue
  python -m gem_ready_engine teach "labour licence" --kind document --title "Labour licence" --names "labour licence"

CASE.json holds {"company": {...}, "vault": [...], "tender": {...}, "declarations_generated": false,
"confirmations": {"H2": "yes"}} and, optionally, "bid_pages" (the bid PDF's text, one string per page) and
"custom_rules" (rules taught with the teach command). The report is printed as JSON.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .catalogue import CATALOGUE, SOURCES
from .engine import run_audit
from .extractor import JsonExtractor
from .requirements import KINDS, make_rule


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
    t = sub.add_parser("teach", help="turn a clause's key phrase into a rule (printed as JSON) for custom_rules")
    t.add_argument("phrase")
    t.add_argument("--kind", required=True, choices=sorted(KINDS))
    t.add_argument("--title", required=True)
    t.add_argument("--names", nargs="*", default=[], help="words to look for in Vault document titles")
    t.add_argument("--rule", help="for --kind covered: the check that already covers it")
    args = p.parse_args(argv)

    if args.cmd == "catalogue":
        for c in CATALOGUE.values():
            srcs = ", ".join(c["sources"]) or "none found"
            print(f"{c['id']:3} {c['kind']:8} {c['evidence']}  {c['area']}: {c['title']}  [{srcs}]")
        print(f"\n{len(CATALOGUE)} checks, {len(SOURCES)} sources. V = primary source, R = reported, U = unverified.")
        return 0

    if args.cmd == "teach":
        params = {"names": args.names} if args.names else {}
        if args.rule:
            params["rule"] = args.rule
        print(json.dumps(make_rule(args.phrase, args.kind, args.title, **params), ensure_ascii=False, indent=2))
        return 0

    case = json.loads(args.case.read_text(encoding="utf-8"))
    tender = JsonExtractor().extract(case["tender"])
    report = run_audit(
        case["company"], case["vault"], tender, bool(case.get("declarations_generated")),
        mode=args.mode, today=args.today, confirmations=case.get("confirmations"),
        bid_pages=case.get("bid_pages"), custom_rules=case.get("custom_rules"),
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
