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

export type AuditFixAction =
  | "renew_iso"
  | "verify_work_order"
  | "open_packet_builder"
  | "switch_to_oem"
  | "update_identity"
  | "update_udyam"
  | "update_turnover"
  | "upload_udin"
  | "upload_work_order";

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
