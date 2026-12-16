export type Language = "en" | "kn" | "hi";

export type SellerType = "manufacturer" | "reseller";

export type DocType =
  | "udyam"
  | "pan"
  | "gst"
  | "ca_turnover"
  | "iso"
  | "bis"
  | "work_order";

export type RuleStatus = "PASS" | "FAIL_FATAL" | "VERIFY";

export type OverallVerdict = "GO" | "NO_GO" | "CONDITIONAL";

export interface CompanyProfile {
  id: string;
  legal_name: string;
  pan: string;
  gstin: string;
  udyam_number: string;
  seller_type: SellerType;
  nic_codes: string[];
  avg_turnover_lakhs: number;
  years_in_operation: number;
  preferred_lang: Language;
  signatory_name: string;
  signatory_designation: string;
  registered_address: string;
  phone: string;
  /** Local content % of the offered goods, used for the Make in India declaration class. */
  local_content_pct?: number;
}

export interface VaultDocument {
  id: string;
  doc_type: DocType;
  title: string;
  file_name: string;
  file_size_kb: number;
  issue_date: string; // YYYY-MM-DD
  expiry_date: string | null; // YYYY-MM-DD | null
  udin_number: string | null;
  verified_by_user: boolean;
  extracted_summary: string;
  work_order_value_lakhs?: number;
  extracted_pan?: string;
  extracted_gstin?: string;
  extracted_nic_codes?: string[];
  /** Average turnover read from a CA certificate, in lakhs. */
  turnover_lakhs?: number;
  /** Buyer named on a work order. */
  buyer_name?: string;
  /** Udyam: Micro / Small / Medium, and Manufacturing / Services / Trading, as read from the certificate. */
  enterprise_type?: string;
  major_activity?: string;
  /** Key of the real file in this browser's file store (IndexedDB). Absent for demo records. */
  file_id?: string;
  mime?: string;
  verified_on?: string; // YYYY-MM-DD
  /** Supabase Storage bucket + path + proxy URL + extracted text stored on Postgres. */
  storage_bucket?: string;
  storage_path?: string;
  storage_url?: string;
  extracted_text?: string;
}

/** Requirement values that could not be found in an uploaded bid PDF. Rules on them show VERIFY. */
export type TenderFieldKey =
  | "bid_end_date"
  | "bid_validity_days"
  | "min_turnover_lakhs"
  | "min_experience_years"
  | "min_single_work_order_lakhs"
  | "emd_amount_inr"
  | "mandatory_declarations"
  | "packet_sequence";

export type PacketItemSource = "generated" | "vault" | "manual";

export interface TenderClauseRef {
  source_page: number;
  clause_ref: string;
  quote: string;
  is_atc_override?: boolean;
}

