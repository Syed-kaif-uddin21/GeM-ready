"""Catalogue mode: the app's 11 checks with the catalogue's corrections, plus the new checks.

Three kinds of output:
- checks: decided from the seller's records and the bid's values (PASS / FAIL_FATAL / VERIFY).
  A value the bid PDF did not give is VERIFY, never a guess. Each check names the catalogue
  entries it covers, their sources, and its evidence grade (the weakest of its entries).
- checklist: what only the seller can confirm (OPEN until confirmed), dated reminders for
  after bidding, and information. These do not change the verdict; the report counts the open ones.
Corrections to the app's checks, from the sourced catalogue:
- ISO 9001 must be valid on bid opening, unless the bid's own clause asks for longer.
- Packet: every listed document must have a file. No 10 MB rule unless the bid states a size.
"""
from __future__ import annotations

import re
from datetime import timedelta

from .catalogue import CATALOGUE, CORE_COVERAGE, SOURCES, evidence_for, sources_for
from .util import (
    PAN_RE,
    add_days_iso,
    diff_days_iso,
    en_in,
    fixed2,
    format_display_date,
    gst_state,
    js_num,
    mii_class,
    pan_holder_type,
    parse_iso,
)

Check = dict


class Ctx:
    """Everything the checks read, worked out once."""

    def __init__(self, company, vault, tender, declarations_generated, today):
        self.co, self.vault, self.t, self.today = company, vault, tender, today
        self.declarations_generated = declarations_generated
        self.unknown = set(tender.get("unknown_fields") or [])
        self.doc = {d["doc_type"]: d for d in vault}  # the last one of a type wins, as in the app
        self.manufacturer = company["seller_type"] == "manufacturer"
        self.udyam = self.doc.get("udyam")
        self.emd_unknown = "emd_amount_inr" in self.unknown
        self.emd = tender["emd_amount_inr"]
        self.bid_end = "" if "bid_end_date" in self.unknown else tender["bid_end_date"]
        window_unknown = "bid_end_date" in self.unknown or "bid_validity_days" in self.unknown
        self.offer_until = "" if window_unknown else add_days_iso(tender["bid_end_date"], tender["bid_validity_days"])
        self.mse_exempt = bool(tender.get("mse_exempt_turnover_experience")) and bool(self.udyam)
        # A manufacturer with Udyam leans on the MSE EMD exemption when the bid asks for EMD (or may);
        # any Udyam holder leans on the turnover and experience exemption when the bid grants it.
        self.relies_on_emd_exemption = bool(self.udyam) and self.manufacturer and (self.emd_unknown or self.emd > 0)
        self.relies_on_mse = self.relies_on_emd_exemption or self.mse_exempt
        u = self.udyam or {}
        trader = "trad" in (u.get("major_activity") or "").lower()
        medium = (u.get("enterprise_type") or "").strip().lower() == "medium"
        dpiit = self.doc.get("dpiit")
        startup_ok = bool(dpiit) and bool(dpiit.get("expiry_date")) and bool(self.bid_end) and dpiit["expiry_date"] >= self.bid_end
        exempt_likely = (self.relies_on_emd_exemption and not trader and not medium) or startup_ok
        self.paying_emd = not self.emd_unknown and self.emd > 0 and not exempt_likely

    def docs_of(self, *types):
        return [d for d in self.vault if d["doc_type"] in types]

    def clause(self, key):
        c = self.t["clauses"][key]
        return c["source_page"], c["clause_ref"], c["quote"]

    def nics(self):
        u = self.udyam
        if u and u.get("extracted_nic_codes") is not None:
            return u["extracted_nic_codes"]
        return self.co["nic_codes"]


def _check(rule_id, category, title, status, page, clause_ref, quote, formula, values, text, ids, fix=None):
    c = {
        "rule_id": rule_id,
        "category": category,
        "title": title,
        "status": status,
        "source_page": page,
        "clause_ref": clause_ref,
        "quote": quote,
        "deterministic_formula": formula,
        "evaluated_values": values,
        "explanation_en": text,
        "catalogue_ids": ids,
    }
    if fix:
        c["fix_action"] = fix
    return c


OPTIONAL_KEYS = ("fix_action", "is_atc_override")


def _drop_unset(c: Check) -> Check:
    """Leave out optional fields that are unset, as the app does. source_page stays, even when None
    (a check based on GeM's rules rather than a page of the bid)."""
    return {k: v for k, v in c.items() if v is not None or k not in OPTIONAL_KEYS}


def _tag(check: Check, ids: list[str]) -> Check:
    check["catalogue_ids"] = ids
    check["evidence"] = evidence_for(ids)
    check["sources"] = [{"id": s, **SOURCES[s]} for s in sources_for(ids)]
    return check


# --- corrections to the app's checks ---------------------------------------------------------------

ISO_LONGER_RE = re.compile(r"offer validity|bid validity|validity period|bid end date \+", re.I)


