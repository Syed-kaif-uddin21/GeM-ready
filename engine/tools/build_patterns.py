"""Builds gem_ready_engine/rules/atc_patterns.json, the clause-pattern library, from the table below.

The JSON is the data the engine reads; this file only keeps the regexes readable (raw strings, no JSON
escaping). Every pattern carries paraphrased example sentences, never a real bid's text, and the tests
check that each pattern matches its own examples.

Run from engine/:  python tools/build_patterns.py
"""
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "gem_ready_engine" / "rules" / "atc_patterns.json"
AMT = r"(?:rs\.?|inr|₹)\s*(?P<amount>[\d,]+(?:\.\d+)?)\s*(?P<unit>crores?|cr\b|lakhs?|lacs?)?"
R = []
def add(id, group, kind, title, regex, params=None, examples=(), unless=None, require=None, catalogue="I6", as_kind=None):
    r = {"id": id, "group": group, "kind": kind, "title": title, "regex": regex, "params": params or {},
         "catalogue": catalogue, "examples": list(examples)}
    if as_kind: r["as"] = as_kind
    if unless: r["unless"] = unless
    if require: r["require"] = require
    R.append(r)

# Financial capacity
add("turnover_oem", "turnover", "min_turnover", "OEM average turnover of {amount} {unit}",
    r"turnover[^.;]{0,120}?" + AMT, {"who": "oem"}, require=r"\bOEMs?\b|original\s+equipment\s+manufacturer",
    examples=["The OEM must have an average annual turnover of Rs 5 Crore in the last three years."], catalogue="C3")
add("turnover_bidder", "turnover", "min_turnover", "Average annual turnover of {amount} {unit}",
    r"turnover[^.;]{0,120}?" + AMT, {"who": "bidder"},
    examples=["The bidder shall have a minimum average annual turnover of INR 50 Lakhs during the last 3 financial years."],
    catalogue="C1")
add("net_worth", "net_worth", "net_worth", "Net worth",
    r"net[\s-]*worth(?:[^.;]{0,80}?" + AMT + ")?", {},
    examples=["The bidder must have a positive net worth as per the latest audited balance sheet."], catalogue="C7")
add("experience_years", "experience", "min_years", "{years} years of experience",
    r"(?P<years>\d{1,2})\s*(?:\(\w+\)\s*)?(?:years?|yrs?)\s+(?:of\s+)?(?:\w+\s+){0,3}?experience",
    examples=["Bidder should have 5 years of experience in supply of similar items."], catalogue="D1")
add("experience_years_2", "experience", "min_years", "{years} years of experience",
    r"experience\s+of\s+(?:at\s+least\s+|minimum\s+|min\.?\s+)?(?P<years>\d{1,2})\s*(?:years?|yrs?)",
    examples=["The firm must have experience of minimum 3 years in this field."], catalogue="D1")
# GeM's "Document required from seller" list names proofs that the structured checks already cover.
add("docs_turnover", "turnover", "covered", "Turnover proof", r"\b(?:bidder|oem)\s+(?:average\s+)?(?:annual\s+)?turn\s*-?\s*over\b|turn\s*-?\s*over\s+criteri\w+|average\s+annual\s+(?:financial\s+)?turn\s*-?\s*over|date\s+of\s+constitution",
    {"rule": "RULE_TURNOVER_MATH"}, examples=["Bidder Turnover", "OEM Annual Turnover", "Bidder Turn Over Criteria: the bidder's average turnover must be as given in the bid."], catalogue="C1")
add("docs_experience", "experience", "covered", "Experience and past performance proof", r"experience\s+criteri\w+|past\s+(?:project\s+)?(?:performance|experience)|manufactured\s+and\s+supplied|executed\s+(?:a\s+)?projects?\s+for\s+supply|(?:single|two|three)\s+orders?\s+of\s+at\s+least|experience\s+certificate",
    {"rule": "RULE_PAST_WORK_ORDER"}, examples=["Experience Criteria", "Past Performance", "An experience certificate for supplying the same item to any government buyer, with the order copy."], catalogue="D1")

