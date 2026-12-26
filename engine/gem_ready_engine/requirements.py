"""Buyer clauses that no fixed rule can foresee.

Every GeM bid carries the buyer's own Additional Terms and Conditions (ATC): free text that differs
from bid to bid. A hand-written check per clause can never keep up, so this module does it in three
steps instead:

1. Read: split the ATC (from the "Buyer Added" heading to GeM's Disclaimer, as the app does) and
   GeM's "Document required from seller" list into clauses, each with its page.
2. Recognise: match each clause against a library of clause patterns kept as data
   (rules/atc_patterns.json), plus any rules the seller has taught (make_rule). A match turns the
   clause into a requirement of one of a few generic kinds: certificate, document, declaration,
   minimum turnover, years or net worth, office location, past government buyers, something only
   the seller can confirm, or a clause another check already covers.
3. Evaluate: one generic evaluator per kind checks the requirement against the seller's records.

Nothing is dropped silently. A clause that matches no pattern is listed for the seller to confirm,
with its page and quote, unless it matches the boilerplate list (rules/atc_boilerplate.json): headings,
table headers, the buyer's own rights and GeM's notes to buyers. A boilerplate entry never applies to a
clause that tells the seller to do something. A clause made optional ("preferably", "need not") and
with no "must" or "shall" never fails a bid. The coverage summary accounts for every clause: checked,
covered by another check, to confirm, confirmed, or information only.
"""
from __future__ import annotations

import hashlib
import json
import re
from functools import lru_cache
from pathlib import Path

from .catalogue import CATALOGUE
from .catalogue_checks import Ctx, _check, _drop_unset, _tag
from .util import GST_STATES, diff_days_iso, fixed2, format_display_date, js_num

LIBRARY_PATH = Path(__file__).with_name("rules") / "atc_patterns.json"
BOILERPLATE_PATH = Path(__file__).with_name("rules") / "atc_boilerplate.json"
KINDS = {"certificate", "document", "declaration", "min_turnover", "min_years", "net_worth", "location",
         "past_buyers", "seller_confirm", "covered"}
# A clause that puts a duty on the seller is never boilerplate, whatever else it says.
SELLER_DUTY_RE = re.compile(
    r"\b(?:bidders?|sellers?|suppliers?|contractors?|service\s+providers?|firms?|agency|agencies|OEMs?|vendors?|"
    r"tenderers?|manufacturers?|dealers?|distributors?|resellers?|L-?1)\b[^.;]{0,90}?"
    r"\b(?:must|shall|should|required|has\s+to|have\s+to|needs?\s+to|is\s+to|are\s+to|bound|liable|responsib\w+|"
    r"to\s+(?:submit|upload|provide|furnish|ensure|enclose|attach|deposit|pay|quote|comply))\b", re.I)
# Nor is a clause that names a consequence the seller bears.
CONSEQUENCE_RE = re.compile(
    r"\b(?:terminat\w*|forfeit\w*|penalt\w*|liquidated|recover\w*|deduct\w*|reject\w*|disqualif\w*|blacklist\w*|debar\w*|"
    r"suspen\w*|null\s+and\s+void|cancel\w*\s+the\s+(?:contract|order))\b", re.I)
# Some boilerplate (notes to buyers) applies only when no seller is named at all.
SELLER_NOUN_RE = re.compile(
    r"\b(?:bidders?|sellers?|suppliers?|contractors?|service\s+providers?|firms?|agency|agencies|OEMs?|vendors?|"
    r"tenderers?|manufacturers?|dealers?|distributors?|resellers?)\b", re.I)
EVALUATED = {"PASS", "FAIL_FATAL", "VERIFY"}
YES = {"yes", "true", "confirmed"}

MANDATORY_RE = re.compile(
    r"\b(?:must|shall|mandatory|compulsor\w*|required|should|necessary|essential|needs?\s+to|has\s+to|have\s+to|"
    r"(?:is|are)\s+to\s+be|to\s+be\s+(?:submitted|uploaded|furnished|provided|enclosed|attached)|"
    r"to\s+(?:submit|upload|furnish|provide|enclose|attach)|liable\s+(?:to|for)\s+(?:be\s+)?reject\w*|"
    r"(?:will|shall)\s+(?:be\s+)?(?:rejected|disqualified)|bound\s+to)\b", re.I)
# "if any" and "if applicable" qualify a part of a clause, not the clause itself, so they never make it optional.
OPTIONAL_RE = re.compile(
    r"\b(?:preferabl[ey]|preferred|desirable|optional|need\s+not|"
    r"not\s+(?:be\s+)?(?:mandatory|required|necessary|compulsory|needed))\b", re.I)