def iso_reworded(core: Check, x: Ctx) -> Check:
    """E1: valid on bid opening by default; bid end + offer validity only when the bid's clause says so."""
    t = x.t
    if not t["requires_iso_9001"]:
        return core
    page, ref, quote = x.clause("iso_validity")
    window = t.get("iso_valid_through") or ("offer_validity" if ISO_LONGER_RE.search(quote or "") else "bid_opening")
    if window == "offer_validity":
        core = dict(core)
        if x.offer_until:
            core["explanation_en"] += " This follows the bid's own clause, which asks for validity through the offer period."
        return core
    iso = x.doc.get("iso")
    expiry = (iso or {}).get("expiry_date")
    c = _check(
        "RULE_ISO_EXPIRY_WINDOW", "Quality & Validity", "ISO 9001 Valid on Bid Opening", "PASS", page, ref, quote,
        "iso.expiry_date >= bid_opening_date (bid end date); longer only if the bid's clause asks",
        f"ISO Expiry: {format_display_date(expiry) if expiry else 'None'} | Bid opening: {format_display_date(x.bid_end)}",
        "", ["E1"],
    )
    c["is_atc_override"] = t["clauses"]["iso_validity"].get("is_atc_override")
    if not x.bid_end:
        c["status"] = "VERIFY"
        c["explanation_en"] = (
            f"The bid end date could not be read from the bid PDF. Open the bid (p.{page}) and check your ISO certificate "
            "is valid on the bid-opening date."
        )
    elif not iso:
        c["status"], c["fix_action"] = "FAIL_FATAL", "renew_iso"
        c["explanation_en"] = "The bid asks for an ISO 9001 certificate and there is none in the Vault. Upload it."
    elif not expiry:
        c["status"] = "VERIFY"
        c["explanation_en"] = "The ISO certificate in the Vault has no expiry date recorded. Add it from the certificate."
    elif diff_days_iso(x.bid_end, expiry) >= 0:
        c["explanation_en"] = (
            f"ISO 9001 expires {format_display_date(expiry)}, after bid opening ({format_display_date(x.bid_end)}). "
            "GeM's terms ask for licences to be valid on the bid-opening date."
        )
        if x.offer_until and diff_days_iso(x.offer_until, expiry) < 0:
            c["explanation_en"] += (
                f" It lapses during the offer validity (to {format_display_date(x.offer_until)}): renew it in time, "
                "and read the ATC in case the buyer asks for longer."
            )
    else:
        c["status"], c["fix_action"] = "FAIL_FATAL", "renew_iso"
        c["explanation_en"] = (
            f"ISO 9001 expires {format_display_date(expiry)}, before bid opening ({format_display_date(x.bid_end)}). "
            "Upload the renewed certificate to the Vault."
        )
    return _drop_unset(c)


def packet_reworded(core: Check, x: Ctx) -> Check:
    """J1: every document in the bid's list has a file. Order is a convenience, not a rejection ground."""
    t = x.t
    page, ref, quote = x.clause("packet_order")
    items = t["packet_sequence"]
    from_bid = not ("packet_sequence" in x.unknown or t.get("packet_order_source") == "standard")
    missing = [i["label"] for i in items if i["source_type"] == "vault" and i.get("doc_type") not in x.doc]
    manual = [i["label"] for i in items if i["source_type"] == "manual"]
    drafts = [i["label"] for i in items if i["source_type"] == "generated"] if not x.declarations_generated else []
    max_mb = t.get("max_packet_mb")
    if missing:
        status = "FAIL_FATAL" if from_bid else "VERIFY"
    elif drafts or manual:
        status = "VERIFY"
    else:
        status = "PASS"
    parts = []
    if missing:
        parts.append(f"Not in the Vault: {', '.join(missing)}.")
    if drafts:
        parts.append(f"Still to draft in Packet Builder: {', '.join(drafts)}.")
    if manual:
        parts.append(f"Attach yourself: {', '.join(manual)}.")
    where = (
        f"the bid's list on page {page}" if from_bid
        else "GeM-Ready's standard list (this bid does not give one, so check the ATC for anything extra)"
    )
    head = f"All {len(items)} documents in {where} have a file." if status == "PASS" else f"{len(items)} documents in {where}."
    size = f" The bid sets a {js_num(max_mb)} MB limit: keep each upload under it." if max_mb and from_bid else ""
    text = " ".join([head, *parts]) + size + (
        " GeM's terms let a buyer reject a bid that misses a listed document." if missing and from_bid else ""
    )
    c = _check(
        "RULE_PACKET_SEQUENCE", "Submission Format", "Every Listed Document Has a File", status, page, ref, quote,
        "every item in the bid's document list has a Vault file, a drafted declaration or a manual upload",
        f"{len(items) - len(missing)}/{len(items)} have a file | drafts pending: {len(drafts)} | manual: {len(manual)}",
        text, ["J1"],
        fix="open_packet_builder" if drafts or missing else None,
    )
    return c


