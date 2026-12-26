"""Measure how many buyer requirements the clause reader catches, on a labelled corpus of real bids.

The corpus lives outside this repository (real bid text is not committed here). Its layout:
  bids/*.json                 {"bid", "url", "split", "pages": [page text, ...]}  one file per bid PDF
  clauses_unlabelled.jsonl    ground-truth clause units: {"id", "bid", "split", "page", "clause"}
  labels_<split>.json         {unit id: kind}, kind one of the requirement kinds or "info"

The units come from the corpus's own splitter, not the engine's, so text the engine drops or never
reaches still counts against it. A unit is matched to the engine's clauses on the same or next page by
shared 8-character runs of its letters and digits.

  caught       a requirement unit whose text is mostly (>= half) in clauses the engine checked,
               covered with another check, or put on the seller's confirm list
  recognised   caught by a pattern (a named kind), not only by the "no rule matched" fallback
  kind right   recognised, and the label's kind is among the kinds the engine gave
  false alarm  an information-only unit that still landed on the confirm list or was checked

Run from engine/:  python tools/measure.py CORPUS_DIR --split heldout [--misses 20] [--json out.json]
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))

from gem_ready_engine.catalogue_checks import Ctx, apply_catalogue  # noqa: E402
from gem_ready_engine.core import run_core_checks  # noqa: E402
from gem_ready_engine.requirements import read_requirements  # noqa: E402

TODAY = "2026-12-09"
CAUGHT = {"checked", "covered", "to_confirm", "confirmed"}
DEV = re.compile(r"[ऀ-ॿ‌‍]+")


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", DEV.sub("", s.lower()))


def grams(s: str, n: int = 8) -> set[str]:
    if len(s) < n:
        return {s} if s else set()
    return {s[i:i + n] for i in range(len(s) - n + 1)}


def engine_clauses(case: dict, pages: list[str]) -> list[dict]:
    company, vault = case["company"], case["vault"]
    tender = dict(case["tender"], docs_required=[])
    checks = run_core_checks(company, vault, tender, case["declarations_generated"])
    checks, _ = apply_catalogue(checks, company, vault, tender, case["declarations_generated"], TODAY, {})
    x = Ctx(company, vault, tender, case["declarations_generated"], TODAY)
    _, reqs, coverage = read_requirements(x, checks, pages, None, None, detail=True)
    out = []
    for d in (coverage or {}).get("details", []):
        n = norm(d["text"])
        out.append({**d, "grams": grams(n)})
    return out, sum(r["status"] == "CONFIRM" for r in reqs)


def judge(unit: dict, clauses: list[dict]) -> dict:
    """How the engine handled one ground-truth unit."""
    g = grams(norm(unit["clause"]))
    if not g:
        return {"caught": False, "lost": True, "kinds": set(), "classes": set()}
    near = [c for c in clauses if c["page"] in (unit["page"], unit["page"] + 1, unit["page"] - 1)]
    hit_grams, covered_by_caught, kinds, classes = set(), set(), set(), set()
    for c in near:
        common = g & c["grams"]
        if not common:
            continue
        share_of_unit = len(common) / len(g)
        share_of_clause = len(common) / max(1, len(c["grams"]))
        if share_of_unit < 0.15 and share_of_clause < 0.5:
            continue
        hit_grams |= common
        classes.add(c["class"])
        if c["class"] in CAUGHT:
            covered_by_caught |= common
            kinds.update(k for k in c["kinds"] if k != "unrecognised")
            if "unrecognised" in c["kinds"]:
                kinds.add("unrecognised")
    caught = len(covered_by_caught) / len(g) >= 0.5
    return {"caught": caught, "lost": not hit_grams, "kinds": kinds, "classes": classes}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("corpus", type=Path)
    ap.add_argument("--split", default="heldout", choices=["train", "heldout", "all"])
    ap.add_argument("--case", type=Path, default=ENGINE / "examples" / "sample_case.json")
    ap.add_argument("--misses", type=int, default=0, help="print this many missed requirement units")
    ap.add_argument("--alarms", type=int, default=0, help="print this many false alarms")
    ap.add_argument("--json", type=Path, help="write the figures here")
    a = ap.parse_args(argv)

    case = json.loads(a.case.read_text(encoding="utf-8"))
    splits = ["train", "heldout"] if a.split == "all" else [a.split]
    labels = {}
    for s in splits:
        p = a.corpus / f"labels_{s}.json"
        if p.exists():
            labels.update(json.loads(p.read_text(encoding="utf-8")))
    units = [json.loads(l) for l in open(a.corpus / "clauses_unlabelled.jsonl", encoding="utf-8")]
    train_texts = {norm(u["clause"]) for u in units if u["split"] == "train"}
    units = [u for u in units if u["split"] in splits]
    by_bid = defaultdict(list)
    for u in units:
        by_bid[u["bid"]].append(u)

    rows, confirm_per_bid = [], {}
    for f in sorted((a.corpus / "bids").glob("*.json")):
        bid = json.loads(f.read_text(encoding="utf-8"))
        if bid["bid"] not in by_bid:
            continue
        clauses, open_items = engine_clauses(case, bid["pages"])
        confirm_per_bid[bid["bid"]] = open_items
        for u in by_bid[bid["bid"]]:
            rows.append({**u, "label": labels.get(u["id"]), **judge(u, clauses)})

    lab = [r for r in rows if r["label"]]
    req = [r for r in lab if r["label"] != "info"]
    info = [r for r in lab if r["label"] == "info"]
    caught = [r for r in req if r["caught"]]
    recog = [r for r in caught if r["kinds"] - {"unrecognised"}]
    right = [r for r in recog if r["label"] in r["kinds"]]
    novel = [r for r in req if norm(r["clause"]) not in train_texts]
    figures = {
        "split": a.split,
        "bids": len({r["bid"] for r in rows}),
        "bids_with_labels": len({r["bid"] for r in lab}),
        "units": len(rows), "labelled_units": len(lab),
        "requirement_units": len(req), "info_units": len(info),
        "caught": len(caught), "catch_rate": round(len(caught) / len(req), 5) if req else None,
        "missed": len(req) - len(caught),
        "recognised": len(recog), "auto_recognition_rate": round(len(recog) / len(req), 4) if req else None,
        "kind_accuracy": round(len(right) / len(recog), 4) if recog else None,
        "false_alarms": sum(r["caught"] for r in info),
        "false_alarm_rate": round(sum(r["caught"] for r in info) / len(info), 4) if info else None,
        "confirm_items_total": sum(confirm_per_bid.values()),
        "confirm_items_median_per_bid": statistics.median(confirm_per_bid.values()) if confirm_per_bid else None,
        "novel_requirement_units": len(novel),
        "novel_catch_rate": round(sum(r["caught"] for r in novel) / len(novel), 5) if novel else None,
        "requirement_kinds": dict(Counter(r["label"] for r in req)),
        "lost_units": sum(r["lost"] for r in req),
    }
    print(json.dumps(figures, indent=1))
    if a.misses:
        for r in [r for r in req if not r["caught"]][:a.misses]:
            print(f"MISS {r['bid']} p{r['page']} [{r['label']}] classes={sorted(r['classes'])} :: {r['clause'][:200]}")
    if a.alarms:
        for r in [r for r in info if r["caught"]][:a.alarms]:
            print(f"ALARM {r['bid']} p{r['page']} kinds={sorted(r['kinds'])} :: {r['clause'][:160]}")
    if a.json:
        a.json.write_text(json.dumps(figures, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