# A clause that only says something is NOT needed, with no "must" or "shall" anywhere, asks nothing of the seller.
NOT_NEEDED_RE = re.compile(r"\b(?:need\s+not|not\s+(?:be\s+)?(?:mandatory|required|necessary|compulsory|needed))\b", re.I)
LONG_VALIDITY_RE = re.compile(r"valid\w*[^.;]{0,60}?(?:offer|bid\s+validity|contract|warranty)", re.I)


# --- the pattern library and taught rules -----------------------------------------------------------

@lru_cache(maxsize=1)
def load_library() -> tuple:
    return tuple(json.loads(LIBRARY_PATH.read_text(encoding="utf-8"))["patterns"])


def validate_rule(rule: dict) -> list[str]:
    """Why a pattern cannot be used, as plain sentences (empty when it is fine)."""
    rid = rule.get("id", "?")
    problems = [f"{rid}: needs {k}" for k in ("id", "kind", "title", "regex") if not isinstance(rule.get(k), str) or not rule.get(k)]
    if rule.get("kind") not in KINDS:
        problems.append(f"{rid}: kind must be one of {', '.join(sorted(KINDS))}")
    if len(rule.get("regex") or "") > 400:
        problems.append(f"{rid}: regex longer than 400 characters")
    for key in ("regex", "unless", "require"):
        if rule.get(key):
            try:
                re.compile(rule[key], re.I)
            except re.error as e:
                problems.append(f"{rid}: {key} does not compile ({e})")
    if rule.get("kind") == "covered" and not (rule.get("params") or {}).get("rule"):
        problems.append(f"{rid}: a 'covered' rule must name the check that covers it")
    if rule.get("catalogue", "I6") not in CATALOGUE:
        problems.append(f"{rid}: unknown catalogue id {rule.get('catalogue')}")
    if rule.get("as") and rule["as"] not in KINDS - {"covered"}:
        problems.append(f"{rid}: 'as' must name a requirement kind")
    return problems


@lru_cache(maxsize=1)
def load_boilerplate() -> tuple:
    """Clauses that are information only, from rules/atc_boilerplate.json.

    A 'whole' entry must match the entire clause (headings, table headers, file links). Any other entry
    applies only when the clause names no consequence for the seller (CONSEQUENCE_RE) and, unless the entry
    says 'both_parties' (dispute machinery binds both sides alike), puts no duty on the seller
    (SELLER_DUTY_RE). An entry with 'no_must' also stands aside for any "must", "shall" or "to be", and one
    with 'no_seller' for any clause that names a seller, bidder, supplier or the like."""
    out = []
    for e in json.loads(BOILERPLATE_PATH.read_text(encoding="utf-8"))["entries"]:
        out.append({"id": e["id"], "rx": re.compile(e["regex"], re.I), "whole": bool(e.get("whole")),
                    "both": bool(e.get("both_parties")), "no_must": bool(e.get("no_must")),
                    "no_seller": bool(e.get("no_seller"))})
    return tuple(out)


def boilerplate_id(text: str) -> str | None:
    """The id of the boilerplate entry a clause matches, or None if it may be a requirement."""
    t = text.strip(" .;:-*&/'\"")
    duty, consequence, must = SELLER_DUTY_RE.search(t), CONSEQUENCE_RE.search(t), MANDATORY_RE.search(t)
    seller = SELLER_NOUN_RE.search(t)
    for e in load_boilerplate():
        if e["whole"]:
            if e["rx"].fullmatch(t):
                return e["id"]
        elif (not consequence and not (duty and not e["both"]) and not (must and e["no_must"])
              and not (seller and e["no_seller"]) and e["rx"].search(t)):
            return e["id"]
    return None


def make_rule(phrase: str, kind: str, title: str, catalogue: str = "I6", **params) -> dict:
    """Teach a rule once from a clause's key phrase; it then applies to every later bid that uses it.

    make_rule("labour licence", "document", "Labour licence", names=["labour licence"])
    """
    words = re.findall(r"\w+", phrase.lower())
    if not words:
        raise ValueError("phrase needs at least one word")
    rule = {"id": "taught-" + "-".join(words)[:40], "group": "taught-" + "-".join(words)[:40], "kind": kind,
            "title": title, "regex": r"\b" + r"\W+".join(map(re.escape, words)) + r"\b", "params": params,
            "catalogue": catalogue, "taught": True}
    problems = validate_rule(rule)
    if problems:
        raise ValueError("; ".join(problems))
    return rule


