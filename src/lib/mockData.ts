import type { CompanyProfile, TenderSpec, VaultDocument } from "./types";
import { todayISO } from "./rulesEngine.ts";

/** Today's date in India. Expiry and bid-closing countdowns are measured from it. */
export const REFERENCE_TODAY = todayISO();

export const INITIAL_COMPANY: CompanyProfile = {
  id: "comp-slpe-001",
  legal_name: "Sri Lakshmi Precision Engineering Pvt. Ltd.",
  pan: "AABCS4821K",
  gstin: "29AABCS4821K1Z5",
  udyam_number: "UDYAM-KR-03-0048192",
  seller_type: "manufacturer",
  nic_codes: ["2812", "2591"],
  avg_turnover_lakhs: 64.2,
  years_in_operation: 6,
  preferred_lang: "en",
  signatory_name: "Raghavendra Rao K.",
  signatory_designation: "Managing Director",
  registered_address:
    "Plot 42-B, Peenya Industrial Area Phase II, Bengaluru - 560058, Karnataka",
  phone: "+91 98450 71234",
  local_content_pct: 72,
};

export const INITIAL_VAULT_DOCS: VaultDocument[] = [
  {
    id: "doc-udyam",
    doc_type: "udyam",
    title: "Udyam Registration Certificate (MSE)",
    file_name: "Udyam_SriLakshmi_2026.pdf",
    file_size_kb: 412,
    issue_date: "2022-05-14",
    expiry_date: null,
    udin_number: null,
    verified_by_user: true,
    extracted_summary:
      "Micro/Small Enterprise · Manufacturing · NIC 2812, 2591",
    extracted_nic_codes: ["2812", "2591"],
    enterprise_type: "Small",
    major_activity: "Manufacturing",
  },
  {
    id: "doc-pan",
    doc_type: "pan",
    title: "Company PAN Card",
    file_name: "PAN_AABCS4821K.pdf",
    file_size_kb: 184,
    issue_date: "2019-08-20",
    expiry_date: null,
    udin_number: null,
    verified_by_user: true,
    extracted_summary: "PAN: AABCS4821K · Sri Lakshmi Precision Engineering Pvt. Ltd.",
    extracted_pan: "AABCS4821K",
  },
  {
    id: "doc-gst",
    doc_type: "gst",
    title: "GST Registration Certificate (REG-06)",
    file_name: "GSTIN_29AABCS4821K1Z5.pdf",
    file_size_kb: 520,
    issue_date: "2020-04-01",
    expiry_date: null,
    udin_number: null,
    verified_by_user: true,
    extracted_summary: "GSTIN: 29AABCS4821K1Z5 · Active · Karnataka",
    extracted_gstin: "29AABCS4821K1Z5",
  },
  {
    id: "doc-ca",
    doc_type: "ca_turnover",
    title: "CA Turnover Certificate (3 FYs)",
    file_name: "CA_Turnover_FY24_26_UDIN.pdf",
    file_size_kb: 690,
    issue_date: "2026-09-18",
    expiry_date: "2027-09-30",
    udin_number: "26214890BGHJKL4129",
    verified_by_user: true,
    extracted_summary:
      "3-FY Avg Turnover: ₹64.20 Lakhs · ICAI UDIN: 26214890BGHJKL4129",
    turnover_lakhs: 64.2,
  },
  {
    id: "doc-iso",
    doc_type: "iso",
    title: "ISO 9001:2015 Certificate",
    file_name: "ISO_9001_2015_Certificate.pdf",
    file_size_kb: 748,
    issue_date: "2024-03-21",
    expiry_date: "2027-03-20", // Valid today, BUT fails BHEL's 2027-04-15 window (bid end + 90 days)
    udin_number: null,
    verified_by_user: true,
    extracted_summary:
      "Scope: CNC Precision Machining & Hydraulic Assemblies · Valid through 20-Mar-2027",
  },
  {
    id: "doc-work-order",
    doc_type: "work_order",
    title: "PSU Work Order & CRAC (sample)",
    file_name: "Sample_PSU_PO_CRAC_18_5L.pdf",
    file_size_kb: 1120,
    issue_date: "2025-11-10",
    expiry_date: null,
    udin_number: null,
    verified_by_user: false, // Flagged as VERIFY until owner confirms CRAC attachment
    extracted_summary:
      "Order Value: ₹18.50 Lakhs (sample PSU buyer) · CRAC verification pending",
    work_order_value_lakhs: 18.5,
    buyer_name: "Sample PSU buyer, Bengaluru",
  },
];

/**
 * Two made-up demo tenders (not real bids), with matching sample PDFs in public/samples.
 * tests/tenderExtractor.test.mjs checks that the PDF reader finds these same values in those PDFs.
 */