# Certificates
add("iso", "iso", "certificate", "ISO {std} certificate",
    r"\bISO\s*[-:/]?\s*(?P<std>9001|14001|45001|27001|13485|22000|50001|17025|20000)",
    {"names": ["ISO {std}"], "doc_types": ["iso"], "number": "{std}"},
    examples=["Bidder must upload a valid ISO 14001 certificate.", "OEM shall be ISO 9001:2015 certified."], catalogue="E4")
add("bis", "bis", "certificate", "BIS licence",
    r"\bBIS\b[^.;]{0,40}?(?:licen[cs]e|certificat|mark|registration)|\bISI\s+mark|\bIS\s*[:-]?\s*\d{3,5}\b",
    {"names": ["BIS", "ISI"], "doc_types": ["bis"]},
    examples=["The product shall carry ISI mark and a valid BIS licence must be uploaded."], catalogue="E2")
for cid, title, rx, names, ex in [
    ("nabl", "NABL accreditation or test report", r"\bNABL\b", ["NABL"], "Test report from a NABL accredited lab shall be submitted."),
    ("ce_mark", "CE certificate", r"\bCE\s+(?:mark|certif)", ["CE"], "The equipment must have CE certification."),
    ("bee", "BEE star rating", r"\bBEE\b|\bstar\s+rating", ["BEE", "star"], "Air conditioners must have a BEE 5 star rating."),
    ("rohs", "RoHS compliance", r"\bRoHS\b", ["RoHS"], "Product shall be RoHS compliant and certificate to be attached."),
    ("type_test", "Type test report", r"type\s+test(?:ing)?\s+(?:report|certificate)", ["type test"], "Type test report from CPRI must be uploaded."),
    ("drug_licence", "Drug licence", r"\bdrug\s+licen[cs]e|\bCDSCO\b", ["drug licence", "CDSCO"], "Valid drug licence is mandatory."),
    ("fssai", "FSSAI licence", r"\bFSSAI\b", ["FSSAI"], "Bidder must hold a valid FSSAI licence."),
    ("pollution", "Pollution control board consent", r"pollution\s+control\s+board|\b[CS]PCB\b|consent\s+to\s+operate", ["pollution", "PCB", "consent to operate"], "Consent to operate from the State Pollution Control Board shall be submitted."),
    ("epf_esic", "EPF and ESIC registration", r"\b(?:EPFO?|ESIC?)\b|provident\s+fund", ["EPF", "ESIC", "provident fund"], "Bidder must have valid EPF and ESIC registration."),
    ("labour_licence", "Labour licence", r"labou?r\s+licen[cs]e", ["labour licence", "labor license"], "The contractor shall possess a valid labour licence."),
    ("psara", "PSARA licence", r"\bPSARA\b|private\s+security\s+agenc", ["PSARA"], "Security agency must have a PSARA licence for the state."),
    ("trade_licence", "Trade licence", r"trade\s+licen[cs]e|shops?\s+(?:and|&)\s+establishments?", ["trade licence", "shop and establishment"], "Copy of trade licence to be uploaded."),
    ("factory_licence", "Factory licence", r"factory\s+licen[cs]e", ["factory licence"], "Manufacturer must furnish a factory licence."),
    ("balance_sheet", "Audited balance sheets", r"audited\s+(?:balance\s+sheets?|financial\s+statements?|accounts)", ["balance sheet", "audited"], "Audited balance sheets of the last three years are to be submitted."),
    ("itr", "Income tax returns", r"income\s+tax\s+returns?|\bITRs?\b", ["ITR", "income tax return"], "Copies of ITR for the last 3 years must be uploaded."),
]:
    add(cid, cid, "certificate" if cid in ("nabl", "ce_mark", "bee", "rohs") else "document", title, rx,
        {"names": names, "doc_types": [cid]}, examples=[ex], catalogue="E4")