def compile_rules(custom_rules=None) -> list[dict]:
    """Taught rules first (they win within their group), then the library."""
    out = []
    for r in list(custom_rules or []) + list(load_library()):
        problems = validate_rule(r)
        if problems:
            raise ValueError("; ".join(problems))
        c = {"group": "rule:" + r["id"], "params": {}, "catalogue": "I6", **r}
        c["_rx"] = re.compile(r["regex"], re.I)
        c["_unless"] = re.compile(r["unless"], re.I) if r.get("unless") else None
        c["_require"] = re.compile(r["require"], re.I) if r.get("require") else None
        out.append(c)
    return out


# --- reading the clauses ------------------------------------------------------------------------

HEADINGS = [re.compile(r"buyer\s+added", re.I), re.compile(r"additional\s+terms\s+(?:and|&)\s+conditions", re.I)]
DISCLAIMER_RE = re.compile(r"\bdisclaimer\b", re.I)
SPLIT_RE = re.compile(
    r"(?<!\bno)(?<!\bnos)(?<!\brs)(?<!m/s)(?<!\bviz)(?<!\bsl)(?<!\bdt)(?<!\bdated)[.;](?=\s|$)"
    r"|\s(?=\(?\d{1,2}[.)]\s+[A-Za-z])|\s(?=\([a-z]\)\s)"
    # GeM's own section markers start a new clause: "Buyer Added ...", a "* " bullet, a "Generic" tag.
    r"|\s(?=Buyer\s+Added\b)|\s(?=\*\s*[A-Za-z])|\s(?=(?-i:Generic\s+[A-Z]))", re.I)


def _tidy(s: str) -> str:
    s = re.sub(r"[ऀ-ॿ‌‍]+", " ", s)
    s = re.sub(r"\s\d{1,3}\s*/\s*\d{1,3}(?=\s)", " ", s)
    return re.sub(r"\s+", " ", s).strip()


WORD_RE = re.compile(r"[A-Za-z]+")
BREAK_RE = re.compile(r"([A-Za-z]+)[ \t]*\n[ \t]*([a-z]+)")


def _vocabulary(pages: list[str]) -> set[str]:
    """Words seen whole in the document: those not at either end of a line."""
    words = set()
    for p in pages:
        for line in (p or "").split("\n"):
            words.update(w.lower() for w in WORD_RE.findall(line)[1:-1])
    return words


def _mend_breaks(text: str, words: set[str]) -> str:
    """GeM's PDFs wrap lines in the middle of words ("reimbursemen" / "t"). Join the two parts when the
    whole word appears elsewhere in the document and one part is not a word of its own."""
    def join(m):
        a, b = m.group(1), m.group(2)
        if (a + b).lower() in words and not (a.lower() in words and b.lower() in words):
            return a + b
        return m.group(0)
    return BREAK_RE.sub(join, text)


def atc_region(pages: list[str]) -> list[tuple[int, str]]:
    """(page number, text) of the buyer's own clauses: from the first heading to the Disclaimer."""
    words = _vocabulary(pages)
    flat = [_mend_breaks(re.sub(r"[\r\t\f\v]", " ", p or ""), words) for p in pages]
    start = None
    for rx in HEADINGS:
        start = next(((i, m.start()) for i, p in enumerate(flat) if (m := rx.search(p))), None)
        if start:
            break
    if not start:
        # No heading found: read the whole bid rather than nothing, so no buyer clause is lost.
        start = (0, 0)
    end = None
    for i in range(start[0], len(flat)):
        m = DISCLAIMER_RE.search(flat[i], start[1] if i == start[0] else 0)
        if m:
            end = (i, m.start())
            break
    end = end or (len(flat) - 1, len(flat[-1]))
    out = []
    for i in range(start[0], end[0] + 1):
        a = start[1] if i == start[0] else 0
        b = end[1] if i == end[0] else len(flat[i])
        if b > a:
            out.append((i + 1, flat[i][a:b]))
    return out


def atc_clauses(pages: list[str]) -> list[dict]:
    """The buyer's clauses, each with its page. Short pieces are kept too: a dropped piece could be a
    requirement. 'alt' joins every line break inside a word run, for matching only."""
    clauses = []
    for page, text in atc_region(pages):
        for piece in SPLIT_RE.split(text):
            piece = piece or ""
            t = re.sub(r"^\(?(?:\d{1,2}|[a-z])[.)]\s*", "", _tidy(piece))
            if not re.search(r"[A-Za-z]{2}", t):
                continue
            alt = _tidy(re.sub(r"(?<=[a-z])[ \t]*\n[ \t]*(?=[a-z])", "", piece))
            clauses.append({"page": page, "text": t, "alt": alt, "source": "atc"})
    return clauses


