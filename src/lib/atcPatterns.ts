/*
 * The clause library of the GeM-Ready rule engine, kept as data: 81 patterns that turn a buyer's
 * ATC clause into a requirement of one generic kind, and the boilerplate list of clauses that are
 * information only. Copied from engine/gem_ready_engine/rules/ on branch feature/python-engine
 * (atc_patterns.json version 2026-12-09, atc_boilerplate.json version 2026-12-09), with Python's (?P<name>...)
 * groups written as JavaScript's (?<name>...). Every pattern must match its own examples
 * (tests/atcRequirements.test.mjs). A pattern is a recogniser, not a legal claim: the requirement's
 * authority is the buyer's own clause, quoted with its page.
 */

export interface AtcPattern {
  id: string;
  group?: string;
  kind: string;
  title: string;
  regex: string;
  unless?: string;
  require?: string;
  params?: Record<string, unknown>;
  catalogue?: string;
  as?: string;
  examples?: string[];
}

export interface AtcBoilerplateEntry {
  id: string;
  regex: string;
  whole?: boolean;
  both_parties?: boolean;
  no_must?: boolean;
  no_seller?: boolean;
  note?: string;
  examples?: string[];
}

export const ATC_PATTERNS: AtcPattern[] = [
 {
  "id": "turnover_oem",
  "group": "turnover",
  "kind": "min_turnover",
  "title": "OEM average turnover of {amount} {unit}",
  "regex": "turnover[^.;]{0,120}?(?:rs\\.?|inr|₹)\\s*(?<amount>[\\d,]+(?:\\.\\d+)?)\\s*(?<unit>crores?|cr\\b|lakhs?|lacs?)?",
  "params": {
   "who": "oem"
  },
  "catalogue": "C3",
  "examples": [
   "The OEM must have an average annual turnover of Rs 5 Crore in the last three years."
  ],
  "require": "\\bOEMs?\\b|original\\s+equipment\\s+manufacturer"
 },
 {
  "id": "turnover_bidder",
  "group": "turnover",
  "kind": "min_turnover",
  "title": "Average annual turnover of {amount} {unit}",
  "regex": "turnover[^.;]{0,120}?(?:rs\\.?|inr|₹)\\s*(?<amount>[\\d,]+(?:\\.\\d+)?)\\s*(?<unit>crores?|cr\\b|lakhs?|lacs?)?",
  "params": {
   "who": "bidder"
  },
  "catalogue": "C1",
  "examples": [
   "The bidder shall have a minimum average annual turnover of INR 50 Lakhs during the last 3 financial years."
  ]
 },
 {
  "id": "net_worth",
  "group": "net_worth",
  "kind": "net_worth",
  "title": "Net worth",
  "regex": "net[\\s-]*worth(?:[^.;]{0,80}?(?:rs\\.?|inr|₹)\\s*(?<amount>[\\d,]+(?:\\.\\d+)?)\\s*(?<unit>crores?|cr\\b|lakhs?|lacs?)?)?",
  "params": {},
  "catalogue": "C7",
  "examples": [
   "The bidder must have a positive net worth as per the latest audited balance sheet."
  ]
 },
 {
  "id": "experience_years",
  "group": "experience",
  "kind": "min_years",
  "title": "{years} years of experience",
  "regex": "(?<years>\\d{1,2})\\s*(?:\\(\\w+\\)\\s*)?(?:years?|yrs?)\\s+(?:of\\s+)?(?:\\w+\\s+){0,3}?experience",
  "params": {},
  "catalogue": "D1",
  "examples": [
   "Bidder should have 5 years of experience in supply of similar items."
  ]
 },
 {
  "id": "experience_years_2",
  "group": "experience",
  "kind": "min_years",
  "title": "{years} years of experience",
  "regex": "experience\\s+of\\s+(?:at\\s+least\\s+|minimum\\s+|min\\.?\\s+)?(?<years>\\d{1,2})\\s*(?:years?|yrs?)",
  "params": {},
  "catalogue": "D1",
  "examples": [
   "The firm must have experience of minimum 3 years in this field."
  ]
 },
 {
  "id": "docs_turnover",
  "group": "turnover",
  "kind": "covered",
  "title": "Turnover proof",
  "regex": "\\b(?:bidder|oem)\\s+(?:average\\s+)?(?:annual\\s+)?turn\\s*-?\\s*over\\b|turn\\s*-?\\s*over\\s+criteri\\w+|average\\s+annual\\s+(?:financial\\s+)?turn\\s*-?\\s*over|date\\s+of\\s+constitution",
  "params": {
   "rule": "RULE_TURNOVER_MATH"
  },
  "catalogue": "C1",
  "examples": [
   "Bidder Turnover",
   "OEM Annual Turnover",
   "Bidder Turn Over Criteria: the bidder's average turnover must be as given in the bid."
  ],
  "as": "min_turnover"
 },
 {
  "id": "docs_experience",
  "group": "experience",
  "kind": "covered",
  "title": "Experience and past performance proof",
  "regex": "experience\\s+criteri\\w+|past\\s+(?:project\\s+)?(?:performance|experience)|manufactured\\s+and\\s+supplied|executed\\s+(?:a\\s+)?projects?\\s+for\\s+supply|(?:single|two|three)\\s+orders?\\s+of\\s+at\\s+least|experience\\s+certificate",
  "params": {
   "rule": "RULE_PAST_WORK_ORDER"
  },
  "catalogue": "D1",
  "examples": [
   "Experience Criteria",
   "Past Performance",
   "An experience certificate for supplying the same item to any government buyer, with the order copy."
  ],
  "as": "min_years"
 },
 {
  "id": "iso",
  "group": "iso",
  "kind": "certificate",
  "title": "ISO {std} certificate",
  "regex": "\\bISO\\s*[-:/]?\\s*(?<std>9001|14001|45001|27001|13485|22000|50001|17025|20000)",
  "params": {
   "names": [
    "ISO {std}"
   ],
   "doc_types": [
    "iso"
   ],
   "number": "{std}"
  },
  "catalogue": "E4",
  "examples": [
   "Bidder must upload a valid ISO 14001 certificate.",
   "OEM shall be ISO 9001:2015 certified."
  ]
 },
 {
  "id": "bis",
  "group": "bis",
  "kind": "certificate",
  "title": "BIS licence",
  "regex": "\\bBIS\\b[^.;]{0,40}?(?:licen[cs]e|certificat|mark|registration)|\\bISI\\s+mark|\\bIS\\s*[:-]?\\s*\\d{3,5}\\b",
  "params": {
   "names": [
    "BIS",
    "ISI"
   ],
   "doc_types": [
    "bis"
   ]
  },
  "catalogue": "E2",
  "examples": [
   "The product shall carry ISI mark and a valid BIS licence must be uploaded."
  ]
 },
 {
  "id": "nabl",
  "group": "nabl",
  "kind": "certificate",
  "title": "NABL accreditation or test report",
  "regex": "\\bNABL\\b",
  "params": {
   "names": [
    "NABL"
   ],
   "doc_types": [
    "nabl"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Test report from a NABL accredited lab shall be submitted."
  ]
 },
 {
  "id": "ce_mark",
  "group": "ce_mark",
  "kind": "certificate",
  "title": "CE certificate",
  "regex": "\\bCE\\s+(?:mark|certif)",
  "params": {
   "names": [
    "CE"
   ],
   "doc_types": [
    "ce_mark"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "The equipment must have CE certification."
  ]
 },
 {
  "id": "bee",
  "group": "bee",
  "kind": "certificate",
  "title": "BEE star rating",
  "regex": "\\bBEE\\b|\\bstar\\s+rating",
  "params": {
   "names": [
    "BEE",
    "star"
   ],
   "doc_types": [
    "bee"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Air conditioners must have a BEE 5 star rating."
  ]
 },
 {
  "id": "rohs",
  "group": "rohs",
  "kind": "certificate",
  "title": "RoHS compliance",
  "regex": "\\bRoHS\\b",
  "params": {
   "names": [
    "RoHS"
   ],
   "doc_types": [
    "rohs"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Product shall be RoHS compliant and certificate to be attached."
  ]
 },
 {
  "id": "type_test",
  "group": "type_test",
  "kind": "document",
  "title": "Type test report",
  "regex": "type\\s+test(?:ing)?\\s+(?:report|certificate)",
  "params": {
   "names": [
    "type test"
   ],
   "doc_types": [
    "type_test"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Type test report from CPRI must be uploaded."
  ]
 },
 {
  "id": "drug_licence",
  "group": "drug_licence",
  "kind": "document",
  "title": "Drug licence",
  "regex": "\\bdrug\\s+licen[cs]e|\\bCDSCO\\b",
  "params": {
   "names": [
    "drug licence",
    "CDSCO"
   ],
   "doc_types": [
    "drug_licence"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Valid drug licence is mandatory."
  ]
 },
 {
  "id": "fssai",
  "group": "fssai",
  "kind": "document",
  "title": "FSSAI licence",
  "regex": "\\bFSSAI\\b",
  "params": {
   "names": [
    "FSSAI"
   ],
   "doc_types": [
    "fssai"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Bidder must hold a valid FSSAI licence."
  ]
 },
 {
  "id": "pollution",
  "group": "pollution",
  "kind": "document",
  "title": "Pollution control board consent",
  "regex": "pollution\\s+control\\s+board|\\b[CS]PCB\\b|consent\\s+to\\s+operate",
  "params": {
   "names": [
    "pollution",
    "PCB",
    "consent to operate"
   ],
   "doc_types": [
    "pollution"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Consent to operate from the State Pollution Control Board shall be submitted."
  ]
 },
 {
  "id": "epf_esic",
  "group": "epf_esic",
  "kind": "document",
  "title": "EPF and ESIC registration",
  "regex": "\\b(?:EPFO?|ESIC?)\\b|provident\\s+fund",
  "params": {
   "names": [
    "EPF",
    "ESIC",
    "provident fund"
   ],
   "doc_types": [
    "epf_esic"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Bidder must have valid EPF and ESIC registration."
  ]
 },
 {
  "id": "labour_licence",
  "group": "labour_licence",
  "kind": "document",
  "title": "Labour licence",
  "regex": "labou?r\\s+licen[cs]e",
  "params": {
   "names": [
    "labour licence",
    "labor license"
   ],
   "doc_types": [
    "labour_licence"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "The contractor shall possess a valid labour licence."
  ]
 },
 {
  "id": "psara",
  "group": "psara",
  "kind": "document",
  "title": "PSARA licence",
  "regex": "\\bPSARA\\b|private\\s+security\\s+agenc",
  "params": {
   "names": [
    "PSARA"
   ],
   "doc_types": [
    "psara"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Security agency must have a PSARA licence for the state."
  ]
 },
 {
  "id": "trade_licence",
  "group": "trade_licence",
  "kind": "document",
  "title": "Trade licence",
  "regex": "trade\\s+licen[cs]e|shops?\\s+(?:and|&)\\s+establishments?",
  "params": {
   "names": [
    "trade licence",
    "shop and establishment"
   ],
   "doc_types": [
    "trade_licence"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Copy of trade licence to be uploaded."
  ]
 },
 {
  "id": "factory_licence",
  "group": "factory_licence",
  "kind": "document",
  "title": "Factory licence",
  "regex": "factory\\s+licen[cs]e",
  "params": {
   "names": [
    "factory licence"
   ],
   "doc_types": [
    "factory_licence"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Manufacturer must furnish a factory licence."
  ]
 },
 {
  "id": "balance_sheet",
  "group": "balance_sheet",
  "kind": "document",
  "title": "Audited balance sheets",
  "regex": "audited\\s+(?:balance\\s+sheets?|financial\\s+statements?|accounts)",
  "params": {
   "names": [
    "balance sheet",
    "audited"
   ],
   "doc_types": [
    "balance_sheet"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Audited balance sheets of the last three years are to be submitted."
  ]
 },
 {
  "id": "itr",
  "group": "itr",
  "kind": "document",
  "title": "Income tax returns",
  "regex": "income\\s+tax\\s+returns?|\\bITRs?\\b",
  "params": {
   "names": [
    "ITR",
    "income tax return"
   ],
   "doc_types": [
    "itr"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Copies of ITR for the last 3 years must be uploaded."
  ]
 },
 {
  "id": "oem_authorisation",
  "group": "oem_authorisation",
  "kind": "covered",
  "title": "OEM authorisation",
  "regex": "(?:OEM|manufacturer'?s?)\\s+authori[sz]ation|\\bMAF\\b|authori[sz]ation\\s+(?:form|letter|certificate)|authori[sz]ed\\s+(?:dealers?|distributors?|agents?|resellers?|sellers?\\s+of\\s+(?:the\\s+)?OEM)|OEM\\s+or\\s+(?:its|their)\\s+authori[sz]ed|(?:only|solely)\\s+(?:by\\s+)?(?:the\\s+)?(?:OEMs?|original\\s+equipment\\s+manufacturers?)\\b",
  "params": {
   "rule": "RULE_OEM_AUTHORISATION",
   "manufacturer_ok": true
  },
  "catalogue": "F1",
  "examples": [
   "Resellers must upload the OEM authorisation certificate."
  ],
  "as": "document"
 },
 {
  "id": "pan_gst",
  "group": "pan_gst",
  "kind": "covered",
  "title": "PAN and GST copies",
  "regex": "\\b(?:PAN|GSTIN|GST)\\s+(?:card|certificate|registration|copy|number)",
  "params": {
   "rule": "RULE_IDENTITY_PAN_GST"
  },
  "catalogue": "A3",
  "examples": [
   "Copy of PAN card and GST registration certificate."
  ],
  "as": "document"
 },
 {
  "id": "udyam",
  "group": "udyam",
  "kind": "covered",
  "title": "Udyam certificate",
  "regex": "\\b(?:Udyam|UAM|NSIC)\\b|\\bMSME\\s+(?:registration|certificate)",
  "params": {
   "rule": "RULE_UDYAM_NIC"
  },
  "catalogue": "A5",
  "examples": [
   "MSE bidders shall upload the Udyam registration certificate."
  ],
  "as": "document"
 },
 {
  "id": "ca_cert",
  "group": "ca_cert",
  "kind": "covered",
  "title": "CA certificate",
  "regex": "(?:chartered\\s+accountant|\\bCA\\b)'?s?\\s+certificate|\\bUDIN\\b",
  "params": {
   "rule": "RULE_CA_UDIN"
  },
  "catalogue": "C5",
  "examples": [
   "Turnover must be certified by a Chartered Accountant certificate with UDIN."
  ],
  "as": "document"
 },
 {
  "id": "completion_certs",
  "group": "completion_certs",
  "kind": "covered",
  "title": "Completion or performance certificates",
  "regex": "(?:completion|performance|satisfactory\\s+performance)\\s+certificates?",
  "params": {
   "rule": "RULE_PAST_WORK_ORDER"
  },
  "catalogue": "D3",
  "examples": [
   "Completion certificates from the clients must be attached."
  ],
  "as": "document"
 },
 {
  "id": "make_in_india",
  "group": "make_in_india",
  "kind": "covered",
  "title": "Make in India declaration",
  "regex": "make\\s+in\\s+india|local\\s+content|\\bclass[-\\s]?I\\b|country\\s+of\\s+origin|\\bMII\\b",
  "params": {
   "rule": "RULE_MAKE_IN_INDIA"
  },
  "catalogue": "G1",
  "examples": [
   "Bidder must declare local content as per the Make in India order."
  ],
  "as": "declaration"
 },
 {
  "id": "mse_terms",
  "group": "mse_terms",
  "kind": "covered",
  "title": "MSE exemption terms",
  "regex": "\\b(?:MSEs?|start-?ups?)\\b[^.;]{0,80}?\\b(?:exempt\\w*|relax\\w*|preference)|\\b(?:exempt\\w*|relax\\w*|preference)\\b[^.;]{0,80}?\\b(?:MSEs?|start-?ups?)\\b",
  "params": {
   "rule": "RULE_ATC_FIELD_CONFLICTS"
  },
  "catalogue": "I2",
  "examples": [
   "No exemption from turnover is given to MSEs for this bid."
  ],
  "as": "document"
 },
 {
  "id": "integrity_pact",
  "group": "declaration",
  "kind": "declaration",
  "title": "Integrity pact",
  "regex": "integrity\\s+pact",
  "params": {
   "names": [
    "integrity pact"
   ]
  },
  "catalogue": "H3",
  "examples": [
   "Bidders shall sign the integrity pact attached with the bid."
  ]
 },
 {
  "id": "non_debarment",
  "group": "declaration",
  "kind": "declaration",
  "title": "Non-debarment / non-blacklisting declaration",
  "regex": "black[-\\s]?list\\w*|debar\\w*",
  "params": {
   "names": [
    "blacklist",
    "debar"
   ]
  },
  "catalogue": "H2",
  "examples": [
   "An undertaking that the firm is not blacklisted by any government department must be submitted."
  ]
 },
 {
  "id": "land_border",
  "group": "declaration",
  "kind": "declaration",
  "title": "Land-border declaration",
  "regex": "land\\s+border|bordering\\s+countr\\w*|GFR\\s*144",
  "params": {
   "names": [
    "land border"
   ]
  },
  "catalogue": "G5",
  "examples": [
   "Certificate regarding compliance with the land border clause (GFR 144 xi) is required."
  ]
 },
 {
  "id": "financial_standing",
  "group": "declaration",
  "kind": "declaration",
  "title": "Financial-standing undertaking (not bankrupt or in liquidation)",
  "regex": "liquidation|court\\s+receivership|bankrupt\\w*|insolven\\w*",
  "params": {
   "names": [
    "financial standing",
    "liquidation",
    "bankrupt"
   ]
  },
  "catalogue": "H5",
  "examples": [
   "The bidder must not be in liquidation or bankrupt, and shall upload an undertaking saying so."
  ]
 },
 {
  "id": "malicious_code",
  "group": "declaration",
  "kind": "declaration",
  "title": "Malicious-code certificate",
  "regex": "malicious\\s+(?:code|certificate)|embedded\\s+malicious",
  "params": {
   "names": [
    "malicious code"
   ]
  },
  "catalogue": "H1",
  "examples": [
   "The seller shall upload a certificate that the hardware and software carry no malicious code."
  ]
 },
 {
  "id": "bid_securing",
  "group": "declaration",
  "kind": "declaration",
  "title": "Bid securing declaration",
  "regex": "bid\\s+secur\\w+\\s+declaration|bid\\s+security\\s+declaration",
  "params": {
   "names": [
    "bid securing",
    "bid security declaration"
   ]
  },
  "catalogue": "B8",
  "examples": [
   "Bidders have to sign a bid securing declaration accepting suspension if they withdraw their bid."
  ]
 },
 {
  "id": "declaration",
  "group": "declaration",
  "kind": "declaration",
  "title": "Declaration or undertaking",
  "regex": "\\b(?:undertaking|self[-\\s]?declaration|declaration|affidavit|self[-\\s]?certificat\\w*)\\b",
  "params": {
   "names": []
  },
  "catalogue": "H1",
  "examples": [
   "Bidder shall submit an undertaking on its letterhead that it will supply genuine spares."
  ]
 },
 {
  "id": "local_office",
  "group": "location",
  "kind": "location",
  "title": "Office or service centre in a named place",
  "regex": "(?:service\\s+(?:centre|center)|\\boffice\\b|\\bbranch\\b|workshop|warehouse|depot|service\\s+facility)[^.;]{0,80}?\\b(?:in|at|within)\\b",
  "params": {},
  "catalogue": "I6",
  "examples": [
   "The bidder must have a service centre in Karnataka."
  ]
 },
 {
  "id": "past_govt_buyers",
  "group": "past_buyers",
  "kind": "past_buyers",
  "title": "Supplies to {count} government buyers",
  "regex": "(?:supplied|executed|completed|supply)[^.;]{0,80}?(?:at\\s+least|minimum|min\\.?)?\\s*(?<count>\\d{1,2}|one|two|three|four|five|six)\\s+(?:different\\s+)?(?:central\\s+|state\\s+)?(?:government|govt\\.?|PSUs?|public\\s+sector)",
  "params": {},
  "catalogue": "D4",
  "examples": [
   "The bidder should have supplied similar items to at least three government departments."
  ]
 },
 {
  "id": "warranty",
  "group": "warranty",
  "kind": "seller_confirm",
  "title": "Warranty of {n} {unit}",
  "regex": "warranty[^.;]{0,60}?(?<n>\\d{1,2})\\s*(?<unit>years?|months?)",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Comprehensive onsite warranty of 3 years is required."
  ]
 },
 {
  "id": "delivery",
  "group": "delivery",
  "kind": "seller_confirm",
  "title": "Delivery within {n} days",
  "regex": "deliver(?:y|ed)[^.;]{0,60}?within\\s+(?<n>\\d{1,3})\\s*days",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Delivery must be completed within 30 days of the order."
  ]
 },
 {
  "id": "installation",
  "group": "installation",
  "kind": "seller_confirm",
  "title": "Installation and commissioning",
  "regex": "install\\w*[^.;]{0,40}?commission\\w*",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Installation and commissioning shall be done by the seller at site."
  ]
 },
 {
  "id": "samples",
  "group": "samples",
  "kind": "seller_confirm",
  "title": "Samples",
  "regex": "\\bsamples?\\b[^.;]{0,60}?(?:submit\\w*|send|provid\\w*|deliver\\w*)|(?:submit\\w*|send|provid\\w*)[^.;]{0,30}?\\bsamples?\\b",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Samples shall be submitted within 7 days of bid opening."
  ]
 },
 {
  "id": "site_visit",
  "group": "site_visit",
  "kind": "seller_confirm",
  "title": "Site visit or demonstration",
  "regex": "\\bsite\\s+visit|pre[-\\s]?bid\\s+meeting|\\bdemonstration\\b|\\bdemo\\b",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Bidders must attend a demonstration of the product if called."
  ]
 },
 {
  "id": "training",
  "group": "training",
  "kind": "seller_confirm",
  "title": "Training",
  "regex": "\\btraining\\b",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Training of staff shall be provided free of cost."
  ]
 },
 {
  "id": "amc",
  "group": "amc",
  "kind": "seller_confirm",
  "title": "AMC or CMC",
  "regex": "\\b(?:AMC|CMC)\\b|annual\\s+maintenance",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "CMC for 5 years after warranty must be quoted."
  ]
 },
 {
  "id": "datasheet",
  "group": "datasheet",
  "kind": "seller_confirm",
  "title": "Datasheet or brochure",
  "regex": "data\\s*-?\\s*sheets?|brochures?|technical\\s+literature|technical\\s+leaflet",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Original OEM datasheet and brochure shall be uploaded."
  ]
 },
 {
  "id": "performance_security",
  "group": "performance_security",
  "kind": "seller_confirm",
  "title": "Performance security of {pct}%",
  "regex": "(?:e-?PBG|performance\\s+(?:bank\\s+)?(?:guarantee|security))[^.;]{0,60}?(?<pct>\\d{1,2}(?:\\.\\d+)?)\\s*%",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Performance security of 5% of the order value is required."
  ]
 },
 {
  "id": "bunch_oem",
  "group": "bunch",
  "kind": "covered",
  "title": "Bunch bid: the primary product's OEM must meet the turnover rule",
  "regex": "bunch\\s+bids?",
  "params": {
   "rule": "RULE_TURNOVER_MATH"
  },
  "catalogue": "C3",
  "examples": [
   "For bunch bids, the OEM of the main product with the highest value has to meet this turnover rule."
  ],
  "as": "min_turnover",
  "require": "\\bOEM\\b"
 },
 {
  "id": "bunch",
  "group": "bunch",
  "kind": "covered",
  "title": "Bunch bid: the primary product must meet the experience rule",
  "regex": "bunch\\s+bids?",
  "params": {
   "rule": "RULE_PAST_WORK_ORDER"
  },
  "catalogue": "D4",
  "examples": [
   "In a bunch bid the highest-value primary product should satisfy this criterion."
  ],
  "as": "min_years"
 },
 {
  "id": "experience_proof",
  "group": "experience_proof",
  "kind": "document",
  "title": "Proof of past supplies (order copies, execution certificates)",
  "regex": "valid\\s+proof|execution\\s+certificate|(?:contract|purchase\\s+order|order)\\s+copy\\s+along\\s+with|copies\\s+of\\s+(?:the\\s+)?relevant\\s+contracts|in\\s+support\\s+of\\s+(?:contract|order)\\s+execution|value\\s+of\\s+each\\s+purchase\\s+order|previous\\s+purchase\\s+orders?",
  "params": {
   "names": [
    "work order",
    "purchase order",
    "completion",
    "execution"
   ],
   "doc_types": [
    "work_order",
    "completion_certificate"
   ]
  },
  "catalogue": "D3",
  "examples": [
   "Copies of the relevant contracts must be uploaded to show supplies in each year.",
   "An execution certificate from the client stating the order value is accepted as proof."
  ]
 },
 {
  "id": "past_orders_govt",
  "group": "past_buyers",
  "kind": "past_buyers",
  "title": "Supplies to {count} government buyers",
  "regex": "(?<count>\\d{1,2}|one|two|three|four|five)\\s+(?:previous\\s+)?(?:purchase\\s+|supply\\s+|work\\s+)?orders?\\b[^.;]{0,90}?(?:IITs?|NITs?|CFTIs?|government|govt|PSUs?|central|state)",
  "params": {},
  "catalogue": "D4",
  "examples": [
   "Submit at least two orders for the quoted item placed by any IIT, NIT or other government body."
  ]
 },
 {
  "id": "epr",
  "group": "epr",
  "kind": "certificate",
  "title": "EPR registration (e-waste rules)",
  "regex": "\\bEPR\\b|extended\\s+producer",
  "params": {
   "names": [
    "EPR",
    "extended producer"
   ],
   "doc_types": [
    "epr"
   ]
  },
  "catalogue": "E4",
  "examples": [
   "Every OEM shall hold a valid EPR registration under the e-waste rules."
  ]
 },
 {
  "id": "escalation_matrix",
  "group": "escalation_matrix",
  "kind": "document",
  "title": "Escalation matrix for service support",
  "regex": "escalation\\s+matrix",
  "params": {
   "names": [
    "escalation matrix"
   ]
  },
  "catalogue": "F3",
  "examples": [
   "The bidder must provide an escalation matrix of phone numbers for service."
  ]
 },
 {
  "id": "all_documents",
  "group": "all_documents",
  "kind": "seller_confirm",
  "title": "Upload every certificate and document the bid, ATC and corrigenda ask for",
  "regex": "(?:liable\\s+to\\s+be\\s+rejected|rejected)\\s+if\\s+(?:they|the\\s+bidders?)\\s+(?:don'?t|do\\s+not|fail\\s+to)\\s+upload|certificates?\\s*/\\s*documents?\\s+sought",
  "params": {},
  "catalogue": "J1",
  "examples": [
   "An offer may be rejected if they do not upload any of the certificates / documents sought in the bid."
  ]
 },
 {
  "id": "service_presence",
  "group": "location",
  "kind": "location",
  "title": "Service centre or service support presence",
  "regex": "service\\s+(?:cent(?:re|er)s?|group|support\\s+cent(?:re|er)|network)|after[-\\s]sales?\\s+service|registered\\s+office\\s+in\\s+India",
  "params": {},
  "catalogue": "I6",
  "examples": [
   "Details of service centres near the consignee have to be uploaded with the bid.",
   "An OEM selling imported goods should have a registered office in India for after sales service."
  ]
 },
 {
  "id": "attached_document",
  "group": "attached_document",
  "kind": "seller_confirm",
  "title": "Read the buyer's attached document (ATC, scope of work or specification)",
  "regex": "buyer\\s+uploaded\\s+ATC|uploaded\\s+ATC\\s+document|\\bBuyer\\s*ATC\\b|attached\\s+(?:tender\\s+)?document|uploaded\\s+document\\s+only\\s+contains|part\\s+and\\s+parcel|\\.pdf\\b|view\\s+(?:scope\\s+of\\s+work|details|TED|specification)|(?:bidding|tender)\\s+documents?\\s+uploaded",
  "params": {},
  "catalogue": "I4",
  "examples": [
   "Buyer uploaded ATC document: click here to view the file.",
   "All terms in the attached tender document form part and parcel of this bid."
  ]
 },
 {
  "id": "option_clause",
  "group": "option_clause",
  "kind": "seller_confirm",
  "title": "Option clause: the buyer may change the quantity or duration",
  "regex": "option\\s+clause|increase\\s+or\\s+decrease\\s+the\\s+(?:contract\\s+)?quantity|(?:increased|revised|original)\\s+quantity|additional\\s+delivery\\s+time|delivery\\s+period\\s+of\\s+(?:the\\s+)?quantity|bound\\s+to\\s+accept\\s+the\\s+(?:orders?|revised)|must\\s+comply\\s+with\\s+these\\s+terms|contract\\s+quantity\\s+or\\s+contract\\s+duration|original\\s+delivery\\s+period|increase\\s+the\\s+(?:ordered|contract)\\s+quantity",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The purchaser may raise or cut the ordered quantity by up to 25 percent of the bid quantity under the option clause.",
   "Bidders are bound to accept the revised quantity or duration."
  ]
 },
 {
  "id": "assignment",
  "group": "assignment",
  "kind": "seller_confirm",
  "title": "No assignment or sub-contracting without the buyer's consent",
  "regex": "\\b(?:assign|sub-?\\s*contract)\\w*\\b[^.;]{0,60}?(?:contract|consent)|jointly\\s+and\\s+severally",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The seller shall not sub-contract the work without the buyer's prior written consent."
  ]
 },
 {
  "id": "termination",
  "group": "termination",
  "kind": "seller_confirm",
  "title": "Grounds on which the buyer may terminate",
  "regex": "terminat\\w+(?:\\s+of)?\\s+(?:the\\s+)?contract|fails?\\s+to\\s+comply\\s+with\\s+any\\s+material\\s+term|inability\\s+to\\s+deliver|fails?\\s+to\\s+deliver",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The buyer may terminate the contract if the seller fails to deliver within the delivery period."
  ]
 },
 {
  "id": "invoice",
  "group": "invoice",
  "kind": "seller_confirm",
  "title": "Invoice in the consignee's name and GSTIN, with GST proof",
  "regex": "invoice[^.;]{0,80}?(?:consignee|GSTIN)|GST\\s+invoice|screenshot\\s+of\\s+(?:the\\s+)?GST|GST\\s+portal",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The supplier shall raise the invoice in the consignee's name with the consignee's GSTIN."
  ]
 },
 {
  "id": "obsolescence",
  "group": "obsolescence",
  "kind": "seller_confirm",
  "title": "Product not obsolete, with residual market life",
  "regex": "obsolete|end[-\\s]of[-\\s]life|residual\\s+market\\s+life",
  "params": {},
  "catalogue": "F4",
  "examples": [
   "Quote only products that are not obsolete and have at least two years of market life left."
  ]
 },
 {
  "id": "spec_compliance",
  "group": "spec_compliance",
  "kind": "seller_confirm",
  "title": "Offered product meets the technical specification",
  "regex": "specification\\s+parameters|(?:additional\\s+)?technical\\s+specifications?|specifications?\\s+document|mandatory\\s+compliance|revised\\s+specifications?|as\\s+per\\s+(?:the\\s+)?specifications?|mismatch\\s+of\\s+technical\\s+parameters|reproduction\\s+of\\s+(?:the\\s+)?asked\\s+specification",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Bidders must also meet the additional specification parameters listed above.",
   "Any unexplained mismatch of technical parameters makes the bid liable for rejection."
  ]
 },
 {
  "id": "make_model",
  "group": "make_model",
  "kind": "seller_confirm",
  "title": "Name the make and model offered",
  "regex": "make\\s*(?:&|and)\\s*model",
  "params": {},
  "catalogue": "F4",
  "examples": [
   "Bidders should state the make and model of the item offered."
  ]
 },
 {
  "id": "one_bid",
  "group": "one_bid",
  "kind": "seller_confirm",
  "title": "Only one bid per bidder",
  "regex": "only\\s+one\\s+bid|more\\s+than\\s+one\\s+bid",
  "params": {},
  "catalogue": "H4",
  "examples": [
   "A firm may submit only one bid, alone or as a partner in a joint venture."
  ]
 },
 {
  "id": "toll_free",
  "group": "toll_free",
  "kind": "seller_confirm",
  "title": "Dedicated or toll-free service phone line",
  "regex": "toll[-\\s]?free|dedicated\\s+(?:/\\s*)?(?:toll\\s+free\\s+)?telephone|contact\\s+person\\s+with\\s+telephone",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The bidder or OEM must have a dedicated toll-free number for service support."
  ]
 },
 {
  "id": "payment_terms",
  "group": "payment_terms",
  "kind": "seller_confirm",
  "title": "Payment terms and the papers needed for payment",
  "regex": "\\bpayments?\\b[^.;]{0,60}?(?:released|made|shall\\s+be|will\\s+be|after|within|subject\\s+to)|%\\s*payment|claim\\s+payment|for\\s+payment\\b",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Payment will be released only after the performance bank guarantee is submitted."
  ]
 },
 {
  "id": "emd_terms",
  "group": "emd_terms",
  "kind": "seller_confirm",
  "title": "EMD: amount, form or exemption terms",
  "regex": "\\bEMD\\b|earnest\\s+money|bid\\s+security\\b",
  "params": {},
  "catalogue": "B5",
  "examples": [
   "Bidders may pay the EMD by demand draft and must upload a scan of it with the bid."
  ]
 },
 {
  "id": "security_terms",
  "group": "security_terms",
  "kind": "seller_confirm",
  "title": "Performance security: form, amount and delivery of the original",
  "regex": "performance\\s+(?:bank\\s+)?(?:security|guarantee)|\\be?-?PBG\\b|\\bFDRs?\\b|fixed\\s+deposit|demand\\s+draft|\\bDD\\b|banker'?s\\s+cheque|security\\s+deposit|pledgee",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The successful bidder may give the performance security as a fixed deposit receipt pledged to the buyer."
  ]
 },
 {
  "id": "inspection",
  "group": "inspection",
  "kind": "seller_confirm",
  "title": "Inspection, testing and acceptance",
  "regex": "\\binspect\\w*|\\btest(?:s|ed|ing)?\\b[^.;]{0,40}?(?:goods|equipment|material|items?|lab)|acceptance\\s+(?:test|certificate|criteria)|test\\s+certificate|buyer'?s\\s+lab",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The buyer may inspect and test the goods to confirm they conform to the contract."
  ]
 },
 {
  "id": "packing",
  "group": "packing",
  "kind": "seller_confirm",
  "title": "Packing and marking",
  "regex": "\\bpack(?:ing|ed|age|ages)\\b|\\bmarking\\b",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Packing of the goods shall keep them from damage in transit."
  ]
 },
 {
  "id": "insurance",
  "group": "insurance",
  "kind": "seller_confirm",
  "title": "Insurance of the goods",
  "regex": "\\binsur\\w+",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The supplier shall insure the goods until they reach the consignee."
  ]
 },
 {
  "id": "ld_penalty",
  "group": "ld_penalty",
  "kind": "seller_confirm",
  "title": "Liquidated damages or penalty",
  "regex": "liquidated\\s+damages?|\\bLD\\b|penalt\\w+",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "A penalty of half a percent of the unit price applies for each week of delay."
  ]
 },
 {
  "id": "taxes",
  "group": "taxes",
  "kind": "seller_confirm",
  "title": "Prices, GST and taxes",
  "regex": "\\bGST\\b|\\btaxes\\b|\\bduties\\b|all[-\\s]inclusive|octroi|levies",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Bidders should check the applicable GST themselves before quoting."
  ]
 },
 {
  "id": "scope_of_supply",
  "group": "scope_of_supply",
  "kind": "seller_confirm",
  "title": "Scope of supply and what the price must include",
  "regex": "scope\\s+of\\s+supply|bid\\s+price\\s+to\\s+include|all\\s+cost\\s+components|prices?\\s+should\\s+be\\s+quoted|quote\\s+(?:their\\s+)?all[-\\s]inclusive|itemi[sz]e\\s+all\\s+cost|essential\\s+accessories",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The bid price must include all cost components: supply, installation and training."
  ]
 },
 {
  "id": "wages",
  "group": "wages",
  "kind": "seller_confirm",
  "title": "Wages, bonus and statutory dues of deployed staff",
  "regex": "minimum\\s+wages?|salar(?:y|ies)|\\bwages?\\b|\\bbonus\\b",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The service provider must pay the staff's wages first and then claim payment from the buyer."
  ]
 },
 {
  "id": "statutory",
  "group": "statutory",
  "kind": "seller_confirm",
  "title": "Statutory requirements and clearances",
  "regex": "statutory\\s+(?:requirements?|clearances?|documents?|compliance|deductions?)|mandatory\\s*/\\s*statutory",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "OEMs must comply with every statutory requirement notified by the Government."
  ]
 },
 {
  "id": "product_verification",
  "group": "product_verification",
  "kind": "seller_confirm",
  "title": "Product, OS and serial number verifiable",
  "regex": "genuine\\s+operating\\s+systems?|digital\\s+key|serial\\s+number|windows\\s+(?:OS|operating|hardware\\s+compatibility)|OEM\\s+website|website\\s+link|factory[-\\s]approved\\s+configuration|altering\\s+the\\s+configuration",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The OEM shall share a website link where the buyer can check the model by its serial number."
  ]
 },
 {
  "id": "delivery_general",
  "group": "delivery",
  "kind": "seller_confirm",
  "title": "Delivery place, period and conditions",
  "regex": "\\bdeliver(?:y|ed|ies)?\\b",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "Delivery shall be made at the central store of the institute."
  ]
 },
 {
  "id": "warranty_general",
  "group": "warranty",
  "kind": "seller_confirm",
  "title": "Warranty and repairs in the warranty period",
  "regex": "warranty|guarantee\\s+period|rectification\\s+of\\s+(?:goods|defects)|break\\s*-?\\s*downs?",
  "params": {},
  "catalogue": "F3",
  "examples": [
   "The seller should guarantee repair of the goods if they break down in the warranty period."
  ]
 }
];

