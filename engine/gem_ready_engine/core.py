"""The app's 11 checks, ported line by line from runDeterministicAudit (src/lib/rulesEngine.ts).

Same inputs (company, Vault documents, tender spec, declarations drafted?) and the same output
fields as the TypeScript engine, English text only. tests/test_parity.py runs both engines on the
sample bids and requires the same result. No AI and no network: every status comes from a date,
number or string comparison, and a value missing from the bid PDF gives VERIFY, never a guess.
"""
from __future__ import annotations

import re
from typing import Any

from .util import (
    add_days_iso,
    diff_days_iso,
    en_in,
    fixed2,
    format_display_date,
    gstin_check_digit_ok,
    js_num,
)

Check = dict[str, Any]


def _not_found(what: str, page: int) -> str:
    return f"{what} could not be read from the bid PDF. Open the bid (p.{page}) and check it yourself before bidding."


def representation_deadline(bid_date: str | None, days: int | None) -> str | None:
    """representationDeadline (src/lib/atcReview.ts): bid date + the days the bid allows."""
    if not bid_date or not days:
        return None
    return add_days_iso(bid_date, days) or None


def _coalesce(value, fallback):
    """JavaScript `value ?? fallback`: only None falls back (an empty string does not)."""
    return fallback if value is None else value