def turnover_note(core: Check, x: Ctx) -> Check:
    pct = x.t["mse_turnover_relaxation_pct"]
    if x.manufacturer and not x.mse_exempt and 0 < pct < 100 and x.t["min_turnover_lakhs"] > 0:
        core = dict(core)
        core["explanation_en"] += (
            f" Note: GeM's bid form gives MSEs a Yes/No exemption from turnover and experience, not a percentage. "
            f"This {js_num(pct)}% relaxation comes from the bid's own clause (p.{core['source_page']}): confirm it there."
        )
    return core


# --- new checks ---------------------------------------------------------------------------------

def pan_format(x: Ctx):
    """A1: PAN shape, and its 4th letter against the kind of entity the legal name says."""
    pan = (x.co["pan"] or "").strip().upper()
    name = (x.co.get("legal_name") or "").lower()
    holder = pan_holder_type(pan)
    if re.search(r"\bllp\b|limited liability partnership", name):
        expected = "F"
    elif re.search(r"\b(private limited|pvt\.? ?ltd|limited|ltd)\b", name):
        expected = "C"
    else:
        expected = None
    page, ref, quote = x.clause("identity_pan_gst")
    if not PAN_RE.match(pan):
        status, text = "VERIFY", f"The PAN {pan or '(blank)'} is not in the usual 5 letters, 4 digits, 1 letter form. Check it for a typo."
    elif expected and pan[3] != expected:
        status = "VERIFY"
        text = (
            f"The PAN's 4th letter ({pan[3]}: {holder or 'unknown'}) does not fit the legal name "
            f"({x.co.get('legal_name')}), which reads like a {'firm or LLP' if expected == 'F' else 'company'}. "
            "Check the PAN is the entity's own, not a director's or partner's."
        )
    else:
        status, text = "PASS", f"PAN {pan} is well formed; its 4th letter says {holder or 'an unknown holder type'}."
    return _check(
        "RULE_PAN_FORMAT", "Statutory Identity", "PAN Format & Holder Type", status, page, ref, quote,
        "pan matches [A-Z]{5}[0-9]{4}[A-Z] AND pan[3] fits the entity type in the legal name",
        f"PAN={pan} | Holder: {holder or 'unknown'} | Name suggests: {expected or 'not clear'}", text, ["A1"],
    )


STATE_ALIASES = {"Odisha": ["orissa"], "Puducherry": ["pondicherry"], "Uttarakhand": ["uttaranchal"],
                 "Delhi": ["new delhi"], "Telangana": ["hyderabad"], "Karnataka": ["bengaluru", "bangalore"]}


def gstin_state(x: Ctx):
    """A4: the GSTIN's state code against the registered address."""
    gstin = (x.co["gstin"] or "").strip().upper()
    state = gst_state(gstin)
    addr = (x.co.get("registered_address") or "").lower().replace("&", "and")
    page, ref, quote = x.clause("identity_pan_gst")
    names = [state.lower().replace("&", "and")] + STATE_ALIASES.get(state, []) if state else []
    if not state:
        status, text = "VERIFY", f"The GSTIN's first two digits ({gstin[:2]}) are not a known GST state code. Check it for a typo."
    elif not addr:
        status, text = "VERIFY", f"The GSTIN is registered in {state}. Add your registered address to the profile to cross-check it."
    elif any(n in addr for n in names):
        status, text = "PASS", f"The GSTIN's state ({state}) matches the registered address."
    else:
        status = "VERIFY"
        text = (
            f"The GSTIN is registered in {state}, but the registered address does not mention it. That is fine if you bid "
            "with a branch GSTIN; otherwise check you are using the right registration."
        )
    return _check(
        "RULE_GSTIN_STATE", "Statutory Identity", "GSTIN State vs Registered Address", status, page, ref, quote,
        "GST_STATES[gstin[0:2]] appears in company.registered_address",
        f"GSTIN state: {state or 'unknown'} ({gstin[:2]})", text, ["A4"],
    )


def _mse_clause(x: Ctx):
    return x.clause("mse_emd_atc") if x.relies_on_emd_exemption else x.clause("turnover")