export interface TenderSpec {
  id: string;
  gem_bid_number: string;
  title: string;
  buyer_name: string;
  buyer_location: string;
  pdf_url: string;
  total_pages: number;
  estimated_value_lakhs: number;
  emd_amount_inr: number;
  bid_end_date: string; // YYYY-MM-DD
  bid_validity_days: number;
  min_turnover_lakhs: number;
  mse_turnover_relaxation_pct: number;
  required_nic_codes: string[];
  oem_only_mse_emd: boolean;
  min_experience_years: number;
  min_single_work_order_lakhs: number;
  requires_iso_9001: boolean;
  /** The bid itself says the ISO certificate must stay valid through the offer validity. Missing = treated as printed. */
  iso_window_printed?: boolean;
  requires_udin: boolean;
  mandatory_declarations: string[];
  packet_sequence: {
    order: number;
    label: string;
    source_type: PacketItemSource;
    doc_type?: DocType;
    declaration_id?: string;
  }[];
  /** "sample" = hand-made demo tender; "pdf" = read from a PDF by tenderExtractor. */
  source?: "sample" | "pdf";
  file_name?: string;
  /** Key of the uploaded bid PDF in this browser's file store. */
  pdf_file_id?: string;
  unknown_fields?: TenderFieldKey[];
  /** GeM "MSE Exemption for Years of Experience and Turnover: Yes". */
  mse_exempt_turnover_experience?: boolean;
  max_packet_mb?: number;
  extraction_notes?: string[];
  /** Minimum average turnover asked of the OEM (GeM field "OEM Average Turnover"). */
  oem_min_turnover_lakhs?: number;
  /** Performance security after winning: % of order value (0 = not required) and months held. */
  epbg_pct?: number;
  epbg_months?: number;
  mse_purchase_preference?: { l1_plus_pct: number | null; max_qty_pct: number | null; page: number };
  mii_purchase_preference?: { l1_plus_pct: number | null; max_qty_pct: number | null; page: number };
  /** GeM's "Document required from seller" list. */
  docs_required?: string[];
  bid_type?: string;
  /** Past orders asked as % of the estimated bid value (one order / two / three), with its page. */
  past_order_pct?: { single: number; two: number | null; three: number | null; page: number };
  /** Where the packet order came from: the bid's own list, GeM's document list, or a standard order. */
  packet_order_source?: "bid" | "gem_list" | "standard";
  /** The date printed on the bid ("Dated: ..."), YYYY-MM-DD. */
  bid_date?: string;
  /** The bid shows bidders' documents to all bidders, including documents sent with a representation. */
  docs_shown_to_bidders?: boolean;
  /** The buyer's ATC checked against the banned-clause list in the bid's own Disclaimer (atcReview.ts). */
  atc_review?: AtcReview;
  /** Every buyer clause, recognised by the rule engine's 81 clause patterns (atcRequirements.ts). */
  atc_requirements?: AtcRequirements;
  /** Ids of buyer requirements the seller has confirmed they meet. */
  atc_confirmed?: string[];
  clauses: {
    identity_pan_gst: TenderClauseRef;
    udyam_nic: TenderClauseRef;
    mse_emd_atc: TenderClauseRef;
    turnover: TenderClauseRef;
    udin: TenderClauseRef;
    past_experience: TenderClauseRef;
    iso_validity: TenderClauseRef;
    declarations: TenderClauseRef;
    packet_order: TenderClauseRef;
  };
}

export type AtcRequirementKind =
  | "certificate"
  | "document"
  | "declaration"
  | "min_turnover"
  | "min_years"
  | "net_worth"
  | "location"
  | "past_buyers"
  | "seller_confirm"
  | "covered"
  | "unrecognised";

/** One requirement recognised in the buyer's ATC or GeM's document list, before it is checked. */
export interface AtcRequirement {
  id: string;
  page: number | null;
  source: "atc" | "docs_required";
  quote: string;
  /** The pattern that recognised it; null when none did (the seller reads and confirms it). */
  rule: string | null;
  kind: AtcRequirementKind;
  title: string;
  params: Record<string, unknown>;
  /** Values the pattern read from the clause (amount, unit, years, count). */
  groups: Record<string, string>;
  mandatory: boolean;
  optional: boolean;
  catalogue: string;
  /** Other pages that ask for the same thing. */
  also_on: (number | null)[];
}

/** One buyer clause as read, with the requirements it carries or why it is information only. */
export interface AtcClause {
  page: number | null;
  source: "atc" | "docs_required";
  text: string;
  info?: string;
  reqs: string[];
}

export interface AtcRequirements {
  /** Whether the "Buyer Added" ATC heading was found; without it the whole bid is read. */
  atc_found: boolean;
  whole_bid_read: boolean;
  clauses: AtcClause[];
  requirements: AtcRequirement[];
}

export type AtcFlagKind =
  | "emd"
  | "brand"
  | "physical_docs"
  | "samples"
  | "foreign_cert"
  | "specific_experience"
  | "external_reference"
  | "fee"
  | "against_mse_policy";

