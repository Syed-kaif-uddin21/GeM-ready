"""The sourced check catalogue: what a GeM bid should be checked for, and why.

Evidence grades: V = read in a primary source (GeM's GTC, a real GeM bid, a judgment, an ICAI notice
or a Ministry order); R = reported in a secondary copy or summary; U = UNVERIFIED, no source found.
Kinds: auto = decided from the seller's records and the bid's values; confirm = the seller must
confirm it; reminder = a dated action; info = shown, no action needed. GeM-Ready flags risk; the buyer evaluates the bid.
"""
from __future__ import annotations

SOURCES: dict[str, dict[str, str]] = {
    "GTC": {"title": "GeM General Terms and Conditions 4.0, v1.29", "date": "2026-03-25",
            "url": "https://www.iiserbpr.ac.in/uploads/file_upload/GeM%20Latest%20Guidelines%20Mar%202026.pdf"},
    "FAQ": {"title": "GeM seller FAQ", "date": "accessed 2026-12-07", "url": "https://gem.gov.in/userFaqs/seller"},
    "DGMS": {"title": "DGMS GeM bid GEM/2025/B/6023594 (standard MSE and startup text)", "date": "2025-03-07",
             "url": "https://www.dgms.gov.in/writereaddata/UploadFile/GeM_BiddingSecuriAudit_12032025.pdf"},
    "IITK": {"title": "IIT Kanpur GeM corrigendum GEM/2026/B/7958712 (ATC and Disclaimer)", "date": "2026-09-14",
             "url": "https://www.iitk.ac.in/data/tender/file/GeM-Bidding-Corr-9803403-9-14-09-26.pdf"},
    "CANWORK": {"title": "Canwork Amenities v. Union of India, Rajasthan High Court", "date": "2026-09-16",
                "url": "https://indiankanoon.org/doc/168731019/"},
    "VERTEL": {"title": "Vertel Digital v. CRPF, Delhi High Court", "date": "2026-09-16",
               "url": "https://delhihighcourt.nic.in/app/showFileJudgment/75916092026CW128452026_175957.pdf"},
    "DIGITECH": {"title": "Digitech Call System v. IPPB, Delhi High Court", "date": "2026-02-17",
                 "url": "https://delhihighcourt.nic.in/app/showFileJudgment/59417022026CW150352025_185416.txt"},
    "LIFECARE": {"title": "Lifecare Innovations v. Union of India, Supreme Court", "date": "2025-02-25",
                 "url": "https://indiankanoon.org/doc/178936216/"},
    "GERA": {"title": "Gera Green Innovation v. NCL, Madhya Pradesh High Court (summary)", "date": "2025",
             "url": "https://www.caseon.in/case/gera-green-innovation-vs-northern-coalfields-limited-and-others"},
    "PARDARSHI": {"title": "Pardarshi v. Union of India (search snippet)", "date": "2024-05-20",
                  "url": "https://indiankanoon.org/doc/184544894/"},
    "GLOMET": {"title": "Glomet Corp LLP v. Union of India, Delhi High Court (as cited in the app; URL not re-checked)",
               "date": "2025-05-09", "url": ""},
    "TRADERS": {"title": "Ministry of MSME OM 5/2(2)/2021-E/P&G/Policy: traders' benefits limited to priority sector lending",
                "date": "2021-07-02", "url": "https://website.rbi.org.in/documents/87730/39016390/OMTRADER07072021.pdf"},
    "UDIN": {"title": "ICAI: UDIN mandatory for certificates signed on or after 1 Feb 2019", "date": "2019-02-01",
             "url": "https://www.icai.org/post/15371"},
    "LANDBORDER": {"title": "DoE Order (Public Procurement No. 1) under GFR 144(xi): bidders from land-border countries",
                   "date": "2020-07-23", "url": "https://pib.gov.in/PressReleasePage.aspx?PRID=1640778"},
    "MII": {"title": "DPIIT Public Procurement (Preference to Make in India) Order, revision", "date": "2024-07-19",
            "url": "https://tenders.bhel.com/sites/default/files/DoPIIT_MII_Circular-2024-07-27-04%3A02%3A07.pdf"},
    "BIDSEC": {"title": "DoE OM on bid security and Bid Security Declaration (GFR Rule 170)", "date": "2020-11-12",
               "url": "https://doe.gov.in/files/circulars_document/Bid_Security_Earnest_Money_Deposit.pdf"},
    "GSTIN": {"title": "GSTIN structure (secondary: TaxGuru)", "date": "",
              "url": "https://taxguru.in/goods-and-service-tax/gstin-goods-and-service-tax-identification-number-structure.html"},
    "PRACT": {"title": "Practitioner guides (TenderFlowPro, Bidz Professional); secondary", "date": "2026",
              "url": "https://bidzprofessional.com/experience-criteria-in-gem-bids/"},
}