# --- evaluating requirements --------------------------------------------------------------------

def _fill(s: str, groups: dict) -> str:
    return re.sub(r"\s+", " ", re.sub(r"\{(\w+)\}", lambda m: str(groups.get(m.group(1)) or ""), s)).strip()


def _lakhs(amount: str | None, unit: str | None) -> float | None:
    if not amount:
        return None
    try:
        n = float(amount.replace(",", ""))
    except ValueError:
        return None
    u = (unit or "").lower()
    if u.startswith("cr"):
        return n * 100
    if u.startswith("la"):
        return n
    return n / 100000 if n >= 100000 else None  # bare rupees; a small bare number is ambiguous


WORD_NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}
CITIES = ["Bengaluru", "Bangalore", "Mysuru", "Mysore", "Hubballi", "Mangaluru", "Mumbai", "Pune", "Nagpur", "Chennai",
          "Coimbatore", "Hyderabad", "Kolkata", "Ahmedabad", "Surat", "Jaipur", "Lucknow", "Kanpur", "Bhopal", "Indore",
          "Patna", "Ranchi", "Raipur", "Bhubaneswar", "Guwahati", "Kochi", "Thiruvananthapuram", "Visakhapatnam",
          "Vijayawada", "Dehradun", "Shimla", "Srinagar", "Jammu", "Noida", "Gurugram", "Gurgaon", "Ghaziabad", "Faridabad"]
PLACES = [n for c, n in GST_STATES.items() if c not in ("97", "99")] + CITIES
GOVT_BUYER_RE = re.compile(
    r"\b(?:government|govt|ministry|department|dept|railways?|municipal|corporation|authority|board|institute|"
    r"university|council|directorate|commission|limited|ltd|psu|bhel|hal|bel|ntpc|ongc|iocl|gail|sail|drdo|isro|"
    r"army|navy|air\s+force|police|crpf|bsf|iit|nit|aiims)\b", re.I)
STOP = {"declaration", "undertaking", "certificate", "bidder", "bidders", "shall", "must", "submit", "submitted",
        "with", "from", "that", "this", "their", "annexure", "letterhead", "firm", "will", "should", "upload", "bid"}


def _norm_place(s: str) -> str:
    return re.sub(r"\s+", " ", s.lower().replace("&", "and"))


def _docs(x: Ctx, params: dict) -> list[dict]:
    names = [n.lower() for n in params.get("names", []) if n]
    types = set(params.get("doc_types", []))
    number = params.get("number")
    hits = []
    for d in x.vault:
        hay = " ".join(str(d.get(k) or "") for k in ("doc_type", "title", "extracted_summary", "file_name")).lower()
        if number:
            if re.search(rf"\b{re.escape(number)}\b", hay):
                hits.append(d)
        elif d["doc_type"] in types or any(re.search(rf"\b{re.escape(n)}", hay) for n in names):
            hits.append(d)
    return hits


def _missing(req: dict) -> str:
    return "FAIL_FATAL" if req["mandatory"] else "VERIFY"