def udyam_category(x: Ctx):
    """A6: MSE benefits are for micro and small enterprises; a medium one gets none of them."""
    if not x.udyam or not x.relies_on_mse:
        return None
    cat = (x.udyam.get("enterprise_type") or "").strip()
    page, ref, quote = _mse_clause(x)
    if cat.lower() == "medium":
        status = "FAIL_FATAL"
        text = (
            "Your Udyam says Medium. GeM's MSE benefits (EMD exemption, turnover and experience exemption, purchase "
            "preference) are for micro and small enterprises only. Plan to pay the EMD and meet the criteria in full."
        )
    elif cat.lower() in ("micro", "small"):
        status, text = "PASS", f"Your Udyam says {cat}, so the MSE benefits can apply."
    else:
        status, text = "VERIFY", "The enterprise category was not read from your Udyam. Check it says Micro or Small: Medium gets no MSE benefit."
    return _check(
        "RULE_UDYAM_CATEGORY", "MSE / Udyam", "Udyam Category: Micro or Small", status, page, ref, quote,
        "udyam.enterprise_type in ('Micro', 'Small') when the bid relies on an MSE benefit",
        f"Udyam category: {cat or 'not read'}", text, ["A6"], fix="pay_emd" if status == "FAIL_FATAL" else None,
    )


TRADER_NIC = ("45", "46", "47")


def udyam_trader(x: Ctx):
    """A7: a trading Udyam gets no procurement benefit (MoMSME OM, 2 Jul 2021)."""
    if not x.udyam or not x.relies_on_mse:
        return None
    activity = (x.udyam.get("major_activity") or "").strip()
    nics = x.nics()
    trading = [n for n in nics if str(n)[:2] in TRADER_NIC]
    is_trader = "trad" in activity.lower() or (nics and len(trading) == len(nics))
    page, ref, quote = _mse_clause(x)
    if is_trader:
        status = "FAIL_FATAL"
        text = (
            "Your Udyam is a trading registration. The Ministry of MSME limits traders' Udyam benefits to priority sector "
            "lending (OM of 2 Jul 2021), and GeM gives the MSE exemption only to the manufacturer or service provider. "
            "Plan to pay the EMD and meet turnover and experience in full."
        )
    elif trading:
        status = "VERIFY"
        text = (
            f"Your Udyam lists trading NIC codes ({', '.join(trading)}) as well as others. The MSE exemption covers only "
            "items you make or services you provide: check the offered item is one of them."
        )
    elif activity:
        status, text = "PASS", f"Your Udyam's activity is {activity}, not trading."
    else:
        status, text = "VERIFY", "The major activity was not read from your Udyam. Check it says Manufacturing or Services."
    return _check(
        "RULE_UDYAM_TRADER", "MSE / Udyam", "Udyam Is Not a Trader Registration", status, page, ref, quote,
        "udyam.major_activity != 'Trading' AND not all NIC codes in divisions 45/46/47",
        f"Activity: {activity or 'not read'} | Trading NICs: {', '.join(trading) or 'none'}", text, ["A7"],
        fix="pay_emd" if status == "FAIL_FATAL" else None,
    )


def emd_amount(x: Ctx):
    """B1: GeM's terms: normally no EMD on a bid under Rs 5 lakh; otherwise within GeM's range."""
    est = x.t.get("estimated_value_lakhs") or 0
    if est <= 0 or x.emd_unknown:
        return None
    if x.emd == 0:
        return None
    page, ref, quote = x.clause("mse_emd_atc")
    pct = x.emd / (est * 100000) * 100
    if est < 5:
        status = "VERIFY"
        text = (
            f"This bid's estimated value is ₹{fixed2(est)} lakh, under ₹5 lakh, yet it asks for ₹{en_in(x.emd)} EMD. GeM's "
            "terms say EMD is not normally sought below ₹5 lakh. You can raise it with the buyer through the Representation window."
        )
    elif pct > 5:
        status = "VERIFY"
        text = (
            f"The EMD (₹{en_in(x.emd)}) is {pct:.1f}% of the estimated value, above GeM's 5% ceiling. You can raise it with "
            "the buyer through the Representation window."
        )
    else:
        status, text = "PASS", f"The EMD (₹{en_in(x.emd)}) is {pct:.1f}% of the estimated value, within GeM's range."
    return _check(
        "RULE_EMD_AMOUNT", "ATC Override", "EMD Amount vs GeM's Rules", status, page, ref, quote,
        "estimated_value >= 5 lakh AND emd <= 5% of estimated value",
        f"EMD ₹{en_in(x.emd)} | Estimated ₹{fixed2(est)}L | {pct:.1f}%", text, ["B1"],
    )


def startup_emd(x: Ctx):
    """B3: a DPIIT-recognised startup can claim the EMD exemption while its recognition is valid."""
    dpiit = x.doc.get("dpiit")
    if not dpiit or x.emd_unknown or x.emd == 0:
        return None
    page, ref, quote = x.clause("mse_emd_atc")
    expiry = dpiit.get("expiry_date")
    if not expiry:
        status, text = "VERIFY", "The DPIIT certificate has no expiry recorded. Recognition lasts a fixed term from incorporation: add the date."
    elif x.bid_end and diff_days_iso(x.bid_end, expiry) >= 0:
        status, text = "PASS", f"DPIIT recognition is valid to {format_display_date(expiry)}, past bid end. Upload it as proof of the startup EMD exemption."
    elif not x.bid_end:
        status, text = "VERIFY", f"DPIIT recognition is valid to {format_display_date(expiry)}; the bid end date could not be read to compare."
    else:
        status = "FAIL_FATAL"
        text = f"DPIIT recognition ends {format_display_date(expiry)}, before bid end. The startup EMD exemption will not apply: plan to pay the EMD."
    return _check(
        "RULE_STARTUP_EMD", "ATC Override", "Startup EMD Exemption (DPIIT)", status, page, ref, quote,
        "dpiit.expiry_date >= bid_end_date", f"DPIIT valid to: {format_display_date(expiry)}", text, ["B3"],
        fix="pay_emd" if status == "FAIL_FATAL" else None,
    )