# id: (area, title, kind, evidence, sources)
_ROWS: dict[str, tuple[str, str, str, str, list[str]]] = {
    "A1": ("Identity", "PAN format and holder type", "auto", "R", ["GSTIN"]),
    "A2": ("Identity", "GSTIN format and check digit", "auto", "R", ["GSTIN"]),
    "A3": ("Identity", "GSTIN contains the company's PAN", "auto", "R", ["GSTIN", "GTC"]),
    "A4": ("Identity", "GSTIN state matches the registered address", "auto", "R", ["GSTIN"]),
    "A5": ("Identity", "Udyam certificate in the Vault", "auto", "V", ["GTC"]),
    "A6": ("Identity", "Udyam category is micro or small", "auto", "V", ["GTC", "LIFECARE"]),
    "A7": ("Identity", "Udyam is not a trader registration", "auto", "V", ["TRADERS", "GTC"]),
    "A8": ("Identity", "Udyam NIC codes cover the bid", "auto", "V", ["GTC"]),
    "A9": ("Identity", "Same company name on Udyam, PAN, GST and the GeM profile", "confirm", "R", ["PRACT"]),
    "B1": ("EMD", "EMD on a bid under Rs 5 lakh", "auto", "V", ["GTC"]),
    "B2": ("EMD", "MSE EMD exemption only for the manufacturer or service provider", "auto", "V", ["GTC", "IITK", "TRADERS", "GLOMET"]),
    "B3": ("EMD", "Startup EMD exemption needs a valid DPIIT certificate", "auto", "V", ["GTC"]),
    "B4": ("EMD", "State buyers may demand EMD from MSEs", "confirm", "V", ["GTC"]),
    "B5": ("EMD", "Proof of exemption uploaded", "auto", "V", ["DGMS"]),
    "B6": ("EMD", "EMD valid 45 days beyond bid validity", "reminder", "V", ["GTC"]),
    "B7": ("EMD", "EMD hard copy to the buyer within 5 working days of bid opening", "reminder", "V", ["GTC"]),
    "B8": ("EMD", "Bid Security Declaration signed when asked", "confirm", "V", ["BIDSEC"]),
    "C1": ("Financial", "3-year average turnover meets the minimum", "auto", "V", ["DGMS"]),
    "C2": ("Financial", "MSE exemption only if the field is Yes and the ATC keeps it", "auto", "V", ["FAQ", "CANWORK", "DIGITECH"]),
    "C3": ("Financial", "OEM average turnover", "auto", "V", ["DGMS", "IITK"]),
    "C4": ("Financial", "Turnover is the bidding entity's own", "confirm", "V", ["CANWORK", "GERA"]),
    "C5": ("Financial", "CA certificate carries a UDIN", "auto", "V", ["UDIN"]),
    "C6": ("Financial", "CA certificate covers the years the bid asks for", "confirm", "U", []),
    "C7": ("Financial", "OEM net worth positive, if asked", "confirm", "V", ["IITK"]),
    "D1": ("Experience", "Years in operation meet the minimum", "auto", "V", ["DGMS"]),
    "D2": ("Experience", "Past order values meet the bid's rule", "auto", "V", ["IITK"]),
    "D3": ("Experience", "Completion or performance certificate for each order", "confirm", "V", ["IITK", "PRACT"]),
    "D4": ("Experience", "Past orders are for a similar category", "confirm", "R", ["PRACT"]),
    "D5": ("Experience", "The experience exemption does not cover past performance", "auto", "R", ["PARDARSHI"]),
    "D6": ("Experience", "Experience is the bidder's own", "confirm", "R", ["GERA"]),
    "D7": ("Experience", "Work order within the bid's time window", "auto", "V", ["IITK"]),
    "E1": ("Certificates", "ISO 9001 valid on bid opening (longer only if the bid says so)", "auto", "V", ["GTC"]),
    "E2": ("Certificates", "BIS licence valid on bid opening and names the brand", "auto", "V", ["GTC"]),
    "E3": ("Certificates", "No Vault certificate expires before bid end", "auto", "R", ["PRACT"]),
    "E4": ("Certificates", "Certificates the ATC asks for are in the Vault", "confirm", "V", ["DGMS", "IITK"]),
    "F1": ("OEM & product", "Reseller has a bid-specific OEM authorisation", "auto", "V", ["IITK"]),
    "F2": ("OEM & product", "No MAF needed for an OEM-verified catalogue", "auto", "V", ["GTC"]),
    "F3": ("OEM & product", "Datasheet matches every technical parameter", "confirm", "V", ["IITK"]),
    "F4": ("OEM & product", "Own make, model and brochure, not the buyer's specification copied", "confirm", "V", ["IITK"]),
    "F5": ("OEM & product", "Product listed at least 48 hours before closing", "reminder", "V", ["GTC"]),
    "G1": ("Make in India & MSE", "Make in India class from local content", "auto", "R", ["GTC", "MII"]),
    "G2": ("Make in India & MSE", "Local content self-certification uploaded", "confirm", "V", ["GTC"]),
    "G3": ("Make in India & MSE", "Class I backed by the OEM's local-content certificate", "confirm", "V", ["IITK"]),
    "G4": ("Make in India & MSE", "Above Rs 10 crore: accountant's local-content certificate", "auto", "V", ["GTC"]),
    "G5": ("Make in India & MSE", "Land-border certificate (GFR 144(xi))", "confirm", "V", ["LANDBORDER"]),
    "G6": ("Make in India & MSE", "MSE purchase preference only for the manufacturer", "info", "V", ["DGMS", "GTC"]),
    "G7": ("Make in India & MSE", "No price anywhere in the technical bid", "reminder", "V", ["GTC"]),
    "H1": ("Declarations", "Every declaration the bid lists is drafted and signed", "auto", "V", ["IITK"]),
    "H2": ("Declarations", "Non-debarment declaration discloses every suspension", "confirm", "V", ["VERTEL"]),
    "H3": ("Declarations", "Integrity pact signed when the bid includes one", "auto", "V", ["IITK"]),
    "H4": ("Declarations", "One bid per bidder (affiliates count as the same bidder)", "confirm", "V", ["GTC"]),
    "H5": ("Declarations", "Financial-standing undertaking, if asked", "confirm", "V", ["IITK"]),
    "I1": ("Buyer ATC", "Buyer clauses against GeM's banned list", "auto", "V", ["GTC", "DGMS", "IITK"]),
    "I2": ("Buyer ATC", "ATC values that contradict the bid fields", "auto", "V", ["IITK", "CANWORK"]),
    "I3": ("Buyer ATC", "Representation deadline (1, 2 or 4 days by bid length)", "reminder", "V", ["FAQ"]),
    "I4": ("Buyer ATC", "Latest corrigendum read; its ATC replaces earlier ones", "confirm", "V", ["IITK"]),
    "I5": ("Buyer ATC", "Watch for buyer clarification requests", "reminder", "V", ["DGMS", "GTC"]),
    "J1": ("Packet", "Every listed document has a file", "auto", "V", ["DGMS", "IITK"]),
    "J2": ("Packet", "Upload size limit (none found for seller uploads)", "reminder", "U", []),
    "I6": ("Buyer ATC", "Every buyer clause is checked, covered or listed for the seller", "auto", "V", ["IITK", "DGMS"]),
}