def _evaluate(req: dict, x: Ctx, by_rule: dict, groups: dict) -> None:
    """Fill in status, detail, values, formula (and covered_by) for one requirement."""
    t, co, kind, p, quote = x.t, x.co, req["kind"], req["params"], req["quote"]
    where = f"The buyer's ATC (p.{req['page']})" if req["page"] else "GeM's list of documents required from the seller"

    def covered(rule_id, why=""):
        chk = by_rule.get(rule_id)
        if chk:
            req.update(status="COVERED", covered_by=rule_id, detail=f"Checked by '{chk['title']}' ({chk['status']}).{why}")
        else:
            req.update(status="CONFIRM", detail=f"{where} asks for this; GeM-Ready's check for it did not run on this bid. Read the clause and confirm.")

    if kind == "covered":
        if p.get("manufacturer_ok") and x.manufacturer:
            req.update(status="PASS", detail="You make the product yourself, so no OEM authorisation is needed.",
                       values="Seller type: manufacturer", formula="seller is the OEM")
        else:
            covered(p["rule"])
        return

    if kind == "certificate" and p.get("number") == "9001" and t["requires_iso_9001"]:
        return covered("RULE_ISO_EXPIRY_WINDOW")
    if kind == "certificate" and "bis" in p.get("doc_types", []) and t.get("requires_bis"):
        return covered("RULE_BIS_LICENCE")

    if kind in ("certificate", "document"):
        hits = _docs(x, p)
        req["formula"] = "a Vault document matches the name" + (" and is valid on the date the clause needs" if kind == "certificate" else "")
        if not hits:
            req.update(status=_missing(req), values="Vault: none found", fix="upload_document",
                       detail=f"{where} asks for {req['title']}. There is none in the Vault: upload it, or ask the buyer through a representation if it does not apply to you.")
            return
        names = ", ".join(d.get("title") or d["doc_type"] for d in hits)
        if kind == "document":
            lapsed = [d for d in hits if d.get("expiry_date") and d["expiry_date"] < x.today]
            req.update(status="VERIFY" if lapsed else "PASS", values=f"Vault: {names}",
                       detail=f"{req['title']}: {names} is in the Vault" + (", but it has expired. Renew it." if lapsed else "."))
            return
        until = x.offer_until if LONG_VALIDITY_RE.search(quote) and x.offer_until else x.bid_end
        label = "the offer validity" if until and until == x.offer_until and until != x.bid_end else "bid opening"
        dated = [d for d in hits if d.get("expiry_date")]
        best = max(dated, key=lambda d: d["expiry_date"]) if dated else None
        req["values"] = f"Vault: {names} | expires {format_display_date(best['expiry_date']) if best else 'not recorded'}"
        if not best:
            req.update(status="VERIFY", detail=f"{req['title']} is in the Vault with no expiry date recorded. Add it and check it covers {label}.")
        elif not until:
            req.update(status="VERIFY", detail=f"{req['title']} expires {format_display_date(best['expiry_date'])}; the bid end date could not be read to compare.")
        elif diff_days_iso(until, best["expiry_date"]) >= 0:
            req.update(status="PASS", detail=f"{req['title']} is valid to {format_display_date(best['expiry_date'])}, past {label} ({format_display_date(until)}).")
        else:
            req.update(status=_missing(req), fix="upload_document",
                       detail=f"{req['title']} expires {format_display_date(best['expiry_date'])}, before {label} ({format_display_date(until)}). Upload the renewed one.")
        return

    if kind == "declaration":
        decls = [d.lower() for d in t["mandatory_declarations"]]
        names = [n.lower() for n in p.get("names", []) if n]
        words = {w for w in re.findall(r"[a-z]{4,}", quote.lower())} - STOP
        hit = next((d for d in decls if (names and any(n in d for n in names))
                    or (not names and len(words & (set(re.findall(r"[a-z]{4,}", d)) - STOP)) >= 2)), None)
        if hit:
            return covered("RULE_MANDATORY_DECLARATIONS")
        req.update(status="VERIFY", values="Not in the bid's declaration list", formula="clause's declaration is drafted and signed",
                   detail=f"{where} asks for a declaration that is not in the bid's declaration list: \"{quote[:140]}\". Draft it on your letterhead and sign it.")
        return

    if kind == "min_turnover":
        need = _lakhs(groups.get("amount"), groups.get("unit"))
        oem = p.get("who") == "oem"
        req["title"] = f"{'OEM a' if oem else 'A'}verage turnover of ₹{fixed2(need)} lakh" if need else req["title"]
        avg = co["avg_turnover_lakhs"]
        req["formula"] = ("OEM " if oem else "") + "average turnover >= the figure in the clause"
        if need is None:
            req.update(status="VERIFY", values="Figure not read", detail=f"{where} sets a turnover figure GeM-Ready could not read. Check it.")
        elif not oem and "min_turnover_lakhs" not in x.unknown and abs(need - t["min_turnover_lakhs"]) < 0.01:
            covered("RULE_TURNOVER_MATH")
        elif oem and abs(need - (t.get("oem_min_turnover_lakhs") or 0)) < 0.01:
            covered("RULE_TURNOVER_MATH")
        elif oem and not x.manufacturer:
            req.update(status="VERIFY", values=f"Asked: ₹{fixed2(need)}L (OEM)",
                       detail=f"{where} asks the OEM for an average turnover of ₹{fixed2(need)} lakh. Get the maker's audited figure with the authorisation.")
        elif avg >= need:
            req.update(status="PASS", values=f"₹{fixed2(avg)}L >= ₹{fixed2(need)}L",
                       detail=f"Your average turnover (₹{fixed2(avg)} lakh) meets the ₹{fixed2(need)} lakh in the clause.")
        elif not oem and "min_turnover_lakhs" not in x.unknown and t["min_turnover_lakhs"] > 0 and avg >= t["min_turnover_lakhs"]:
            req.update(status="VERIFY", values=f"Bid details ₹{fixed2(t['min_turnover_lakhs'])}L vs ATC ₹{fixed2(need)}L; yours ₹{fixed2(avg)}L",
                       detail=f"The bid details ask for ₹{fixed2(t['min_turnover_lakhs'])} lakh, which your ₹{fixed2(avg)} lakh meets, but this ATC clause "
                              f"asks for ₹{fixed2(need)} lakh. GeM's Disclaimer bans ATC clauses that contradict the bid details, yet a court has "
                              "applied the tender's own clause (Canwork, 2026). Ask the buyer which applies through the Representation window, "
                              "and plan on the ATC figure until they answer.")
        elif x.mse_exempt or oem:
            req.update(status="VERIFY", values=f"₹{fixed2(avg)}L < ₹{fixed2(need)}L",
                       detail=f"Your average turnover (₹{fixed2(avg)} lakh) is below the ₹{fixed2(need)} lakh in the clause. "
                              "The bid's MSE exemption may not reach a figure the ATC sets itself (Canwork, 2026): ask the buyer.")
        else:
            req.update(status=_missing(req), values=f"₹{fixed2(avg)}L < ₹{fixed2(need)}L",
                       detail=f"Your average turnover (₹{fixed2(avg)} lakh) is below the ₹{fixed2(need)} lakh in the clause.")
        return

    if kind == "min_years":
        years = int(groups.get("years") or 0)
        have = co["years_in_operation"]
        req.update(title=f"{years} years of experience", formula="years_in_operation >= years in the clause",
                   values=f"{js_num(have)}y vs {years}y")
        if "min_experience_years" not in x.unknown and years == t["min_experience_years"]:
            covered("RULE_PAST_WORK_ORDER")
        elif have >= years:
            req.update(status="PASS", detail=f"Your {js_num(have)} years in operation meet the {years} the clause asks for.")
        elif x.mse_exempt:
            req.update(status="VERIFY", detail=f"The clause asks for {years} years; you have {js_num(have)}. The bid exempts MSEs from experience: ask the buyer whether that covers this clause.")
        else:
            req.update(status=_missing(req), detail=f"The clause asks for {years} years of experience; you have {js_num(have)}.")
        return

    if kind == "net_worth":
        need = _lakhs(groups.get("amount"), groups.get("unit"))
        positive = "positive" in quote.lower()
        nw = co.get("net_worth_lakhs")
        req.update(formula="net worth > 0 (or >= the figure in the clause)", values=f"Net worth: {fixed2(nw) + 'L' if nw is not None else 'not in profile'}")
        if re.search(r"\bOEM\b", quote) and not x.manufacturer:
            req.update(status="VERIFY", detail=f"{where} asks about the OEM's net worth. Get the maker's audited figure.")
        elif nw is None:
            req.update(status="VERIFY", detail=f"{where} asks for {'a positive net worth' if positive or not need else f'a net worth of ₹{fixed2(need)} lakh'}. Add your net worth to the profile.")
        elif (need is not None and nw >= need) or (need is None and nw > 0):
            req.update(status="PASS", detail=f"Your net worth (₹{fixed2(nw)} lakh) meets the clause.")
        else:
            req.update(status=_missing(req), detail=f"Your net worth (₹{fixed2(nw)} lakh) does not meet the clause.")
        return

    if kind == "location":
        found = [pl for pl in PLACES if re.search(rf"\b{re.escape(pl)}\b", quote, re.I)]
        if not found:
            req.update(status="CONFIRM", detail=f"{where} asks for an office or service centre: \"{quote[:140]}\". Confirm you have one where it asks.")
            return
        addresses = " | ".join([co.get("registered_address") or ""] + list(co.get("branch_addresses") or []))
        have = [pl for pl in found if _norm_place(pl) in _norm_place(addresses)]
        req.update(title=f"Office or service centre in {', '.join(found)}", formula="a profile address names the place in the clause",
                   values=f"Asked: {', '.join(found)} | Profile: {'match' if have else 'no match'}")
        if have:
            req.update(status="PASS", detail=f"Your profile has an address in {have[0]}.")
        else:
            req.update(status=_missing(req), fix="add_branch_address",
                       detail=f"{where} asks for an office or service centre in {', '.join(found)}, and no address in your profile is there. If you have one, add its address to your profile.")
        return

    if kind == "past_buyers":
        raw = (groups.get("count") or "").lower()
        n = WORD_NUM.get(raw) or (int(raw) if raw.isdigit() else 0)
        buyers = {(d.get("buyer_name") or "").strip() for d in x.docs_of("work_order") if d.get("buyer_name")}
        govt = sorted(b for b in buyers if GOVT_BUYER_RE.search(b))
        req.update(title=f"Supplies to {n} government buyers", formula="distinct government buyers on work orders >= count in the clause",
                   values=f"Government buyers on your work orders: {len(govt)}")
        if n and len(govt) >= n:
            req.update(status="PASS", detail=f"Your work orders show {len(govt)} government buyers ({', '.join(govt)}).")
        else:
            req.update(status="VERIFY", detail=f"{where} asks for supplies to {n or 'several'} government buyers; your work orders show {len(govt)}. Add the buyer's name to each work order in the Vault.")
        return

    # seller_confirm: something only the seller can judge (warranty, delivery, samples ...).
    if req["optional"]:
        req.update(status="INFO", detail=f"{where}: \"{quote[:160]}\". The clause makes this optional, so there is nothing to confirm.")
        return
    req.update(status="CONFIRM", detail=f"{where}: \"{quote[:160]}\". Only you can confirm this: tick it once you have checked you can meet it.")