export const SAMPLE_TENDERS: TenderSpec[] = [
  {
    id: "tender-bhel-5489210",
    source: "sample",
    gem_bid_number: "GEM/2026/B/5489210",
    title:
      "CNC Machined SS-316L Hydraulic Flanges & High-Pressure Manifold Assemblies",
    buyer_name: "Bharat Heavy Electricals Limited (BHEL)",
    buyer_location: "Electronics Division, Bengaluru",
    pdf_url: "/samples/gem-bid-5489210.pdf",
    total_pages: 45,
    estimated_value_lakhs: 48.5,
    emd_amount_inr: 97000,
    bid_end_date: "2027-01-15",
    bid_validity_days: 90,
    min_turnover_lakhs: 24.0,
    mse_turnover_relaxation_pct: 50,
    required_nic_codes: ["2812", "2591"],
    oem_only_mse_emd: true,
    min_experience_years: 2,
    min_single_work_order_lakhs: 15.0,
    requires_iso_9001: true,
    iso_window_printed: true,
    requires_udin: true,
    mandatory_declarations: [
      "Bid Security Declaration (Annexure-A)",
      "Non-Blacklisting Undertaking (Annexure-B)",
      "Make in India Class-I Local Content Declaration (Annexure-C)",
    ],
    packet_sequence: [
      {
        order: 1,
        label: "Covering Index & Compliance Matrix",
        source_type: "generated",
        declaration_id: "cover_index",
      },
      {
        order: 2,
        label: "Udyam Registration Certificate",
        source_type: "vault",
        doc_type: "udyam",
      },
      {
        order: 3,
        label: "Company PAN Card",
        source_type: "vault",
        doc_type: "pan",
      },
      {
        order: 4,
        label: "GST Registration Certificate",
        source_type: "vault",
        doc_type: "gst",
      },
      {
        order: 5,
        label: "CA Turnover Certificate (UDIN)",
        source_type: "vault",
        doc_type: "ca_turnover",
      },
      {
        order: 6,
        label: "ISO 9001:2015 Certificate",
        source_type: "vault",
        doc_type: "iso",
      },
      {
        order: 7,
        label: "Work Order & CRAC Proof",
        source_type: "vault",
        doc_type: "work_order",
      },
      {
        order: 8,
        label: "Bid Security Declaration (Annexure-A)",
        source_type: "generated",
        declaration_id: "bid_security",
      },
      {
        order: 9,
        label: "Non-Blacklisting Undertaking (Annexure-B)",
        source_type: "generated",
        declaration_id: "non_blacklisting",
      },
      {
        order: 10,
        label: "Class-I Local Content Declaration (Annexure-C)",
        source_type: "generated",
        declaration_id: "mii_declaration",
      },
    ],
    clauses: {
      identity_pan_gst: {
        source_page: 18,
        clause_ref: "Clause 18.4(2-3)",
        quote:
          "Active GSTIN and PAN Card must match the exact Legal Entity Name on GeM Seller Profile and CA Turnover Certificate.",
      },
      udyam_nic: {
        source_page: 18,
        clause_ref: "Clause 18.4(1)",
        quote:
          "Udyam Registration Certificate must reflect Manufacturing activity under NIC Code 2812 (Fluid Power Equipment) or 2591.",
      },
      mse_emd_atc: {
        source_page: 41,
        clause_ref: "ATC Sec IV, Cl. 14.3(a)",
        is_atc_override: true,
        quote:
          "Notwithstanding generic MSE exemption on Page 1, Traders/Resellers are STRICTLY NOT ELIGIBLE for EMD exemption. Only OEMs classified as 'Manufacturing' on Udyam qualify.",
      },
      turnover: {
        source_page: 7,
        clause_ref: "Clause 7.2",
        quote:
          "Minimum average annual turnover during last 3 FYs should be INR 24.00 Lakhs (50% MSE relaxation to INR 12.00 Lakhs for verified MSE OEMs).",
      },
      udin: {
        source_page: 18,
        clause_ref: "Clause 18.4(4)",
        quote:
          "CA Turnover Certificate must carry a valid 18-digit ICAI UDIN verified on the ICAI portal.",
      },
      past_experience: {
        source_page: 12,
        clause_ref: "Clause 12.1",
        quote:
          "At least 2 years past manufacturing experience and minimum 1 executed similar work order + CRAC >= INR 15.00 Lakhs.",
      },
      iso_validity: {
        source_page: 41,
        clause_ref: "ATC Cl. 14.3(b) & Cl. 24.1 (p.24)",
        is_atc_override: true,
        quote:
          "ISO 9001:2015 MUST remain valid for Bid End Date + 90-Day Bid Offer Validity (valid on or after 15-Apr-2027). Certificates expiring earlier are NON-COMPLIANT.",
      },
      declarations: {
        source_page: 41,
        clause_ref: "ATC Cl. 14.3(c) & p.43",
        is_atc_override: true,
        quote:
          "Even EMD-exempt MSE OEMs MUST upload signed Annexure-A (Bid Security Declaration), Annexure-B (Non-Blacklisting), and Annexure-C (MII Local Content).",
      },
      packet_order: {
        source_page: 33,
        clause_ref: "Clause 33.2",
        quote:
          "Technical Bid documents MUST be merged into a single indexed PDF (max 10 MB) in exact sequence: Index -> Udyam -> PAN/GST -> CA UDIN -> ISO -> Work Orders -> Annexures A/B/C.",
      },
    },
  },
  {
    id: "tender-hal-5510384",
    source: "sample",
    gem_bid_number: "GEM/2026/B/5510384",
    title: "Pneumatic Directional Control Valves & CNC Valve Blocks (200 Units)",
    buyer_name: "Hindustan Aeronautics Limited (HAL)",
    buyer_location: "Aircraft Division, Nashik",
    pdf_url: "/samples/gem-bid-5510384.pdf",
    total_pages: 22,
    estimated_value_lakhs: 36.0,
    emd_amount_inr: 72000,
    bid_end_date: "2027-01-08",
    bid_validity_days: 60,
    min_turnover_lakhs: 18.0,
    mse_turnover_relaxation_pct: 50,
    required_nic_codes: ["2812", "2591"],
    oem_only_mse_emd: true,
    min_experience_years: 2,
    min_single_work_order_lakhs: 10.0,
    requires_iso_9001: true,
    iso_window_printed: true,
    requires_udin: true,
    mandatory_declarations: [
      "Bid Security Declaration",
      "Non-Blacklisting Undertaking",
      "Make in India Local Content Self-Declaration",
    ],
    packet_sequence: [
      {
        order: 1,
        label: "Covering Index & Compliance Matrix",
        source_type: "generated",
        declaration_id: "cover_index",
      },
      {
        order: 2,
        label: "Udyam Registration Certificate",
        source_type: "vault",
        doc_type: "udyam",
      },
      {
        order: 3,
        label: "PAN & Active GSTIN",
        source_type: "vault",
        doc_type: "gst",
      },
      {
        order: 4,
        label: "CA Turnover Certificate (UDIN)",
        source_type: "vault",
        doc_type: "ca_turnover",
      },
      {
        order: 5,
        label: "ISO 9001:2015 Certificate",
        source_type: "vault",
        doc_type: "iso",
      },
      {
        order: 6,
        label: "Work Order & CRAC Proof",
        source_type: "vault",
        doc_type: "work_order",
      },
      {
        order: 7,
        label: "Bid Security & Non-Blacklisting Declarations",
        source_type: "generated",
        declaration_id: "bid_security",
      },
      {
        order: 8,
        label: "Make in India Local Content Declaration",
        source_type: "generated",
        declaration_id: "mii_declaration",
      },
    ],
    clauses: {
      identity_pan_gst: {
        source_page: 11,
        clause_ref: "Clause 11.2",
        quote:
          "Active GSTIN and PAN Card matching seller legal entity name are mandatory.",
      },
      udyam_nic: {
        source_page: 11,
        clause_ref: "Clause 11.2",
        quote:
          "Active Udyam Manufacturing registration under NIC 2812 / 2591 required for MSE exemption.",
      },
      mse_emd_atc: {
        source_page: 1,
        clause_ref: "Page 1 EMD Block",
        quote:
          "EMD Amount INR 72,000 exempted for verified MSE Udyam OEM manufacturers.",
      },
      turnover: {
        source_page: 5,
        clause_ref: "Clause 5.1",
        quote:
          "Minimum Average Annual Financial Turnover (Last 3 FYs): INR 18.00 Lakhs.",
      },
      udin: {
        source_page: 11,
        clause_ref: "Clause 11.2",
        quote: "CA Turnover Certificate must carry valid 18-digit UDIN.",
      },
      past_experience: {
        source_page: 5,
        clause_ref: "Clause 5.1",
        quote:
          "2 Years manufacturing experience with minimum 1 similar order >= INR 10.00 Lakhs.",
      },
      iso_validity: {
        source_page: 11,
        clause_ref: "Clause 11.2",
        quote:
          "ISO 9001:2015 must remain valid through Bid End Date + 60 Days (09-Mar-2027).",
      },
      declarations: {
        source_page: 18,
        clause_ref: "ATC Page 18",
        is_atc_override: true,
        quote:
          "Submit Bid Security Declaration, Non-Blacklisting Declaration, and Make in India Declaration in single merged PDF.",
      },
      packet_order: {
        source_page: 18,
        clause_ref: "ATC Page 18",
        quote:
          "Single merged PDF in sequence: Cover Index -> Udyam -> PAN/GST -> CA Turnover -> ISO 9001 -> Work Order -> Declarations.",
      },
    },
  },
];