def past_order_share(x: Ctx):
    """D2 (+D5): one, two or three past orders as a share of the estimated value, across all work orders."""
    po = x.t.get("past_order_pct")
    est = x.t.get("estimated_value_lakhs") or 0
    if not po or est <= 0:
        return None
    orders = sorted((d.get("work_order_value_lakhs") or 0 for d in x.docs_of("work_order")), reverse=True)
    need1 = est * po["single"] / 100
    need2 = est * po["two"] / 100 if po.get("two") else None
    need3 = est * po["three"] / 100 if po.get("three") else None
    ok = (
        (len(orders) >= 1 and orders[0] >= need1)
        or (need2 is not None and len(orders) >= 2 and orders[1] >= need2)
        or (need3 is not None and len(orders) >= 3 and orders[2] >= need3)
    )
    rule = f"one order ≥ ₹{fixed2(need1)}L"
    if need2 is not None:
        rule += f", or two ≥ ₹{fixed2(need2)}L each"
    if need3 is not None:
        rule += f", or three ≥ ₹{fixed2(need3)}L each"
    p_page, p_ref, p_quote = x.clause("past_experience")
    quote = p_quote if p_page == po["page"] else ""
    ids = ["D2"]
    if ok:
        status = "PASS"
        text = f"Your work orders meet the bid's past-order rule ({rule}, from an estimated value of ₹{fixed2(est)}L). Attach a completion or performance certificate for each."
    elif x.mse_exempt:
        status, ids = "VERIFY", ["D2", "D5"]
        text = (
            f"Your work orders do not meet the bid's past-order rule ({rule}). The bid exempts MSEs from experience, but a "
            "court has read an experience exemption as not covering a separate past-performance clause (Pardarshi, 2024, "
            "as reported). Ask the buyer through a GeM clarification whether the exemption covers it."
        )
    else:
        status = "FAIL_FATAL"
        text = f"Your work orders do not meet the bid's past-order rule ({rule}). Your largest is ₹{fixed2(orders[0]) if orders else '0.00'}L."
    return _check(
        "RULE_PAST_ORDER_SHARE", "Past Performance", "Past Orders as a Share of Estimated Value", status,
        po["page"], f"Past performance (p.{po['page']})", quote,
        "max order >= single% OR 2nd largest >= two% OR 3rd largest >= three% of estimated value",
        f"Orders: {', '.join('₹' + fixed2(o) + 'L' for o in orders) or 'none'} | Estimated ₹{fixed2(est)}L", text, ids,
        fix="verify_work_order" if status != "PASS" else None,
    )


def work_order_window(x: Ctx):
    """D7: work orders dated inside the window the bid asks for (only when the bid states one)."""
    years = x.t.get("past_order_window_years")
    if not years or not x.bid_end:
        return None
    start = add_days_iso(x.bid_end, -round(365.25 * years))
    orders = x.docs_of("work_order")
    inside = [d for d in orders if d.get("issue_date") and d["issue_date"] >= start]
    page, ref, quote = x.clause("past_experience")
    status = "PASS" if inside else "FAIL_FATAL" if orders else "VERIFY"
    text = (
        f"{len(inside)} of {len(orders)} work orders fall in the bid's last {js_num(years)} years (from {format_display_date(start)})."
        if orders else "No work orders in the Vault to date-check."
    )
    return _check(
        "RULE_WORK_ORDER_WINDOW", "Past Performance", "Work Orders Within the Bid's Window", status, page, ref, quote,
        "any work_order.issue_date >= bid_end_date - window_years", f"Window starts {format_display_date(start)}", text, ["D7"],
        fix="verify_work_order" if status != "PASS" else None,
    )