# Covered by an existing check
for cid, rule, title, rx, ex, extra in [
    ("oem_authorisation", "RULE_OEM_AUTHORISATION", "OEM authorisation", r"(?:OEM|manufacturer'?s?)\s+authori[sz]ation|\bMAF\b|authori[sz]ation\s+(?:form|letter|certificate)|authori[sz]ed\s+(?:dealers?|distributors?|agents?|resellers?|sellers?\s+of\s+(?:the\s+)?OEM)|OEM\s+or\s+(?:its|their)\s+authori[sz]ed|(?:only|solely)\s+(?:by\s+)?(?:the\s+)?(?:OEMs?|original\s+equipment\s+manufacturers?)\b", "Resellers must upload the OEM authorisation certificate.", {"manufacturer_ok": True}),
    ("pan_gst", "RULE_IDENTITY_PAN_GST", "PAN and GST copies", r"\b(?:PAN|GSTIN|GST)\s+(?:card|certificate|registration|copy|number)", "Copy of PAN card and GST registration certificate.", {}),
    ("udyam", "RULE_UDYAM_NIC", "Udyam certificate", r"\b(?:Udyam|UAM|NSIC)\b|\bMSME\s+(?:registration|certificate)", "MSE bidders shall upload the Udyam registration certificate.", {}),
    ("ca_cert", "RULE_CA_UDIN", "CA certificate", r"(?:chartered\s+accountant|\bCA\b)'?s?\s+certificate|\bUDIN\b", "Turnover must be certified by a Chartered Accountant certificate with UDIN.", {}),
    ("completion_certs", "RULE_PAST_WORK_ORDER", "Completion or performance certificates", r"(?:completion|performance|satisfactory\s+performance)\s+certificates?", "Completion certificates from the clients must be attached.", {}),
    ("make_in_india", "RULE_MAKE_IN_INDIA", "Make in India declaration", r"make\s+in\s+india|local\s+content|\bclass[-\s]?I\b|country\s+of\s+origin|\bMII\b", "Bidder must declare local content as per the Make in India order.", {}),
    ("mse_terms", "RULE_ATC_FIELD_CONFLICTS", "MSE exemption terms", r"\b(?:MSEs?|start-?ups?)\b[^.;]{0,80}?\b(?:exempt\w*|relax\w*|preference)|\b(?:exempt\w*|relax\w*|preference)\b[^.;]{0,80}?\b(?:MSEs?|start-?ups?)\b", "No exemption from turnover is given to MSEs for this bid.", {}),
]:
    add(cid, cid, "covered", title, rx, dict({"rule": rule}, **extra), examples=[ex],
        catalogue={"RULE_OEM_AUTHORISATION": "F1", "RULE_IDENTITY_PAN_GST": "A3", "RULE_UDYAM_NIC": "A5",
                   "RULE_CA_UDIN": "C5", "RULE_PAST_WORK_ORDER": "D3", "RULE_MAKE_IN_INDIA": "G1",
                   "RULE_ATC_FIELD_CONFLICTS": "I2"}[rule])

# Declarations (specific first; one per group)
add("integrity_pact", "declaration", "declaration", "Integrity pact", r"integrity\s+pact", {"names": ["integrity pact"]},
    examples=["Bidders shall sign the integrity pact attached with the bid."], catalogue="H3")
add("non_debarment", "declaration", "declaration", "Non-debarment / non-blacklisting declaration", r"black[-\s]?list\w*|debar\w*",
    {"names": ["blacklist", "debar"]}, examples=["An undertaking that the firm is not blacklisted by any government department must be submitted."], catalogue="H2")
add("land_border", "declaration", "declaration", "Land-border declaration", r"land\s+border|bordering\s+countr\w*|GFR\s*144",
    {"names": ["land border"]}, examples=["Certificate regarding compliance with the land border clause (GFR 144 xi) is required."], catalogue="G5")
add("declaration", "declaration", "declaration", "Declaration or undertaking", r"\b(?:undertaking|self[-\s]?declaration|declaration|affidavit|self[-\s]?certificat\w*)\b",
    {"names": []}, examples=["Bidder shall submit an undertaking on its letterhead that it will supply genuine spares."], catalogue="H1")

# Office location
add("local_office", "location", "location", "Office or service centre in a named place",
    r"(?:service\s+(?:centre|center)|\boffice\b|\bbranch\b|workshop|warehouse|depot|service\s+facility)[^.;]{0,80}?\b(?:in|at|within)\b",
    {}, examples=["The bidder must have a service centre in Karnataka."], catalogue="I6")