export const ATC_BOILERPLATE: AtcBoilerplateEntry[] = [
 {
  "id": "heading",
  "note": "One or more of GeM's section headings, with page markers and stray letters, and nothing else",
  "regex": "(?=.*[A-Za-z]{3})(?:[^A-Za-z]|\\b[A-Za-z]\\b)*(?:(?:buyer\\s+added(?:\\s+bid\\s+specific)?(?:\\s+additional)?(?:\\s+(?:terms\\s+(?:and|&)\\s+conditions?|atc|scope\\s+of\\s+work))?|buyer\\s+added\\s+text\\s+based\\s+atc\\s+clauses|buyer\\s+uploaded\\s+atc\\s+document|text\\s+based\\s+atc\\s+clauses|bid\\s+specific\\s+(?:additional\\s+)?(?:terms\\s+(?:and|&)\\s+conditions?|atc)|terms\\s+(?:and|&)\\s+conditions?(?:\\s*\\(as\\s+per\\s+gem\\))?|additional\\s+terms\\s+(?:and|&)\\s+conditions?|scope\\s+of\\s+work|document\\s+title|description|applicable|i\\.?\\s*r\\.?\\s*o|s\\.?\\s*n\\s*o|for\\s+buyers)(?:[^A-Za-z]|\\b[A-Za-z]\\b)*)*(?:(?:generic|warranty|turnover|certificates?|payment|packing|operating\\s+system|settlement\\s+of\\s+disputes|forms\\s+of\\s+emd\\s+and\\s+pbg|purchase\\s+preference(?:\\s*\\(centre\\))?|past\\s+project\\s+experience|service\\s+support|clarification|important\\s+note)(?:[^A-Za-z]|\\b[A-Za-z]\\b)*)?",
  "examples": [
   "Buyer Added Bid Specific Terms and Conditions",
   "Generic",
   "Warranty 8 / 13",
   "Buyer Added text based ATC clauses",
   "Document Title Description Applicable i.r.o",
   "Buyer Added Bid Specific ATC Buyer Added text based ATC clauses"
  ],
  "whole": true
 },
 {
  "id": "fragment",
  "note": "A stray fragment with no word of three letters or more",
  "regex": "(?:[^A-Za-z]|\\b[A-Za-z]{1,2}\\b)*",
  "examples": [
   "A fi 2 / 6",
   "; ; I I f f",
   "ii"
  ],
  "whole": true
 },
 {
  "id": "file_link",
  "note": "A bare link to a file the clause before it named",
  "regex": "click\\s+here\\s+to\\s+view\\s+the\\s+file\\W*",
  "examples": [
   "Click here to view the file"
  ],
  "whole": true
 },
 {
  "id": "org_note",
  "note": "A fragment of a note on which organisations count",
  "regex": "(?:note\\s*:?\\s*\\**\\s*any\\s+organi[sz]ation\\s+includes.*|organi[sz]ations?\\s*/\\s*PSUs\\W*)",
  "examples": [
   "Organisations/PSUs",
   "Note: * Any organisation includes a private entity along with Govt"
  ],
  "whole": true
 },
 {
  "id": "corrigendum_heading",
  "note": "The corrigendum's own heading",
  "regex": "given\\s+in\\s+the\\s+bid\\s+document\\s+or\\s+any\\s+previous\\s+corrigendum|prospective\\s+bidders\\s+are\\s+advised\\s+to\\s+bid\\s+as\\s+per",
  "examples": [
   "These replace the buyer added terms given in the bid document or any previous corrigendum",
   "Prospective bidders are advised to bid as per the following terms"
  ]
 },
 {
  "id": "buyer_checks_datasheet",
  "note": "The buyer's own step",
  "regex": "buyers?\\s+can\\s+match\\s+and\\s+verify",
  "examples": [
   "Buyers can match and verify the datasheet against the offered specification."
  ]
 },
 {
  "id": "scope_generalised",
  "note": "The buyer's certificate that its scope is not restrictive",
  "regex": "buyer\\s+has\\s+certified\\s+that\\s+these\\s+additional\\s+scope",
  "examples": [
   "Buyer has certified that these additional scope and drawings are generalised."
  ]
 },
 {
  "id": "buyer_rights",
  "note": "The buyer's right to cancel or decide",
  "regex": "reserves?\\s+the\\s+right\\s+to\\s+(?:cancel|reject|accept|annul)|without\\s+assigning\\s+any\\s+reasons?|decision\\s+of\\s+.{0,60}?(?:shall|will)\\s+be\\s+(?:final|binding)|binding\\s+and\\s+final",
  "examples": [
   "The institute reserves the right to cancel the tender without assigning any reason.",
   "The decision of the Director shall be final."
  ]
 },
 {
  "id": "disputes",
  "note": "Dispute resolution machinery, for both parties",
  "regex": "\\b(?:arbitrat\\w*|disputes?|mediation|conciliat\\w*|jurisdiction)\\b|limitation\\s+of\\s+liability",
  "examples": [
   "Any dispute shall be settled by arbitration at the place the contract was issued.",
   "The limitation of liability in the GTC applies here."
  ]
 },
 {
  "id": "tender_authority",
  "note": "Who invites the tender",
  "regex": "tender\\s+inviting\\s+authority",
  "examples": [
   "Tender inviting authority: the Director of the institute invites this enquiry."
  ]
 },
 {
  "id": "not_applicable_note",
  "note": "A note that narrows the clause before it",
  "regex": "^\\(?\\s*not\\s+applicable\\s+in\\s+case\\s+of",
  "examples": [
   "(Not applicable in case of goods with on-site warranty)"
  ]
 },
 {
  "id": "equivalent_ok",
  "note": "Permission to quote an equivalent product",
  "regex": "can\\s+(?:ignore\\s+the\\s+make|quote\\s+for\\s+(?:substantially\\s+)?equivalent)|brand\\s+neutrality",
  "examples": [
   "Participating bidders can ignore the make or brand named anywhere in the bid.",
   "Bidders can quote for equivalent products."
  ]
 },
 {
  "id": "notes_to_buyers",
  "note": "GeM's advice to buyers and consignees: explicit advisory forms only, never when a seller is named",
  "regex": "\\b(?:buyers?|consignees?|purchasers?)(?:\\s*/\\s*consignees?)?\\s+(?:are|is)\\s+(?:advised|requested|not\\s+permitted)\\b|\\b(?:buyers?|consignees?)\\s+(?:should\\s+be\\s+vigilant|who\\s+receive)\\b|\\b(?:buyers?|consignees?|purchasers?)\\s+(?:may|can)\\s+(?:also\\s+)?(?:check|verify|inspect|match|refer|insist|opt)\\b",
  "examples": [
   "Buyers are advised to read the category notes before placing the order.",
   "The consignee may inspect the system before acceptance."
  ],
  "no_seller": true
 },
 {
  "id": "buyer_not_responsible",
  "note": "The buyer disclaims responsibility",
  "regex": "buyer\\s+will\\s+not\\s+(?:take|be)\\s+(?:any\\s+)?responsib",
  "examples": [
   "Buyer will not take any responsibility in this regard."
  ]
 },
 {
  "id": "quote_accordingly",
  "note": "A closing request with no new condition",
  "regex": "(?:please|requested\\s+to)\\s+quote\\s+accordingly",
  "examples": [
   "So please quote accordingly."
  ]
 },
 {
  "id": "financial_sanction",
  "note": "The buyer's own financial certificate",
  "regex": "sanction\\s+of\\s+the\\s+competent\\s+financial\\s+authority|funds\\s+are\\s+available|fully\\s+authori[sz]ed\\s+by\\s+the\\s+department",
  "examples": [
   "The expenditure has the sanction of the competent financial authority."
  ]
 },
 {
  "id": "stc_header",
  "note": "GeM category notes: version line and the model specification it follows",
  "regex": "special\\s+terms\\s+and\\s+conditions\\s*-?\\s*version|model\\s+technical\\s+specification",
  "examples": [
   "Special terms and conditions - Version 5 for this category",
   "The category follows the Model Technical Specification issued by the ministry."
  ]
 },
 {
  "id": "consignee_table",
  "note": "Consignee and quantity table",
  "regex": "consignee\\s*/?\\s*reporting\\s*/?\\s*officer|reporting\\s+officer\\s+and\\s+quantity",
  "examples": [
   "S.No. Consignee/Reporting Officer Address Quantity Delivery Days"
  ]
 },
 {
  "id": "customs_exemption",
  "note": "The buyer's customs-duty status",
  "regex": "registered\\s+with\\s+the\\s+department\\s+of\\s+scientific|custom\\s+duty\\s+exemption|\\bCDEC\\b",
  "examples": [
   "The institute is registered with the Department of Scientific and Industrial Research for customs duty exemption."
  ]
 },
 {
  "id": "mii_exemption_note",
  "note": "A note that non-local suppliers may take part",
  "regex": "small\\s+purchases\\s+of\\s+scientific\\s+equipment|non-local\\s+suppliers\\s+(?:can|may)\\s+also\\s+participate|participation\\s+by\\s+non-local\\s+suppliers",
  "examples": [
   "If applicable, non-local suppliers can also participate."
  ]
 },
 {
  "id": "security_release",
  "note": "How the buyer returns the security",
  "regex": "for\\s+release\\s+of\\s+(?:the\\s+)?security\\s+deposit",
  "examples": [
   "For release of the security deposit, the buyer will endorse the receipt back to the bidder."
  ]
 }
];