CATALOGUE: dict[str, dict] = {
    cid: {"id": cid, "area": a, "title": title, "kind": kind, "evidence": ev, "sources": src}
    for cid, (a, title, kind, ev, src) in _ROWS.items()
}

# Which catalogue entries each of the app's 11 checks covers.
CORE_COVERAGE: dict[str, list[str]] = {
    "RULE_IDENTITY_PAN_GST": ["A2", "A3"],
    "RULE_UDYAM_NIC": ["A5", "A8"],
    "RULE_ATC_OEM_EMD": ["B2", "B5"],
    "RULE_TURNOVER_MATH": ["C1", "C2", "C3"],
    "RULE_CA_UDIN": ["C5"],
    "RULE_PAST_WORK_ORDER": ["D1", "D2"],
    "RULE_ISO_EXPIRY_WINDOW": ["E1"],
    "RULE_MANDATORY_DECLARATIONS": ["H1"],
    "RULE_PACKET_SEQUENCE": ["J1"],
    "RULE_ATC_BANNED_CLAUSES": ["I1"],
    "RULE_ATC_FIELD_CONFLICTS": ["I2"],
}

_GRADE_ORDER = {"U": 0, "R": 1, "V": 2}


def sources_for(ids: list[str]) -> list[str]:
    """Source ids behind a set of catalogue entries, in first-seen order."""
    out: list[str] = []
    for cid in ids:
        for s in CATALOGUE[cid]["sources"]:
            if s not in out:
                out.append(s)
    return out


def evidence_for(ids: list[str]) -> str:
    """The weakest grade among the entries: a check is only as sourced as its weakest part."""
    return min((CATALOGUE[c]["evidence"] for c in ids), key=_GRADE_ORDER.__getitem__)
