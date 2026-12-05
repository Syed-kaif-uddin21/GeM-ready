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
}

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
    source_type: "generated" | "vault";
    doc_type?: DocType;
    declaration_id?: string;
  }[];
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

export interface AuditCheckResult {
  rule_id: string;
  category: string;
  title: string;
  status: RuleStatus;
  source_page: number;
  clause_ref: string;
  is_atc_override?: boolean;
  quote: string;
  deterministic_formula: string;
  evaluated_values: string;
  explanation_en: string;
  explanation_kn: string;
  explanation_hi: string;
  fix_action?: "renew_iso" | "verify_work_order" | "open_packet_builder" | "switch_to_oem";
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