# Past government buyers
add("past_govt_buyers", "past_buyers", "past_buyers", "Supplies to {count} government buyers",
    r"(?:supplied|executed|completed|supply)[^.;]{0,80}?(?:at\s+least|minimum|min\.?)?\s*(?P<count>\d{1,2}|one|two|three|four|five|six)\s+(?:different\s+)?(?:central\s+|state\s+)?(?:government|govt\.?|PSUs?|public\s+sector)",
    {}, examples=["The bidder should have supplied similar items to at least three government departments."], catalogue="D4")

# Only the seller can confirm
for cid, title, rx, ex, cat in [
    ("warranty", "Warranty of {n} {unit}", r"warranty[^.;]{0,60}?(?P<n>\d{1,2})\s*(?P<unit>years?|months?)", "Comprehensive onsite warranty of 3 years is required.", "F3"),
    ("delivery", "Delivery within {n} days", r"deliver(?:y|ed)[^.;]{0,60}?within\s+(?P<n>\d{1,3})\s*days", "Delivery must be completed within 30 days of the order.", "F3"),
    ("installation", "Installation and commissioning", r"install\w*[^.;]{0,40}?commission\w*", "Installation and commissioning shall be done by the seller at site.", "F3"),
    ("samples", "Samples", r"\bsamples?\b[^.;]{0,60}?(?:submit\w*|send|provid\w*|deliver\w*)|(?:submit\w*|send|provid\w*)[^.;]{0,30}?\bsamples?\b", "Samples shall be submitted within 7 days of bid opening.", "F3"),
    ("site_visit", "Site visit or demonstration", r"\bsite\s+visit|pre[-\s]?bid\s+meeting|\bdemonstration\b|\bdemo\b", "Bidders must attend a demonstration of the product if called.", "F3"),
    ("training", "Training", r"\btraining\b", "Training of staff shall be provided free of cost.", "F3"),
    ("amc", "AMC or CMC", r"\b(?:AMC|CMC)\b|annual\s+maintenance", "CMC for 5 years after warranty must be quoted.", "F3"),
    ("datasheet", "Datasheet or brochure", r"data\s*-?\s*sheets?|brochures?|technical\s+literature|technical\s+leaflet", "Original OEM datasheet and brochure shall be uploaded.", "F3"),
    ("performance_security", "Performance security of {pct}%", r"(?:e-?PBG|performance\s+(?:bank\s+)?(?:guarantee|security))[^.;]{0,60}?(?P<pct>\d{1,2}(?:\.\d+)?)\s*%", "Performance security of 5% of the order value is required.", "F3"),
]:
    add(cid, cid, "seller_confirm", title, rx, {}, examples=[ex], catalogue=cat)


# --- added from the train bids of the measured corpus (paraphrased examples only) -------------------
AS = {"docs_turnover": "min_turnover", "docs_experience": "min_years", "oem_authorisation": "document", "pan_gst": "document",
      "udyam": "document", "ca_cert": "document", "completion_certs": "document", "make_in_india": "declaration",
      "mse_terms": "document"}
for r in R:
    if r["id"] in AS:
        r["as"] = AS[r["id"]]

# Eligibility details that the structured checks cover
add("bunch_oem", "bunch", "covered", "Bunch bid: the primary product's OEM must meet the turnover rule", r"bunch\s+bids?",
    {"rule": "RULE_TURNOVER_MATH"}, require=r"\bOEM\b", as_kind="min_turnover", catalogue="C3",
    examples=["For bunch bids, the OEM of the main product with the highest value has to meet this turnover rule."])
add("bunch", "bunch", "covered", "Bunch bid: the primary product must meet the experience rule", r"bunch\s+bids?",
    {"rule": "RULE_PAST_WORK_ORDER"}, as_kind="min_years", catalogue="D4",
    examples=["In a bunch bid the highest-value primary product should satisfy this criterion."])