def bis_licence(x: Ctx):
    """E2: GeM's terms: a BIS licence valid and operative on the bid-opening date, naming the brand."""
    if not x.t.get("requires_bis"):
        return None
    bis = x.doc.get("bis")
    expiry = (bis or {}).get("expiry_date")
    if not bis:
        status, text = "FAIL_FATAL", "The bid asks for a BIS licence and there is none in the Vault."
    elif not x.bid_end or not expiry:
        status, text = "VERIFY", "Check the BIS licence is valid on the bid-opening date (the date is missing from the bid or the licence)."
    elif diff_days_iso(x.bid_end, expiry) >= 0:
        status, text = "PASS", f"BIS licence valid to {format_display_date(expiry)}, past bid opening. Check it names the brand you offer."
    else:
        status, text = "FAIL_FATAL", f"BIS licence expires {format_display_date(expiry)}, before bid opening. GeM's terms need it valid on that date."
    return _check(
        "RULE_BIS_LICENCE", "Quality & Validity", "BIS Licence Valid on Bid Opening", status, None, "GeM GTC: BIS licence", "",
        "bis.expiry_date >= bid_opening_date", f"BIS expiry: {format_display_date(expiry) if expiry else 'None'}", text, ["E2"],
    )


def cert_expiry_radar(x: Ctx):
    """E3: any dated Vault certificate that has expired or will expire before bid end."""
    skip = {"iso"} if x.t["requires_iso_9001"] else set()
    if x.t.get("requires_bis"):
        skip.add("bis")
    dated = [d for d in x.vault if d.get("expiry_date") and d["doc_type"] not in skip]
    if not dated:
        return None
    by = x.bid_end or x.today
    lapsed = [d for d in dated if d["expiry_date"] < x.today]
    before = [d for d in dated if x.today <= d["expiry_date"] < by]
    if lapsed or before:
        status = "VERIFY"
        bits = [f"expired: {', '.join(d['title'] + ' (' + format_display_date(d['expiry_date']) + ')' for d in lapsed)}" if lapsed else "",
                f"expires before bid end: {', '.join(d['title'] + ' (' + format_display_date(d['expiry_date']) + ')' for d in before)}" if before else ""]
        joined = "; ".join(b for b in bits if b)
        text = "Renew before you upload. " + joined[0].upper() + joined[1:] + "."
    else:
        what = "The dated certificate" if len(dated) == 1 else f"All {len(dated)} dated certificates"
        status, text = "PASS", f"{what} in the Vault stay{'s' if len(dated) == 1 else ''} valid past {format_display_date(by)}."
    return _check(
        "RULE_CERT_EXPIRY_RADAR", "Quality & Validity", "Certificates Valid Through Bid End", status, None, "Vault records", "",
        "every vault.expiry_date >= max(today, bid_end_date)", f"{len(lapsed)} expired | {len(before)} lapse before {format_display_date(by)}",
        text, ["E3"],
    )


MAF_RE = re.compile(r"\boem\b|authori[sz]ation|\bmaf\b", re.I)


def oem_authorisation(x: Ctx):
    """F1/F2: a reseller needs the OEM's authorisation, bid-specific where the bid says so."""
    if x.manufacturer:
        return None
    t = x.t
    if t.get("catalogue_oem_verified"):
        return _check(
            "RULE_OEM_AUTHORISATION", "OEM & Product", "OEM Authorisation (Reseller)", "PASS", None, "GeM GTC cl. 28", "",
            "catalogue is OEM-verified", "Catalogue: OEM-verified",
            "Your catalogue is OEM-verified, so GeM's terms need no separate OEM authorisation.", ["F1", "F2"],
        )
    asked = any(MAF_RE.search(s) for s in (t.get("docs_required") or []) + t["mandatory_declarations"])
    mafs = x.docs_of("oem_authorisation", "maf")
    bid_no = t.get("gem_bid_number") or ""
    if mafs:
        specific = any(bid_no and bid_no in " ".join([d.get("title", ""), d.get("extracted_summary", ""), d.get("file_name", "")]) for d in mafs)
        status = "PASS" if specific else "VERIFY"
        text = (
            f"The OEM authorisation in the Vault names this bid ({bid_no})."
            if specific
            else f"An OEM authorisation is in the Vault, but it does not name this bid ({bid_no}). Many bids ask for a bid-specific one."
        )
    else:
        status = "FAIL_FATAL" if asked else "VERIFY"
        text = (
            "The bid asks for an OEM authorisation and there is none in the Vault. Get one from the maker naming this bid."
            if asked
            else "As a reseller you normally need the maker's authorisation (MAF) unless your catalogue is OEM-verified. Check the ATC."
        )
    return _check(
        "RULE_OEM_AUTHORISATION", "OEM & Product", "OEM Authorisation (Reseller)", status, None,
        "Documents required from seller; GeM GTC cl. 28", "",
        "seller is OEM OR catalogue OEM-verified OR bid-specific MAF in vault",
        f"MAF in Vault: {'Yes' if mafs else 'No'} | Asked in bid: {'Yes' if asked else 'not found'}", text, ["F1", "F2"],
    )


MII_RE = re.compile(r"make in india|local content|\bmii\b", re.I)


