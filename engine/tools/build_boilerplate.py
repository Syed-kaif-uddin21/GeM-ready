"""Builds gem_ready_engine/rules/atc_boilerplate.json: buyer-ATC text that is information only.

A clause that matches no pattern goes on the seller's confirm list unless it matches an entry here.
whole=True entries must match the entire clause (headings, table headers, file links); any other entry
never applies to a clause that puts a duty on the seller (requirements.SELLER_DUTY_RE). Examples are
paraphrased, and the tests check each entry against them.

Run from engine/:  python tools/build_boilerplate.py
"""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "gem_ready_engine" / "rules" / "atc_boilerplate.json"
# GeM's own section headings, as they appear alone between clauses. Only these phrases (structural ones in a
# row, then at most one topic word, with page markers and stray letters around them) count as a heading: a short list item such as
# "Turnover certificate" is not one, so it still reaches the seller.
STRUCTURE = [
    r"buyer\s+added(?:\s+bid\s+specific)?(?:\s+additional)?(?:\s+(?:terms\s+(?:and|&)\s+conditions?|atc|scope\s+of\s+work))?",
    r"buyer\s+added\s+text\s+based\s+atc\s+clauses", r"buyer\s+uploaded\s+atc\s+document",
    r"text\s+based\s+atc\s+clauses", r"bid\s+specific\s+(?:additional\s+)?(?:terms\s+(?:and|&)\s+conditions?|atc)",
    r"terms\s+(?:and|&)\s+conditions?(?:\s*\(as\s+per\s+gem\))?", r"additional\s+terms\s+(?:and|&)\s+conditions?",
    r"scope\s+of\s+work", r"document\s+title", r"description", r"applicable", r"i\.?\s*r\.?\s*o", r"s\.?\s*n\s*o", r"for\s+buyers"]
TOPIC = [r"generic", r"warranty", r"turnover", r"certificates?", r"payment", r"packing", r"operating\s+system",
         r"settlement\s+of\s+disputes", r"forms\s+of\s+emd\s+and\s+pbg", r"purchase\s+preference(?:\s*\(centre\))?",
         r"past\s+project\s+experience", r"service\s+support", r"clarification", r"important\s+note"]
JUNK = r"(?:[^A-Za-z]|\b[A-Za-z]\b)*"
E = []


def add(id, note, regex, examples, whole=False, no_seller=False):
    e = {"id": id, "note": note, "regex": regex, "examples": examples}
    if whole:
        e["whole"] = True
    if no_seller:
        e["no_seller"] = True
    E.append(e)


add("heading", "One or more of GeM's section headings, with page markers and stray letters, and nothing else",
    r"(?=.*[A-Za-z]{3})" + JUNK + r"(?:(?:" + "|".join(STRUCTURE) + r")" + JUNK + r")*(?:(?:" + "|".join(TOPIC) + r")" + JUNK + r")?",
    ["Buyer Added Bid Specific Terms and Conditions", "Generic", "Warranty 8 / 13", "Buyer Added text based ATC clauses",
     "Document Title Description Applicable i.r.o", "Buyer Added Bid Specific ATC Buyer Added text based ATC clauses"], whole=True)
add("fragment", "A stray fragment with no word of three letters or more", r"(?:[^A-Za-z]|\b[A-Za-z]{1,2}\b)*",
    ["A fi 2 / 6", "; ; I I f f", "ii"], whole=True)
add("file_link", "A bare link to a file the clause before it named", r"click\s+here\s+to\s+view\s+the\s+file\W*",
    ["Click here to view the file"], whole=True)
add("org_note", "A fragment of a note on which organisations count",
    r"(?:note\s*:?\s*\**\s*any\s+organi[sz]ation\s+includes.*|organi[sz]ations?\s*/\s*PSUs\W*)",
    ["Organisations/PSUs", "Note: * Any organisation includes a private entity along with Govt"], whole=True)
add("corrigendum_heading", "The corrigendum's own heading",
    r"given\s+in\s+the\s+bid\s+document\s+or\s+any\s+previous\s+corrigendum|prospective\s+bidders\s+are\s+advised\s+to\s+bid\s+as\s+per",
    ["These replace the buyer added terms given in the bid document or any previous corrigendum",
     "Prospective bidders are advised to bid as per the following terms"])
add("buyer_checks_datasheet", "The buyer's own step", r"buyers?\s+can\s+match\s+and\s+verify",
    ["Buyers can match and verify the datasheet against the offered specification."])