def run_core_checks(company: dict, vault_docs: list[dict], tender: dict, declarations_generated: bool) -> list[Check]:
    t, co = tender, company
    cl = t["clauses"]
    checks: list[Check] = []
    unknown = set(t.get("unknown_fields") or [])
    doc = {d["doc_type"]: d for d in vault_docs}  # the last document of a type wins, as in the app

    window_unknown = "bid_end_date" in unknown or "bid_validity_days" in unknown
    required_until = "" if window_unknown else add_days_iso(t["bid_end_date"], t["bid_validity_days"])

    # RULE 1: PAN & GSTIN exact match
    pan_doc, gst_doc = doc.get("pan"), doc.get("gst")
    pan, gstin = co["pan"], co["gstin"]
    pan_matches = bool(pan_doc) and _coalesce(pan_doc.get("extracted_pan"), pan).upper() == pan.upper()
    gst_matches = (
        bool(gst_doc)
        and _coalesce(gst_doc.get("extracted_gstin"), gstin).upper() == gstin.upper()
        and gstin[2:12].upper() == pan.upper()
    )
    checksum_ok = gstin_check_digit_ok(gstin)
    matched = pan_matches and gst_matches
    checks.append({
        "rule_id": "RULE_IDENTITY_PAN_GST",
        "category": "Statutory Identity",
        "title": "PAN & GSTIN Match",
        "status": "FAIL_FATAL" if not matched else ("PASS" if checksum_ok else "VERIFY"),
        "source_page": cl["identity_pan_gst"]["source_page"],
        "clause_ref": cl["identity_pan_gst"]["clause_ref"],
        "quote": cl["identity_pan_gst"]["quote"],
        "deterministic_formula": "pan_doc.pan == company.pan AND gstin[2:12] == company.pan AND gstin check digit valid",
        "evaluated_values": f"PAN={pan} | GSTIN={gstin} (PAN segment={gstin[2:12]}) | Check digit {'valid' if checksum_ok else 'INVALID'}",
        "explanation_en": (
            "PAN and GSTIN match, but the GSTIN's last character (its check digit) does not fit the first 14. That almost always means a typo: compare it with your GST certificate."
            if matched and not checksum_ok
            else f"PAN ({pan}) and GSTIN ({gstin}) match the registered company record, and the GSTIN check digit is valid."
            if matched
            else "PAN or GSTIN mismatch between vault documents and company profile. Verify records before submission."
        ),
    })

    # RULE 2: Udyam NIC code match
    udyam = doc.get("udyam")
    active_nics = udyam.get("extracted_nic_codes") if udyam and udyam.get("extracted_nic_codes") is not None else co["nic_codes"]
    required = t["required_nic_codes"]
    matched_nics = [n for n in required if n in active_nics]
    no_nic_named = len(required) == 0
    nic_pass = bool(udyam) and (no_nic_named or len(matched_nics) > 0)
    checks.append({
        "rule_id": "RULE_UDYAM_NIC",
        "category": "MSE / Udyam",
        "title": "Udyam NIC Code Eligibility",
        "status": "PASS" if nic_pass else "FAIL_FATAL",
        "source_page": cl["udyam_nic"]["source_page"],
        "clause_ref": cl["udyam_nic"]["clause_ref"],
        "quote": cl["udyam_nic"]["quote"],
        "deterministic_formula": "len(set(vault.nic_codes) & set(tender.required_nic_codes)) > 0",
        "evaluated_values": f"Company NIC: {', '.join(active_nics)} | Required: {'none named in bid' if no_nic_named else ', '.join(required)}",
        "explanation_en": (
            f"This bid does not name NIC codes. Your Udyam ({co['udyam_number']}) is in the Vault for the MSE proof."
            if nic_pass and no_nic_named
            else "No Udyam certificate in the Vault. Upload it: MSE benefits need it."
            if not udyam
            else f"Udyam ({co['udyam_number']}) includes required manufacturing NIC codes ({', '.join(matched_nics)})."
            if nic_pass
            else f"Registered NIC codes ({', '.join(active_nics)}) do not meet the tender requirement ({', '.join(required)})."
        ),
    })

    # RULE 3: OEM vs reseller MSE EMD exemption (ATC override)
    manufacturer = co["seller_type"] == "manufacturer"
    oem_eligible = not t["oem_only_mse_emd"] or manufacturer
    emd_unknown = "emd_amount_inr" in unknown
    no_emd = not emd_unknown and t["emd_amount_inr"] == 0
    emd_page = cl["mse_emd_atc"]["source_page"]
    emd_rs = f"₹{en_in(t['emd_amount_inr'])}"
    reseller_no_clause = not t["oem_only_mse_emd"] and co["seller_type"] == "reseller"
    emd_status = (
        "VERIFY" if emd_unknown
        else "PASS" if no_emd
        else "FAIL_FATAL" if not oem_eligible
        else "VERIFY" if reseller_no_clause
        else "PASS"
    )
    if emd_unknown:
        emd_text = _not_found("The EMD amount", emd_page)
    elif no_emd:
        emd_text = "This bid asks for no EMD, so no exemption is needed."
    elif reseller_no_clause:
        emd_text = (
            "No trader exclusion was found in this bid's text, but GeM limits the MSE EMD exemption for goods to manufacturers, "
            "and the Delhi High Court upheld refusing a trader's claim (Glomet Corp LLP v. Union of India, 9 May 2025). "
            f"Plan to pay the {emd_rs} EMD or confirm with the buyer."
        )
    elif not t["oem_only_mse_emd"]:
        emd_text = f"As a manufacturer with Udyam you can claim the MSE exemption from the {emd_rs} EMD. Upload your Udyam certificate as proof."
    elif oem_eligible:
        emd_text = f"Page {emd_page} limits the MSE EMD exemption to manufacturers (OEMs). Your registered manufacturer status qualifies for the {emd_rs} exemption."
    else:
        emd_text = f"Page {emd_page} limits the EMD exemption to manufacturers (OEMs). A reseller must pay the {emd_rs} EMD or bid as an OEM."
    emd_check: Check = {
        "rule_id": "RULE_ATC_OEM_EMD",
        "category": "ATC Override",
        "title": "OEM MSE EMD Exemption",
        "status": emd_status,
        "source_page": emd_page,
        "clause_ref": cl["mse_emd_atc"]["clause_ref"],
        "is_atc_override": cl["mse_emd_atc"].get("is_atc_override"),
        "quote": cl["mse_emd_atc"]["quote"],
        "deterministic_formula": "EMD == 0 OR company.seller_type == 'manufacturer' (a bid's trader exclusion makes a reseller a blocker)",
        "evaluated_values": (
            f"Seller Type: {'OEM' if manufacturer else 'Reseller'} | EMD: {'not found' if emd_unknown else emd_rs} | "
            f"Trader exclusion in bid: {'Yes' if t['oem_only_mse_emd'] else 'No'}"
        ),
        "explanation_en": emd_text,
    }
    if emd_status == "FAIL_FATAL":
        emd_check["fix_action"] = "switch_to_oem"
    checks.append(emd_check)

    # RULE 4: 3-year average turnover, with the bid's MSE relaxation for a manufacturer
    effective_min = t["min_turnover_lakhs"] * (1 - t["mse_turnover_relaxation_pct"] / 100) if manufacturer else t["min_turnover_lakhs"]
    avg = co["avg_turnover_lakhs"]
    turnover_pass = avg >= effective_min
    turnover_unknown = "min_turnover_lakhs" in unknown
    mse_exempt = bool(t.get("mse_exempt_turnover_experience")) and bool(doc.get("udyam"))
    no_turnover_asked = not turnover_unknown and t["min_turnover_lakhs"] == 0
    conflicts = ((t.get("atc_review") or {}).get("conflicts")) or []
    mse_conflict = next((c for c in conflicts if c["kind"] == "mse_exemption"), None)
    turnover: Check = {
        "rule_id": "RULE_TURNOVER_MATH",
        "category": "Financial Capacity",
        "title": "3-FY Average Annual Turnover",
        "status": "PASS" if turnover_pass else "FAIL_FATAL",
        "source_page": cl["turnover"]["source_page"],
        "clause_ref": cl["turnover"]["clause_ref"],
        "quote": cl["turnover"]["quote"],
        "deterministic_formula": "company.avg_turnover >= tender.min_turnover * (1 - mse_relaxation)",
        "evaluated_values": f"₹{fixed2(avg)}L >= ₹{fixed2(effective_min)}L (Base ₹{fixed2(t['min_turnover_lakhs'])}L)",
        "explanation_en": (
            f"3-year average turnover (₹{fixed2(avg)}L) meets the required ₹{fixed2(effective_min)}L threshold (base ₹{fixed2(t['min_turnover_lakhs'])}L)."
            if turnover_pass
            else f"3-year average turnover (₹{fixed2(avg)}L) is below the required ₹{fixed2(effective_min)}L threshold."
        ),
    }
    if mse_exempt and mse_conflict:
        atc_says = (
            "says the exemption does not apply" if mse_conflict["atc"]["value"] == "No exemption"
            else f"sets its own turnover rule ({mse_conflict['atc']['value']})"
        )
        turnover["status"] = "VERIFY"
        turnover["explanation_en"] = (
            f"The bid details exempt MSEs from turnover and experience (p.{mse_conflict['bidField']['page']}), but the buyer's ATC "
            f"(p.{mse_conflict['atc']['page']}) {atc_says}. A court has applied the tender's own clause over this field "
            f"(Canwork Amenities v. Union of India, Rajasthan HC, 16 Sep 2026). Your 3-year average is ₹{fixed2(avg)}L. "
            "Ask the buyer which applies before you bid."
        )
    elif mse_exempt:
        turnover["status"] = "PASS"
        turnover["explanation_en"] = (
            "The bid grants MSEs an exemption from the turnover and experience criteria (subject to quality and technical "
            "specifications). Upload your Udyam certificate with the bid as proof."
        )
    elif turnover_unknown:
        turnover["status"] = "VERIFY"
        turnover["explanation_en"] = _not_found("The minimum turnover", cl["turnover"]["source_page"])
    elif no_turnover_asked:
        turnover["status"] = "PASS"
        turnover["explanation_en"] = "This bid sets no minimum turnover for the bidder."
    checks.append(turnover)

    # RULE 4b: GeM's separate "OEM Average Turnover" (a manufacturer bidding its own product is the OEM)
    oem_min = t.get("oem_min_turnover_lakhs") or 0
    if oem_min > 0:
        own, need = f"₹{fixed2(avg)}", f"₹{fixed2(oem_min)}"
        turnover["evaluated_values"] += f" | OEM average turnover asked: {need}L"
        if co["seller_type"] == "reseller":
            if turnover["status"] == "PASS":
                turnover["status"] = "VERIFY"
            turnover["explanation_en"] += f" The bid also asks the OEM (the maker) for an average turnover of {need} lakh: get proof of it with the OEM authorisation."
        elif avg < oem_min:
            if turnover["status"] == "PASS":
                turnover["status"] = "VERIFY"
            turnover["explanation_en"] += (
                f" But the bid also asks the OEM for an average turnover of {need} lakh. As the manufacturer you are the OEM, and your "
                f"{own} lakh is below it. The bid does not say whether the MSE relaxation covers OEM turnover too: ask the buyer "
                "through a GeM clarification before bidding."
            )
        else:
            turnover["explanation_en"] += f" Your {own} lakh also meets the OEM average turnover of {need} lakh the bid asks for."

    # RULE 5: CA certificate UDIN (format only)
    ca = doc.get("ca_turnover")
    udin = (ca or {}).get("udin_number")
    udin_valid = not t["requires_udin"] or bool(udin and re.fullmatch(r"[0-9A-Z]{18}", udin))
    udin_check: Check = {
        "rule_id": "RULE_CA_UDIN",
        "category": "Financial Capacity",
        "title": "CA Turnover Certificate UDIN",
        "status": "PASS" if udin_valid else "FAIL_FATAL",
        "source_page": cl["udin"]["source_page"],
        "clause_ref": cl["udin"]["clause_ref"],
        "quote": cl["udin"]["quote"],
        "deterministic_formula": "len(ca_doc.udin) == 18 and ca_doc.udin.isalnum()",
        "evaluated_values": f"UDIN: {udin if udin is not None else 'Missing'}",
        "explanation_en": (
            f"Valid 18-character ICAI UDIN ({udin}) recorded on the CA Turnover Certificate."
            if udin_valid
            else "CA Turnover Certificate does not contain a valid 18-character ICAI UDIN."
        ),
    }
    if not t["requires_udin"]:
        udin_check["explanation_en"] = "This bid does not ask for a CA certificate with a UDIN."
    elif udin_valid:
        udin_check["explanation_en"] = (
            f"The CA certificate carries an 18-character UDIN ({udin}). GeM-Ready checks its format only: "
            "confirm it on the ICAI UDIN portal (udin.icai.org) before you upload."
        )
    checks.append(udin_check)

    # RULE 6: past experience and work order value, confirmed by the seller
    wo = doc.get("work_order")
    wo_val = (wo or {}).get("work_order_value_lakhs") or 0
    wo_amount_pass = co["years_in_operation"] >= t["min_experience_years"] and wo_val >= t["min_single_work_order_lakhs"]
    exp_unknown = "min_experience_years" in unknown
    order_unknown = "min_single_work_order_lakhs" in unknown
    nothing_asked = (
        not exp_unknown and not order_unknown and t["min_experience_years"] == 0 and t["min_single_work_order_lakhs"] == 0
    )
    wo_verified = bool((wo or {}).get("verified_by_user"))
    wo_status = (
        "PASS" if nothing_asked
        else "FAIL_FATAL" if not wo_amount_pass and not mse_exempt
        else "VERIFY" if exp_unknown or order_unknown
        else "PASS" if wo_verified
        else "VERIFY"
    )
    min_wo = t["min_single_work_order_lakhs"]
    wo_check: Check = {
        "rule_id": "RULE_PAST_WORK_ORDER",
        "category": "Past Performance",
        "title": "Work Order & CRAC Proof",
        "status": wo_status,
        "source_page": cl["past_experience"]["source_page"],
        "clause_ref": cl["past_experience"]["clause_ref"],
        "quote": cl["past_experience"]["quote"],
        "deterministic_formula": "years >= min_exp AND wo_value >= min_wo AND wo_doc.verified_by_user",
        "evaluated_values": (
            f"Experience: {js_num(co['years_in_operation'])}y (min {js_num(t['min_experience_years'])}y) | "
            f"Order: ₹{fixed2(wo_val)}L (min ₹{fixed2(min_wo)}L) | Verified: {'Yes' if wo_verified else 'No'}"
        ),
        "explanation_en": (
            f"Work order (₹{fixed2(wo_val)}L) and CRAC proof meet the ₹{fixed2(min_wo)}L requirement and are verified."
            if wo_status == "PASS"
            else f"Work order (₹{fixed2(wo_val)}L) meets the ₹{fixed2(min_wo)}L requirement, but CRAC verification is pending in Vault."
            if wo_status == "VERIFY"
            else f"Work order value (₹{fixed2(wo_val)}L) or experience ({js_num(co['years_in_operation'])} yrs) is below tender minimum."
        ),
    }
    if wo_status == "VERIFY":
        wo_check["fix_action"] = "verify_work_order"
    po = t.get("past_order_pct")
    if nothing_asked:
        wo_check["explanation_en"] = "This bid does not ask for past experience or a past order."
    elif mse_exempt and not wo_amount_pass:
        wo_check["explanation_en"] = (
            "The bid exempts MSEs from the experience criterion (subject to quality and technical specifications). "
            "Upload Udyam as proof; attach a past order if you have one."
        )
    elif order_unknown and po:
        rule = f"one order of at least {js_num(po['single'])}%"
        if po.get("two"):
            rule += f", or two of {js_num(po['two'])}% each"
        if po.get("three"):
            rule += f", or three of {js_num(po['three'])}% each"
        mse = (
            " The bid's MSE relaxation names years of experience and turnover; it does not say whether it also covers this ATC clause."
            if mse_exempt else ""
        )
        wo_check["explanation_en"] = (
            f"The bid asks for past orders as a share of its estimated value (p.{po['page']}): {rule}. This PDF does not show the "
            "estimated value, so GeM-Ready cannot turn that into rupees. Ask the buyer through a GeM clarification, or type the "
            f"value on the review screen.{mse}"
        )
    elif (exp_unknown or order_unknown) and wo_amount_pass:
        what = "The years of experience required" if exp_unknown else "The value of a similar past order"
        wo_check["explanation_en"] = _not_found(what, cl["past_experience"]["source_page"])
    checks.append(wo_check)

    # RULE 7: ISO 9001 valid until bid end + offer validity
    iso = doc.get("iso")
    iso_expiry = (iso or {}).get("expiry_date")
    margin = diff_days_iso(required_until, iso_expiry) if iso_expiry else -999.0
    iso_pass = bool(iso_expiry) and margin >= 0  # NaN >= 0 is False, as in JavaScript
    iso_not_asked = not t["requires_iso_9001"]
    iso_status = "PASS" if iso_not_asked else "VERIFY" if window_unknown else "PASS" if iso_pass else "FAIL_FATAL"
    margin_s = f"+{js_num(margin)}d" if margin >= 0 else f"{js_num(margin)}d"
    iso_check: Check = {
        "rule_id": "RULE_ISO_EXPIRY_WINDOW",
        "category": "Quality & Validity",
        "title": "ISO 9001:2015 Offer-Window Validity",
        "status": iso_status,
        "source_page": cl["iso_validity"]["source_page"],
        "clause_ref": cl["iso_validity"]["clause_ref"],
        "is_atc_override": cl["iso_validity"].get("is_atc_override"),
        "quote": cl["iso_validity"]["quote"],
        "deterministic_formula": "iso.expiry_date >= (bid_end_date + bid_validity_days)",
        "evaluated_values": (
            f"ISO Expiry: {format_display_date(iso_expiry) if iso_expiry else 'None'} | "
            f"Required >= {format_display_date(required_until)} ({margin_s})"
        ),
        "explanation_en": (
            f"ISO 9001:2015 expires {format_display_date(iso_expiry)}, covering the bid validity cutoff of "
            f"{format_display_date(required_until)} (+{js_num(margin)} days)."
            if iso_pass
            else f"ISO 9001:2015 expires {format_display_date(iso_expiry) if iso_expiry else 'N/A'}, which is "
            f"{js_num(abs(margin))} days before the {format_display_date(required_until)} cutoff "
            f"(Bid End + {js_num(t['bid_validity_days'])} days). Upload renewed certificate in Vault."
        ),
    }
    if iso_status == "FAIL_FATAL":
        iso_check["fix_action"] = "renew_iso"
    if iso_not_asked:
        iso_check["explanation_en"] = "This bid does not ask for an ISO 9001 certificate."
    elif window_unknown:
        iso_check["explanation_en"] = _not_found(
            "The bid end date or the offer validity (needed to know how long the certificate must stay valid)",
            cl["iso_validity"]["source_page"],
        )
    checks.append(iso_check)

    # RULE 8: mandatory declarations
    decls = t["mandatory_declarations"]
    decl_count, decl_unknown, decl_names = len(decls), "mandatory_declarations" in unknown, ", ".join(decls)
    if decl_count == 0 and not decl_unknown:
        checks.append({
            "rule_id": "RULE_MANDATORY_DECLARATIONS",
            "category": "ATC Annexures",
            "title": "Mandatory Tender Declarations",
            "status": "PASS",
            "source_page": cl["declarations"]["source_page"],
            "clause_ref": "Buyer ATC",
            "quote": "No declaration or undertaking form found in the buyer's ATC.",
            "deterministic_formula": "len(tender.mandatory_declarations) == 0",
            "evaluated_values": "No declaration forms asked",
            "explanation_en": "The buyer's ATC in this bid asks for no separate declaration forms, so there is nothing to draft. Skim the ATC yourself before bidding.",
        })
    else:
        decl_check: Check = {
            "rule_id": "RULE_MANDATORY_DECLARATIONS",
            "category": "ATC Annexures",
            "title": "Mandatory Tender Declarations",
            "status": "PASS" if declarations_generated and not decl_unknown else "VERIFY",
            "source_page": cl["declarations"]["source_page"],
            "clause_ref": cl["declarations"]["clause_ref"],
            "is_atc_override": cl["declarations"].get("is_atc_override"),
            "quote": cl["declarations"]["quote"],
            "deterministic_formula": "all(d in assembled_packet for d in tender.mandatory_declarations)",
            "evaluated_values": f"{decl_count}/{decl_count} Declarations Prepared" if declarations_generated else f"0/{decl_count} Declarations Prepared",
            "explanation_en": (
                _not_found("The declarations this bid needs", cl["declarations"]["source_page"])
                if decl_unknown
                else f"Drafts of all {decl_count} declarations ({decl_names}) are filled with your Vault details. Sign each one yourself before upload."
                if declarations_generated
                else f"{decl_count} declarations are required: {decl_names}. Draft them in Packet Builder."
            ),
        }
        if not declarations_generated:
            decl_check["fix_action"] = "open_packet_builder"
        checks.append(decl_check)

    # RULE 9: packet order and size cap
    seq_n = len(t["packet_sequence"])
    pp = cl["packet_order"]["source_page"]
    max_mb = t.get("max_packet_mb")
    packet: Check = {
        "rule_id": "RULE_PACKET_SEQUENCE",
        "category": "Submission Format",
        "title": f"Packet Sequence & {js_num(max_mb if max_mb is not None else 10)} MB Limit",
        "status": "PASS" if declarations_generated else "VERIFY",
        "source_page": pp,
        "clause_ref": cl["packet_order"]["clause_ref"],
        "quote": cl["packet_order"]["quote"],
        "deterministic_formula": "packet.order == tender.packet_sequence AND packet.size_mb <= 10.0",
        "evaluated_values": f"{seq_n} Sections Ordered" if declarations_generated else f"{seq_n} Sections Pending Assembly",
        "explanation_en": (
            f"Merged PDF follows the {seq_n}-part sequence on Page {pp} and is under the 10 MB limit."
            if declarations_generated
            else f"Documents must be merged in the {seq_n}-part sequence specified on Page {pp}. Assemble the packet in Packet Builder."
        ),
    }
    if not declarations_generated:
        packet["fix_action"] = "open_packet_builder"
    built = " and the packet is built" if declarations_generated else ". Assemble it in Packet Builder"
    if "packet_sequence" in unknown or t.get("packet_order_source") == "standard":
        packet["explanation_en"] = (
            f"This bid does not list an order for the documents, so GeM-Ready uses a standard order ({seq_n} parts){built}. "
            "Check the ATC in case the buyer wants something extra."
        )
    elif t.get("packet_order_source") == "gem_list":
        packet["explanation_en"] = f"Sections follow GeM's \"Document required from seller\" list on page {pp} ({seq_n} parts){built}."
    checks.append(packet)

    # RULES 10 and 11: the buyer's ATC, only for bids read from a PDF that carries GeM's Disclaimer list
    atc = t.get("atc_review")
    if atc:
        flags = atc["flags"]
        first = flags[0] if flags else None
        rep = atc.get("representation")
        days = (rep or {}).get("days")
        deadline = representation_deadline(t.get("bid_date"), days)
        when = (
            f" within {js_num(days)} days of the bid date (until {format_display_date(deadline)})" if deadline
            else "; this bid gives no time limit, so raise it early" if rep
            else ""
        )
        listing = "; ".join(f"{f['label'].lower()} (p.{f['page']}, item {f['rule']['n']})" for f in flags)
        n, dp = len(flags), atc["disclaimerPage"]
        checks.append({
            "rule_id": "RULE_ATC_BANNED_CLAUSES",
            "category": "Buyer ATC",
            "title": "Buyer Clauses vs GeM's Banned List",
            "status": "VERIFY" if n else "PASS",
            "source_page": first["page"] if first else dp,
            "clause_ref": f"Buyer ATC; Disclaimer item {first['rule']['n']} (p.{first['rule']['page']})" if first else f"Disclaimer (p.{dp})",
            "is_atc_override": True,
            "quote": first["quote"] if first else " ".join(f"{b['n']}. {b['text']}" for b in atc["banned"])[:300],
            "deterministic_formula": "any(buyer ATC clause matches a kind of clause banned in this bid's own Disclaimer list)",
            "evaluated_values": f"{n} possible match{'' if n == 1 else 'es'} against {len(atc['banned'])} banned items (p.{dp})",
            "explanation_en": (
                f"{n} buyer clause{'' if n == 1 else 's'} may fall under GeM's own banned list in this bid's Disclaimer (p.{dp}): {listing}. "
                "GeM says such clauses can make the bid null and void. You can ask the buyer to change them through the Representation "
                f"window in your GeM seller dashboard{when}. The buyer must reply before opening bids. GeM-Ready drafts the text; you decide whether to send it."
                if n
                else f"None of the buyer's clauses matched the kinds of clause GeM bans in this bid's Disclaimer ({len(atc['banned'])} items, p.{dp}). "
                "GeM-Ready checks wording only, so read the ATC yourself."
            ),
        })

        cfs = atc.get("conflicts") or []
        c0 = cfs[0] if cfs else None
        c_list = "; ".join(f"{c['label']}: {c['bidField']['value']} in the bid details vs {c['atc']['value']} in the ATC (p.{c['atc']['page']})" for c in cfs)
        contra = atc.get("contravention")
        item = (
            f" GeM's Disclaimer bans ATC clauses that contradict the bid details (item {contra['n']}, p.{contra['page']})." if contra else ""
        )
        m = len(cfs)
        checks.append({
            "rule_id": "RULE_ATC_FIELD_CONFLICTS",
            "category": "Buyer ATC",
            "title": "Bid Details vs Buyer's ATC",
            "status": "VERIFY" if m else "PASS",
            "source_page": c0["atc"]["page"] if c0 else dp,
            "clause_ref": f"Bid Details (p.{c0['bidField']['page']}); Buyer ATC (p.{c0['atc']['page']})" if c0 else "Bid Details; Buyer ATC",
            "is_atc_override": True,
            "quote": c0["atc"]["quote"] if c0 else "No turnover, OEM turnover, experience or MSE exemption clause in the ATC differs from the bid details.",
            "deterministic_formula": "bid field value != value the buyer's ATC states (turnover, OEM turnover, experience years, MSE exemption)",
            "evaluated_values": f"{m} mismatch{'' if m == 1 else 'es'}",
            "explanation_en": (
                f"The buyer's ATC differs from the bid's own fields: {c_list}.{item} Ask the buyer which requirement applies through the "
                f"Representation window{when}. Once you bid, you may be held to the ATC. GeM-Ready drafts the text; you decide whether to send it."
                if m
                else "The buyer's ATC states no turnover, OEM turnover or experience figure that differs from the bid details, and does not take "
                "back an MSE exemption. GeM-Ready checks wording only, so read the ATC yourself."
            ),
        })

    # JSON.stringify drops undefined fields; do the same so both engines emit the same keys.
    return [{k: v for k, v in c.items() if v is not None} for c in checks]