def _short(text: str, n: int = 60) -> str:
    """A clause's opening words, as a title for one no rule recognises."""
    cut = text if len(text) <= n else text[:n].rsplit(" ", 1)[0] + "…"
    return f"\"{cut}\""


def _req_id(source: str, page, rule_id: str, text: str) -> str:
    norm = re.sub(r"\s+", " ", text.lower())
    h = hashlib.sha1(f"{rule_id}|{norm}".encode("utf-8")).hexdigest()[:6]
    return f"{source[:3]}-p{page or 0}-{h}"


def read_requirements(x: Ctx, checks: list[dict], bid_pages=None, custom_rules=None, confirmations=None, detail=False):
    """The buyer's clauses as requirements, the checks they add, and a coverage summary.

    Returns (checks to add, requirements, coverage), or ([], [], None) when there is no text to read.
    With detail=True the coverage also lists every clause with how it was handled (for measuring).
    """
    confirmations = {k: str(v).lower() for k, v in (confirmations or {}).items()}
    rules = compile_rules(custom_rules)
    by_rule = {c["rule_id"]: c for c in checks}
    clauses = atc_clauses(bid_pages) if bid_pages else []
    # atc_found says whether the buyer-ATC heading was seen. Without it the whole bid is read (whole_bid_read),
    # so no clause is lost, at the cost of a longer list to confirm.
    atc_found = bool(bid_pages) and any(rx.search(p or "") for p in bid_pages for rx in HEADINGS)
    page_list = x.clause("packet_order")[0] if x.t.get("packet_order_source") == "gem_list" else None
    for d in x.t.get("docs_required") or []:
        clauses.append({"page": page_list, "text": _tidy(d), "source": "docs_required"})
    if not clauses:
        return [], [], ({"atc_found": False, "clauses": 0} if bid_pages else None)

    reqs, seen, per_clause, details = [], {}, [], []

    def note(cl, cls, mine=(), boiler=None):
        per_clause.append(cls)
        if detail:
            details.append({"page": cl["page"], "source": cl["source"], "text": cl["text"], "class": cls, "boilerplate": boiler,
                            "kinds": [r.get("as") or r["kind"] for r in mine], "rules": [r["rule"] for r in mine],
                            "statuses": [r["status"] for r in mine]})

    for cl in clauses:
        text, alt, mine = cl["text"], cl.get("alt") or cl["text"], []
        if cl["source"] == "docs_required" and re.search(r"requested\s+in\s+atc", text, re.I):
            note(cl, "info", boiler="requested_in_atc")
            continue
        has_must = bool(MANDATORY_RE.search(text))
        optional = bool(OPTIONAL_RE.search(text)) and not has_must
        mandatory = (has_must or cl["source"] == "docs_required") and not optional
        if cl["source"] == "atc" and not has_must and NOT_NEEDED_RE.search(text):
            note(cl, "info", boiler="not_needed")
            continue
        used_groups = set()
        for r in rules:
            if r["group"] in used_groups:
                continue
            hay = text
            m = r["_rx"].search(text)
            if not m and alt != text:
                m, hay = r["_rx"].search(alt), alt
            if not m or (r["_unless"] and r["_unless"].search(hay)) or (r["_require"] and not r["_require"].search(hay)):
                continue
            used_groups.add(r["group"])
            groups = {k: v for k, v in m.groupdict().items() if v}
            params = {k: ([_fill(i, groups) for i in v] if isinstance(v, list) else _fill(v, groups) if isinstance(v, str) else v)
                      for k, v in r["params"].items()}
            key = (r["kind"], r["group"], json.dumps(params, sort_keys=True))
            if key in seen and r["kind"] not in ("seller_confirm", "declaration", "location"):
                seen[key]["also_on"].append(cl["page"])
                mine.append(seen[key])
                continue
            req = {"id": _req_id(cl["source"], cl["page"], r["id"], text), "page": cl["page"], "source": cl["source"],
                   "quote": text, "rule": r["id"], "taught": bool(r.get("taught")), "kind": r["kind"], "as": r.get("as"),
                   "title": _fill(r["title"], groups), "params": params, "mandatory": mandatory, "optional": optional,
                   "catalogue": r["catalogue"], "also_on": [], "formula": "", "values": ""}
            _evaluate(req, x, by_rule, groups)
            seen[key] = req
            reqs.append(req)
            mine.append(req)
        if not mine:
            boiler = boilerplate_id(text) if cl["source"] == "atc" else None
            if boiler or optional:
                note(cl, "info", boiler=boiler or "optional")
                continue
            why = "it reads as a requirement" if mandatory else "it is not on the boilerplate list, so it may bind you"
            req = {"id": _req_id(cl["source"], cl["page"], "", text), "page": cl["page"], "source": cl["source"],
                   "quote": text, "rule": None, "taught": False, "kind": "unrecognised", "as": None, "title": _short(text),
                   "params": {}, "mandatory": mandatory, "optional": False, "catalogue": "I6", "also_on": [], "formula": "", "values": "",
                   "status": "CONFIRM", "detail": f"No rule matches this clause, and {why}: \"{text[:160]}\". Read it and confirm you meet it, or teach GeM-Ready a rule for it."}
            reqs.append(req)
            mine.append(req)
        # The seller's confirmations close open items and lift VERIFY (never a FAIL_FATAL: that needs a document).
        for req in mine:
            if confirmations.get(req["id"]) in YES:
                if req["status"] == "CONFIRM":
                    req["status"] = "CONFIRMED"
                elif req["status"] == "VERIFY":
                    req["status"], req["detail"] = "PASS", req["detail"] + " You confirmed this."
        st = {r["status"] for r in mine}
        note(cl, "checked" if st & EVALUATED else "covered" if "COVERED" in st else "to_confirm" if "CONFIRM" in st
             else "confirmed" if "CONFIRMED" in st else "info", mine)

    added = []
    for req in reqs:
        if req["status"] not in EVALUATED:
            continue
        ids = list(dict.fromkeys([req["catalogue"], "I6"]))
        ref = f"Buyer ATC (p.{req['page']})" if req["source"] == "atc" else "Document required from seller"
        c = _check(f"ATC_REQ_{req['id'].upper().replace('-', '_')}", "Buyer ATC", req["title"], req["status"], req["page"],
                   ref + (" · taught rule" if req["taught"] else ""), req["quote"], req["formula"] or "see the clause",
                   req["values"] or "", req["detail"], ids, fix=req.get("fix"))
        added.append(_tag(_drop_unset(c), ids))

    counts = {k: per_clause.count(k) for k in ("checked", "covered", "to_confirm", "confirmed", "info")}
    open_items = [r for r in reqs if r["status"] == "CONFIRM"]
    first = open_items[0] if open_items else None
    listing = "; ".join(f"{r['title']} (p.{r['page']})" if r["page"] else r["title"] for r in open_items[:5])
    more = f" and {len(open_items) - 5} more" if len(open_items) > 5 else ""
    parts = [f"{counts['checked']} checked against your records", f"{counts['covered']} covered by the checks above",
             f"{counts['to_confirm']} for you to confirm", f"{counts['confirmed']} confirmed by you", f"{counts['info']} information only"]
    summary = f"GeM-Ready read {len(clauses)} buyer clauses: " + ", ".join(s for s in parts if not s.startswith("0 ")) + "."
    agg = _check("RULE_ATC_COVERAGE", "Buyer ATC", "Buyer Clauses Only You Can Confirm", "VERIFY" if open_items else "PASS",
                 first["page"] if first else clauses[0]["page"], "Buyer ATC", first["quote"] if first else "",
                 "every buyer clause is checked, covered by a check, confirmed by the seller, or information only",
                 f"{len(open_items)} open of {len(clauses)} clauses",
                 summary + (f" Still to confirm: {listing}{more}." if open_items else " Nothing is left open."), ["I6"])
    added.append(_tag(_drop_unset(agg), ["I6"]))
    coverage = {"atc_found": atc_found, "whole_bid_read": bool(bid_pages) and not atc_found, "clauses": len(clauses), **counts, "open": len(open_items),
                "accounted": sum(counts.values()) == len(clauses)}
    if detail:
        coverage["details"] = details
    return added, reqs, coverage