/** One numbered item of the banned-clause list in a GeM bid's Disclaimer. */
export interface AtcBannedItem {
  n: number;
  text: string;
  page: number;
}

/** A buyer clause that may fall under one of GeM's banned items. */
export interface AtcFlag {
  kind: AtcFlagKind;
  label: string;
  page: number;
  quote: string;
  rule: AtcBannedItem;
}

export interface AtcReview {
  disclaimerPage: number;
  banned: AtcBannedItem[];
  flags: AtcFlag[];
  /** GeM's sentence on the Representation window, and its time limit in days if the bid gives one. */
  representation: { days: number | null; quote: string; page: number } | null;
  /** A payment term the buyer wrote into the ATC (for example "60 days credit after acceptance"). */
  paymentTerm?: { days: number; page: number; quote: string };
  /** Where the buyer's ATC says something different from the bid's own fields (Bid Details). */
  conflicts?: AtcConflict[];
  /** The Disclaimer item that bans ATC clauses contradicting the bid details, if this bid lists one. */
  contravention?: AtcBannedItem;
}

export type AtcConflictKind = "turnover" | "oem_turnover" | "experience" | "mse_exemption";

/** A bid field and a buyer ATC clause that disagree, e.g. OEM turnover ₹100 lakh vs ₹100 crore. */
export interface AtcConflict {
  kind: AtcConflictKind;
  label: string;
  bidField: { label: string; value: string; page: number };
  atc: { value: string; page: number; quote: string };
  note: string;
}

export type AuditFixAction =
  | "renew_iso"
  | "verify_work_order"
  | "open_packet_builder"
  | "switch_to_oem"
  | "update_identity"
  | "update_udyam"
  | "update_turnover"
  | "upload_udin"
  | "upload_work_order"
  | "upload_document";

export interface AuditCheckResult {
  rule_id: string;
  category: string;
  title: string;
  status: RuleStatus;
  source_page: number;
  clause_ref: string;
  is_atc_override?: boolean;
  quote: string;
  /** Short single-line human takeaway shown beneath Blocker/Review checklist rows. */
  takeaway?: string;
  /** Clean plain-language requirement statement shown in Inspector (`Bid requires:`). */
  requirement_summary?: string;
  /** Clean readable company/Vault summary shown in Inspector (`Your Vault:`). */
  vault_summary?: string;
  /** Optional structured mismatch highlight rendered as distinct badges (e.g. PAN vs GSTIN PAN segment). */
  mismatch_pair?: {
    leftLabel: string;
    leftValue: string;
    operator: string;
    rightLabel: string;
    rightValue: string;
  };
  /** Technical predicate displayed only when `View rule logic` is expanded. */
  deterministic_formula: string;
  /** Raw field values displayed only when `View rule logic` is expanded. */
  evaluated_values: string;
  explanation_en: string;
  explanation_kn: string;
  explanation_hi: string;
  fix_action?: AuditFixAction;
  /** "What to do": one short step for a seller on a FAIL or VERIFY row (src/lib/auditFixes.ts). */
  fix_en?: string;
  fix_kn?: string;
  fix_hi?: string;
  /** PASS because the seller ticked "I meet this", not because GeM-Ready read it in their documents. */
  seller_confirmed?: boolean;
  /** On the buyer-clause check: each clause only the seller can confirm, and whether they have. */
  atc_items?: {
    ids: string[];
    pages: (number | null)[];
    quote: string;
    confirmed: boolean;
    /** sink: can lose the bid at evaluation; read: no rule placed it; order: a term of the order. */
    tier?: "sink" | "read" | "order";
  }[];
}

export interface AuditReport {
  tender_id: string;
  overall_verdict: OverallVerdict;
  pass_count: number;
  fail_count: number;
  verify_count: number;
  required_cert_valid_until: string;
  checks: AuditCheckResult[];
}