add("scope_generalised", "The buyer's certificate that its scope is not restrictive",
    r"buyer\s+has\s+certified\s+that\s+these\s+additional\s+scope", ["Buyer has certified that these additional scope and drawings are generalised."])
add("buyer_rights", "The buyer's right to cancel or decide",
    r"reserves?\s+the\s+right\s+to\s+(?:cancel|reject|accept|annul)|without\s+assigning\s+any\s+reasons?|"
    r"decision\s+of\s+.{0,60}?(?:shall|will)\s+be\s+(?:final|binding)|binding\s+and\s+final",
    ["The institute reserves the right to cancel the tender without assigning any reason.", "The decision of the Director shall be final."])
add("disputes", "Dispute resolution machinery, for both parties",
    r"\b(?:arbitrat\w*|disputes?|mediation|conciliat\w*|jurisdiction)\b|limitation\s+of\s+liability",
    ["Any dispute shall be settled by arbitration at the place the contract was issued.", "The limitation of liability in the GTC applies here."])
add("tender_authority", "Who invites the tender", r"tender\s+inviting\s+authority",
    ["Tender inviting authority: the Director of the institute invites this enquiry."])
add("not_applicable_note", "A note that narrows the clause before it", r"^\(?\s*not\s+applicable\s+in\s+case\s+of",
    ["(Not applicable in case of goods with on-site warranty)"])
add("equivalent_ok", "Permission to quote an equivalent product",
    r"can\s+(?:ignore\s+the\s+make|quote\s+for\s+(?:substantially\s+)?equivalent)|brand\s+neutrality",
    ["Participating bidders can ignore the make or brand named anywhere in the bid.", "Bidders can quote for equivalent products."])
add("notes_to_buyers", "GeM's advice to buyers and consignees: explicit advisory forms only, never when a seller is named",
    r"\b(?:buyers?|consignees?|purchasers?)(?:\s*/\s*consignees?)?\s+(?:are|is)\s+(?:advised|requested|not\s+permitted)\b|"
    r"\b(?:buyers?|consignees?)\s+(?:should\s+be\s+vigilant|who\s+receive)\b|"
    r"\b(?:buyers?|consignees?|purchasers?)\s+(?:may|can)\s+(?:also\s+)?(?:check|verify|inspect|match|refer|insist|opt)\b",
    ["Buyers are advised to read the category notes before placing the order.", "The consignee may inspect the system before acceptance."],
    no_seller=True)
add("buyer_not_responsible", "The buyer disclaims responsibility", r"buyer\s+will\s+not\s+(?:take|be)\s+(?:any\s+)?responsib",
    ["Buyer will not take any responsibility in this regard."])
add("quote_accordingly", "A closing request with no new condition", r"(?:please|requested\s+to)\s+quote\s+accordingly",
    ["So please quote accordingly."])
add("financial_sanction", "The buyer's own financial certificate",
    r"sanction\s+of\s+the\s+competent\s+financial\s+authority|funds\s+are\s+available|fully\s+authori[sz]ed\s+by\s+the\s+department",
    ["The expenditure has the sanction of the competent financial authority."])
add("stc_header", "GeM category notes: version line and the model specification it follows",
    r"special\s+terms\s+and\s+conditions\s*-?\s*version|model\s+technical\s+specification",
    ["Special terms and conditions - Version 5 for this category", "The category follows the Model Technical Specification issued by the ministry."])
add("consignee_table", "Consignee and quantity table", r"consignee\s*/?\s*reporting\s*/?\s*officer|reporting\s+officer\s+and\s+quantity",
    ["S.No. Consignee/Reporting Officer Address Quantity Delivery Days"])
add("customs_exemption", "The buyer's customs-duty status",
    r"registered\s+with\s+the\s+department\s+of\s+scientific|custom\s+duty\s+exemption|\bCDEC\b",
    ["The institute is registered with the Department of Scientific and Industrial Research for customs duty exemption."])
add("mii_exemption_note", "A note that non-local suppliers may take part",
    r"small\s+purchases\s+of\s+scientific\s+equipment|non-local\s+suppliers\s+(?:can|may)\s+also\s+participate|participation\s+by\s+non-local\s+suppliers",
    ["If applicable, non-local suppliers can also participate."])
add("security_release", "How the buyer returns the security", r"for\s+release\s+of\s+(?:the\s+)?security\s+deposit",
    ["For release of the security deposit, the buyer will endorse the receipt back to the bidder."])

if __name__ == "__main__":
    json.dump({"version": "2026-12-09", "about": __doc__.split("\n\n")[1].replace("\n", " "), "entries": E},
              open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(E), "boilerplate entries")