add("experience_proof", "experience_proof", "document", "Proof of past supplies (order copies, execution certificates)",
    r"valid\s+proof|execution\s+certificate|(?:contract|purchase\s+order|order)\s+copy\s+along\s+with|copies\s+of\s+(?:the\s+)?relevant\s+contracts|"
    r"in\s+support\s+of\s+(?:contract|order)\s+execution|value\s+of\s+each\s+purchase\s+order|previous\s+purchase\s+orders?",
    {"names": ["work order", "purchase order", "completion", "execution"], "doc_types": ["work_order", "completion_certificate"]},
    catalogue="D3", examples=["Copies of the relevant contracts must be uploaded to show supplies in each year.",
                              "An execution certificate from the client stating the order value is accepted as proof."])
add("past_orders_govt", "past_buyers", "past_buyers", "Supplies to {count} government buyers",
    r"(?P<count>\d{1,2}|one|two|three|four|five)\s+(?:previous\s+)?(?:purchase\s+|supply\s+|work\s+)?orders?\b[^.;]{0,90}?"
    r"(?:IITs?|NITs?|CFTIs?|government|govt|PSUs?|central|state)", {}, catalogue="D4",
    examples=["Submit at least two orders for the quoted item placed by any IIT, NIT or other government body."])

# Declarations the bid asks for by name (specific before the generic one, which is defined earlier)
DECL = [
    ("financial_standing", "Financial-standing undertaking (not bankrupt or in liquidation)", r"liquidation|court\s+receivership|bankrupt\w*|insolven\w*",
     ["financial standing", "liquidation", "bankrupt"], "H5", "The bidder must not be in liquidation or bankrupt, and shall upload an undertaking saying so."),
    ("malicious_code", "Malicious-code certificate", r"malicious\s+code|embedded\s+malicious", ["malicious code"], "H1",
     "The seller shall upload a certificate that the hardware and software carry no malicious code."),
    ("bid_securing", "Bid securing declaration", r"bid\s+secur\w+\s+declaration|bid\s+security\s+declaration", ["bid securing", "bid security declaration"], "B8",
     "Bidders have to sign a bid securing declaration accepting suspension if they withdraw their bid."),
]
generic = next(i for i, r in enumerate(R) if r["id"] == "declaration")
for cid, title, rx, names, cat, ex in DECL:
    R.insert(generic, {"id": cid, "group": "declaration", "kind": "declaration", "title": title, "regex": rx,
                       "params": {"names": names}, "catalogue": cat, "examples": [ex]})
    generic += 1

# Certificates and documents
add("epr", "epr", "certificate", "EPR registration (e-waste rules)", r"\bEPR\b|extended\s+producer",
    {"names": ["EPR", "extended producer"], "doc_types": ["epr"]}, catalogue="E4",
    examples=["Every OEM shall hold a valid EPR registration under the e-waste rules."])
add("escalation_matrix", "escalation_matrix", "document", "Escalation matrix for service support", r"escalation\s+matrix",
    {"names": ["escalation matrix"]}, catalogue="F3", examples=["The bidder must provide an escalation matrix of phone numbers for service."])
add("all_documents", "all_documents", "seller_confirm", "Upload every certificate and document the bid, ATC and corrigenda ask for",
    r"(?:liable\s+to\s+be\s+rejected|rejected)\s+if\s+(?:they|the\s+bidders?)\s+(?:don'?t|do\s+not|fail\s+to)\s+upload|certificates?\s*/\s*documents?\s+sought",
    catalogue="J1", examples=["An offer may be rejected if they do not upload any of the certificates / documents sought in the bid."])

# Office and service presence
add("service_presence", "location", "location", "Service centre or service support presence",
    r"service\s+(?:cent(?:re|er)s?|group|support\s+cent(?:re|er)|network)|after[-\s]sales?\s+service|registered\s+office\s+in\s+India",
    {}, catalogue="I6", examples=["Details of service centres near the consignee have to be uploaded with the bid.",
                                  "An OEM selling imported goods should have a registered office in India for after sales service."])