def make_in_india(x: Ctx):
    """G1 (+G4): the Make in India class the seller's local content supports, against what the bid asks."""
    t = x.t
    decls = [d for d in t["mandatory_declarations"] if MII_RE.search(d)]
    if not decls and not t.get("mii_purchase_preference"):
        return None
    lc = x.co.get("local_content_pct")
    page, ref, quote = x.clause("declarations")
    est = t.get("estimated_value_lakhs") or 0
    ids = ["G1"] + (["G4"] if est > 1000 else [])
    wants_class1 = any(re.search(r"class[- ]?i\b(?!i)", d, re.I) for d in decls)
    if lc is None:
        status, cls = "VERIFY", "unknown"
        text = "The bid has a Make in India declaration or preference. Enter your local content % in the profile to see your class."
    else:
        cls = mii_class(lc)
        if wants_class1 and cls != "Class-I":
            status = "VERIFY"
            text = (
                f"The bid's declaration is for Class-I local content, but your {js_num(lc)}% makes you {cls}. Do not sign a "
                "Class-I declaration: GeM's terms treat a false Make in India declaration as grounds for debarment."
            )
        elif cls == "Non-local":
            status = "VERIFY"
            text = f"Your {js_num(lc)}% local content is Non-local (20% or less). Check the bid allows non-local suppliers."
        else:
            status, text = "PASS", f"Your {js_num(lc)}% local content makes you {cls}."
    if est > 1000 and status == "PASS":
        status = "VERIFY"
        text += " Above ₹10 crore, GeM's terms need a certificate of local content from a cost or chartered accountant."
    return _check(
        "RULE_MAKE_IN_INDIA", "Make in India", "Make in India Class", status, page, ref, quote,
        "Class-I if local_content >= 50%, Class-II if > 20%, else Non-local; matches the class the bid's declaration names",
        f"Local content: {js_num(lc) + '%' if lc is not None else 'not entered'} | Class: {cls}", text, ids,
    )


NEW_CHECKS = [
    pan_format, gstin_state, udyam_category, udyam_trader, emd_amount, startup_emd,
    past_order_share, work_order_window, bis_licence, cert_expiry_radar, oem_authorisation, make_in_india,
]


# --- checklist: confirmations, reminders, information -----------------------------------------------

def add_working_days(iso: str, n: int) -> str:
    d = parse_iso(iso)
    if d is None:
        return ""
    while n:
        d += timedelta(days=1)
        if d.weekday() < 5:
            n -= 1
    return d.isoformat()