# Things only the seller can confirm: contract terms, specification, delivery, security, payment
SC = [
    ("attached_document", "Read the buyer's attached document (ATC, scope of work or specification)",
     r"buyer\s+uploaded\s+ATC|uploaded\s+ATC\s+document|\bBuyer\s*ATC\b|attached\s+(?:tender\s+)?document|uploaded\s+document\s+only\s+contains|"
     r"part\s+and\s+parcel|\.pdf\b|view\s+(?:scope\s+of\s+work|details|TED|specification)|(?:bidding|tender)\s+documents?\s+uploaded",
     "I4", ["Buyer uploaded ATC document: click here to view the file.", "All terms in the attached tender document form part and parcel of this bid."]),
    ("option_clause", "Option clause: the buyer may change the quantity or duration",
     r"option\s+clause|increase\s+or\s+decrease\s+the\s+(?:contract\s+)?quantity|(?:increased|revised|original)\s+quantity|additional\s+delivery\s+time|"
     r"delivery\s+period\s+of\s+(?:the\s+)?quantity|bound\s+to\s+accept\s+the\s+(?:orders?|revised)|must\s+comply\s+with\s+these\s+terms|"
     r"contract\s+quantity\s+or\s+contract\s+duration|original\s+delivery\s+period|increase\s+the\s+(?:ordered|contract)\s+quantity",
     "F3", ["The purchaser may raise or cut the ordered quantity by up to 25 percent of the bid quantity under the option clause.",
            "Bidders are bound to accept the revised quantity or duration."]),
    ("assignment", "No assignment or sub-contracting without the buyer's consent",
     r"\b(?:assign|sub-?\s*contract)\w*\b[^.;]{0,60}?(?:contract|consent)|jointly\s+and\s+severally", "F3",
     ["The seller shall not sub-contract the work without the buyer's prior written consent."]),
    ("termination", "Grounds on which the buyer may terminate",
     r"terminat\w+(?:\s+of)?\s+(?:the\s+)?contract|fails?\s+to\s+comply\s+with\s+any\s+material\s+term|inability\s+to\s+deliver|fails?\s+to\s+deliver", "F3",
     ["The buyer may terminate the contract if the seller fails to deliver within the delivery period."]),
    ("invoice", "Invoice in the consignee's name and GSTIN, with GST proof",
     r"invoice[^.;]{0,80}?(?:consignee|GSTIN)|GST\s+invoice|screenshot\s+of\s+(?:the\s+)?GST|GST\s+portal", "F3",
     ["The supplier shall raise the invoice in the consignee's name with the consignee's GSTIN."]),
    ("obsolescence", "Product not obsolete, with residual market life",
     r"obsolete|end[-\s]of[-\s]life|residual\s+market\s+life", "F4",
     ["Quote only products that are not obsolete and have at least two years of market life left."]),
    ("spec_compliance", "Offered product meets the technical specification",
     r"specification\s+parameters|(?:additional\s+)?technical\s+specifications?|specifications?\s+document|mandatory\s+compliance|revised\s+specifications?|"
     r"as\s+per\s+(?:the\s+)?specifications?|mismatch\s+of\s+technical\s+parameters|reproduction\s+of\s+(?:the\s+)?asked\s+specification", "F3",
     ["Bidders must also meet the additional specification parameters listed above.",
      "Any unexplained mismatch of technical parameters makes the bid liable for rejection."]),
    ("make_model", "Name the make and model offered", r"make\s*(?:&|and)\s*model", "F4",
     ["Bidders should state the make and model of the item offered."]),
    ("one_bid", "Only one bid per bidder", r"only\s+one\s+bid|more\s+than\s+one\s+bid", "H4",
     ["A firm may submit only one bid, alone or as a partner in a joint venture."]),
    ("toll_free", "Dedicated or toll-free service phone line",
     r"toll[-\s]?free|dedicated\s+(?:/\s*)?(?:toll\s+free\s+)?telephone|contact\s+person\s+with\s+telephone", "F3",
     ["The bidder or OEM must have a dedicated toll-free number for service support."]),
    ("payment_terms", "Payment terms and the papers needed for payment",
     r"\bpayments?\b[^.;]{0,60}?(?:released|made|shall\s+be|will\s+be|after|within|subject\s+to)|%\s*payment|claim\s+payment|for\s+payment\b", "F3",
     ["Payment will be released only after the performance bank guarantee is submitted."]),
    ("emd_terms", "EMD: amount, form or exemption terms",
     r"\bEMD\b|earnest\s+money|bid\s+security\b", "B5",
     ["Bidders may pay the EMD by demand draft and must upload a scan of it with the bid."]),
    ("security_terms", "Performance security: form, amount and delivery of the original",
     r"performance\s+(?:bank\s+)?(?:security|guarantee)|\be?-?PBG\b|\bFDRs?\b|fixed\s+deposit|demand\s+draft|\bDD\b|banker'?s\s+cheque|security\s+deposit|pledgee", "F3",
     ["The successful bidder may give the performance security as a fixed deposit receipt pledged to the buyer."]),
    ("inspection", "Inspection, testing and acceptance",
     r"\binspect\w*|\btest(?:s|ed|ing)?\b[^.;]{0,40}?(?:goods|equipment|material|items?|lab)|acceptance\s+(?:test|certificate|criteria)|test\s+certificate|buyer'?s\s+lab", "F3",
     ["The buyer may inspect and test the goods to confirm they conform to the contract."]),
    ("packing", "Packing and marking", r"\bpack(?:ing|ed|age|ages)\b|\bmarking\b", "F3",
     ["Packing of the goods shall keep them from damage in transit."]),
    ("insurance", "Insurance of the goods", r"\binsur\w+", "F3", ["The supplier shall insure the goods until they reach the consignee."]),
    ("ld_penalty", "Liquidated damages or penalty", r"liquidated\s+damages?|\bLD\b|penalt\w+", "F3",
     ["A penalty of half a percent of the unit price applies for each week of delay."]),
    ("taxes", "Prices, GST and taxes", r"\bGST\b|\btaxes\b|\bduties\b|all[-\s]inclusive|octroi|levies", "F3",
     ["Bidders should check the applicable GST themselves before quoting."]),
    ("scope_of_supply", "Scope of supply and what the price must include",
     r"scope\s+of\s+supply|bid\s+price\s+to\s+include|all\s+cost\s+components|prices?\s+should\s+be\s+quoted|quote\s+(?:their\s+)?all[-\s]inclusive|itemi[sz]e\s+all\s+cost|essential\s+accessories", "F3",
     ["The bid price must include all cost components: supply, installation and training."]),
    ("wages", "Wages, bonus and statutory dues of deployed staff",
     r"minimum\s+wages?|salar(?:y|ies)|\bwages?\b|\bbonus\b", "F3",
     ["The service provider must pay the staff's wages first and then claim payment from the buyer."]),
    ("statutory", "Statutory requirements and clearances",
     r"statutory\s+(?:requirements?|clearances?|documents?|compliance|deductions?)|mandatory\s*/\s*statutory", "F3",
     ["OEMs must comply with every statutory requirement notified by the Government."]),
    ("product_verification", "Product, OS and serial number verifiable",
     r"genuine\s+operating\s+systems?|digital\s+key|serial\s+number|windows\s+(?:OS|operating|hardware\s+compatibility)|OEM\s+website|website\s+link|"
     r"factory[-\s]approved\s+configuration|altering\s+the\s+configuration", "F3",
     ["The OEM shall share a website link where the buyer can check the model by its serial number."]),
]
for cid, title, rx, cat, ex in SC:
    add(cid, cid, "seller_confirm", title, rx, {}, examples=ex, catalogue=cat)
add("delivery_general", "delivery", "seller_confirm", "Delivery place, period and conditions", r"\bdeliver(?:y|ed|ies)?\b", {},
    catalogue="F3", examples=["Delivery shall be made at the central store of the institute."])
add("warranty_general", "warranty", "seller_confirm", "Warranty and repairs in the warranty period",
    r"warranty|guarantee\s+period|rectification\s+of\s+(?:goods|defects)|break\s*-?\s*downs?", {}, catalogue="F3",
    examples=["The seller should guarantee repair of the goods if they break down in the warranty period."])

out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
json.dump({"version": "2026-12-09", "about": "Clause patterns for the buyer's ATC. Each turns a matching clause into a requirement of one "
           "generic kind. A pattern is a recogniser, not a legal claim: the requirement's authority is the buyer's own clause, quoted "
           "with its page. Every pattern must match its examples (engine/tests). 'as' names the kind a 'covered' pattern stands for.",
           "patterns": R}, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(R), "patterns")