def build_checklist(x: Ctx, confirmations: dict[str, str]) -> list[dict]:
    t, out = x.t, []

    def add(cid, detail, due=None):
        kind = CATALOGUE[cid]["kind"]
        if kind == "confirm":
            status = "CONFIRMED" if str(confirmations.get(cid, "")).lower() in ("yes", "true", "confirmed") else "OPEN"
        else:
            status = "REMINDER" if kind == "reminder" else "INFO"
        item = {"id": cid, "area": CATALOGUE[cid]["area"], "title": CATALOGUE[cid]["title"], "kind": kind,
                "status": status, "detail": detail, "evidence": CATALOGUE[cid]["evidence"],
                "sources": [{"id": s, **SOURCES[s]} for s in CATALOGUE[cid]["sources"]]}
        if due:
            item["due"] = due
            item["late"] = due < x.today
        out.append(item)

    paying_emd = x.paying_emd
    add("A9", "Your company name must read the same on Udyam, PAN, GST, the CA certificate and your GeM profile.")
    if x.relies_on_emd_exemption:
        add("B4", "A state government, state PSU or local-body buyer may ask MSEs for EMD. Check the bid's EMD clause.")
    if paying_emd and x.offer_until:
        add("B6", f"If you give EMD as a bank guarantee, keep it valid to {format_display_date(add_days_iso(x.offer_until, 45))} "
                  "(45 days past the offer validity).")
    if paying_emd and x.bid_end:
        due = add_working_days(x.bid_end, 5)
        add("B7", f"Send the EMD original to the buyer within 5 working days of bid opening: by about {format_display_date(due)} "
                  "(public holidays not counted).", due=due)
    if any("bid security" in d.lower() for d in t["mandatory_declarations"]):
        add("B8", "Sign the Bid Security Declaration the bid asks for; breaking it can bar you from the buyer's bids for a period.")
    if (t["min_turnover_lakhs"] > 0 or "min_turnover_lakhs" in x.unknown) and not x.mse_exempt:
        add("C4", "Use only the bidding entity's own turnover: not a partner's, a sister concern's or a predecessor's (Canwork, 2026).")
        ca = x.doc.get("ca_turnover")
        when = f" Yours is dated {format_display_date(ca['issue_date'])}." if ca and ca.get("issue_date") else ""
        add("C6", f"The CA certificate must cover the financial years the bid asks for.{when}")
    if t.get("oem_min_turnover_lakhs") and not x.manufacturer:
        add("C7", "If the bid asks for the OEM's net worth, get the maker's audited figure with the authorisation.")
    experience_asked = t["min_experience_years"] > 0 or t["min_single_work_order_lakhs"] > 0 or t.get("past_order_pct") \
        or {"min_experience_years", "min_single_work_order_lakhs"} & x.unknown
    if experience_asked:
        add("D3", "Attach a completion or performance certificate for each past order, not only the purchase order.")
        add("D4", "Past orders should be for the same or a similar item; the buyer judges what counts as similar.")
        add("D6", "Experience must be your own entity's, not borrowed from a predecessor firm (Gera Green, as reported).")
    add("E4", "Open the ATC and check every certificate it names is in the Vault and in date.")
    if not x.manufacturer:
        add("F3", "Match the datasheet to every technical parameter in the bid.")
    add("F4", "Give your own make, model and brochure: do not paste the buyer's specification back.")
    if x.bid_end:
        due = add_days_iso(x.bid_end, -2)
        add("F5", f"Have the product listed on GeM at least 48 hours before closing: by {format_display_date(due)}.", due=due)
    if any(MII_RE.search(d) for d in t["mandatory_declarations"]) or t.get("mii_purchase_preference"):
        add("G2", "Upload the local-content self-certification with the bid.")
        add("G3", "If the ATC asks, back a Class-I claim with the maker's local-content certificate.")
    add("G5", "Sign the land-border declaration (GFR 144(xi)). A bidder from a country sharing a land border with India must be registered with the competent authority.")
    if t.get("mse_purchase_preference"):
        mp = t["mse_purchase_preference"]
        who = "can" if x.manufacturer and x.udyam else "cannot"
        add("G6", f"The bid gives MSEs a preference within L1+{js_num(mp['l1_plus_pct'])}% (p.{mp['page']}). As a "
                  f"{'manufacturer' if x.manufacturer else 'reseller'} you {who} claim it; traders are excluded.")
    add("G7", "Put no price anywhere in the technical bid; prices go only in the financial bid.")
    add("H2", "Disclose every past suspension or debarment in the non-debarment declaration. A false one led to disqualification (Vertel Digital v. CRPF, 2026).")
    if (t.get("estimated_value_lakhs") or 0) >= 100 or any("integrity" in d.lower() for d in t["mandatory_declarations"]):
        add("H3", "If the bid includes an integrity pact, sign and upload it.")
    add("H4", "Submit only one bid for this item. GeM treats affiliates and related firms as the same bidder.")
    if any(re.search(r"financial standing|bankrupt|liquidation|solvency", d, re.I) for d in t["mandatory_declarations"]):
        add("H5", "Sign the financial-standing undertaking the bid asks for.")
    rep = (t.get("atc_review") or {}).get("representation")
    if rep and rep.get("days") and t.get("bid_date"):
        due = add_days_iso(t["bid_date"], rep["days"])
        add("I3", f"Raise any representation about the ATC by {format_display_date(due)}. GeM allows one per bid.", due=due)
    add("I4", "Check the bid page for corrigenda: the latest one's ATC replaces the earlier ones.")
    add("I5", "After bid opening, watch your GeM dashboard for clarification requests and answer within the time given.")
    add("J2", f"The bid sets a {js_num(t['max_packet_mb'])} MB limit." if t.get("max_packet_mb") and t.get("packet_order_source") != "standard"
        else "No official GeM size limit for seller bid uploads was found. Keep files small, and follow the portal's message if one is too big.")
    return out


def apply_catalogue(core_checks, company, vault, tender, declarations_generated, today, confirmations):
    x = Ctx(company, vault, tender, declarations_generated, today)
    checks: list[Check] = []
    for c in core_checks:
        rid = c["rule_id"]
        if rid == "RULE_ISO_EXPIRY_WINDOW":
            c = iso_reworded(c, x)
        elif rid == "RULE_PACKET_SEQUENCE":
            c = packet_reworded(c, x)
        elif rid == "RULE_TURNOVER_MATH":
            c = turnover_note(c, x)
        c = _drop_unset(c)
        checks.append(_tag(dict(c), c.get("catalogue_ids") or CORE_COVERAGE[rid]))
    for fn in NEW_CHECKS:
        c = fn(x)
        if c is not None:
            checks.append(_tag(_drop_unset(c), c["catalogue_ids"]))
    if any(c["rule_id"] == "RULE_PAST_ORDER_SHARE" for c in checks):
        # The app's text assumes the estimated value is missing; here it is known and the share check ran.
        for c in checks:
            if c["rule_id"] == "RULE_PAST_WORK_ORDER" and "does not show the estimated value" in c["explanation_en"]:
                c["explanation_en"] = (
                    "The bid sets past orders as a share of its estimated value: see 'Past Orders as a Share of "
                    "Estimated Value'. Confirm each order has a completion or performance certificate."
                )
    return checks, build_checklist(x, confirmations)
