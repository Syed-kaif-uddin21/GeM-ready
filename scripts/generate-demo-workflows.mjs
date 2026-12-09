import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageTexts } from "../src/lib/pdfText.ts";
import { extractDocFields, gstinCheckDigitOk, panHolderType, gstState } from "../src/lib/docExtractor.ts";
import { extractTender, buildTenderSpec } from "../src/lib/tenderExtractor.ts";
import { runDeterministicAudit } from "../src/lib/rulesEngine.ts";

const OUT_ROOT = path.resolve(import.meta.dirname, "..", "..", "Demo-Workflows");
const VAULT_DIR = path.join(OUT_ROOT, "01_Company_Vault_Documents");
const WF1_DIR = path.join(OUT_ROOT, "02_Workflow_1_Fixable_Bid");
const WF1_FIX_DIR = path.join(WF1_DIR, "Fixes_To_Upload_In_Vault");
const WF2_DIR = path.join(OUT_ROOT, "03_Workflow_2_Unfixable_ATC_Traps");

for (const d of [OUT_ROOT, VAULT_DIR, WF1_DIR, WF1_FIX_DIR, WF2_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

function computeGstinCheckDigit(prefix14) {
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = chars.indexOf(prefix14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return prefix14 + chars[(36 - (sum % 36)) % 36];
}

const PAN = "AABCA7619D";
const GSTIN = computeGstinCheckDigit(`29${PAN}1Z`);
if (!gstinCheckDigitOk(GSTIN)) {
  throw new Error(`Computed GSTIN failed check digit: ${GSTIN}`);
}

const COMPANY = {
  id: "comp-apex-demo",
  legal_name: "Apex Fluidics & Valves Pvt. Ltd.",
  pan: PAN,
  gstin: GSTIN,
  udyam_number: "UDYAM-KR-03-0092418",
  seller_type: "manufacturer",
  nic_codes: ["2812", "2591"],
  avg_turnover_lakhs: 58.4,
  years_in_operation: 6,
  preferred_lang: "en",
  signatory_name: "Vikramaditya Kulkarni",
  signatory_designation: "Managing Director",
  registered_address: "Plot 18-C, Bommasandra Industrial Area, Bengaluru - 560099, Karnataka",
  phone: "+91 98452 30194",
  local_content_pct: 74,
};

function wrapLines(text, maxChars = 84) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  let line = "";
  for (const w of words) {
    if (!line) line = w;
    else if (line.length + 1 + w.length <= maxChars) line += " " + w;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

async function buildCertificatePdf({ outPath, accent, badge, heading, lines, footer }) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(0.99, 0.985, 0.968) });
  page.drawRectangle({ x: 0, y: 760, width: 595.28, height: 81.89, color: accent });
  page.drawRectangle({ x: 32, y: 36, width: 531.28, height: 700, borderWidth: 1, borderColor: rgb(0.84, 0.81, 0.75) });

  page.drawText(badge, { x: 40, y: 805, size: 9, font: bold, color: rgb(0.92, 0.95, 0.91) });
  page.drawText(heading, { x: 40, y: 778, size: 17, font: bold, color: rgb(1, 1, 1) });

  let y = 700;
  for (const raw of lines) {
    const wrapped = wrapLines(raw, 76);
    for (let i = 0; i < wrapped.length; i++) {
      page.drawText(wrapped[i], {
        x: 52,
        y,
        size: 11,
        font: i === 0 && raw.includes(":") ? bold : font,
        color: rgb(0.11, 0.13, 0.12),
      });
      y -= 18;
    }
    y -= 6;
  }

  page.drawLine({ start: { x: 52, y: 84 }, end: { x: 543, y: 84 }, thickness: 0.75, color: rgb(0.84, 0.81, 0.75) });
  page.drawText(footer, { x: 52, y: 64, size: 8.5, font, color: rgb(0.36, 0.35, 0.32) });

  const bytes = await pdf.save();
  fs.writeFileSync(outPath, bytes);
  return bytes;
}

async function buildGemBidPdf({ outPath, headerTag, bidTitle, pagesSpec }) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const total = pagesSpec.length;
  for (let i = 0; i < total; i++) {
    const spec = pagesSpec[i];
    const page = pdf.addPage([595.28, 841.89]);

    // Top GeM Bid Banner
    page.drawRectangle({ x: 0, y: 786, width: 595.28, height: 55.89, color: rgb(0.11, 0.26, 0.2) });
    page.drawText(headerTag, { x: 36, y: 819, size: 8.5, font: bold, color: rgb(0.82, 0.93, 0.86) });
    page.drawText(bidTitle, { x: 36, y: 799, size: 13.5, font: bold, color: rgb(1, 1, 1) });

    // Section Title
    page.drawText(spec.sectionTitle, { x: 36, y: 754, size: 13, font: bold, color: rgb(0.11, 0.26, 0.2) });
    page.drawLine({ start: { x: 36, y: 747 }, end: { x: 559, y: 747 }, thickness: 1, color: rgb(0.82, 0.79, 0.72) });

    let y = 724;
    for (const block of spec.blocks) {
      if (block.kind === "kv") {
        // Row box
        const wrappedVal = wrapLines(block.value, 52);
        const h = Math.max(22, wrappedVal.length * 14 + 8);
        page.drawRectangle({
          x: 36,
          y: y - h + 14,
          width: 523,
          height: h,
          borderWidth: 0.6,
          borderColor: rgb(0.85, 0.82, 0.76),
          color: block.shade ? rgb(0.97, 0.96, 0.93) : rgb(1, 1, 1),
        });
        page.drawText(block.label, { x: 44, y, size: 9.5, font: bold, color: rgb(0.18, 0.2, 0.19) });
        let vy = y;
        for (const line of wrappedVal) {
          page.drawText(line, { x: 265, y: vy, size: 9.5, font, color: rgb(0.08, 0.1, 0.09) });
          vy -= 14;
        }
        y -= h + 4;
      } else if (block.kind === "heading") {
        y -= 6;
        page.drawText(block.text, { x: 36, y, size: 10.5, font: bold, color: rgb(0.11, 0.26, 0.2) });
        y -= 16;
      } else {
        const lines = wrapLines(block.text, 86);
        for (const line of lines) {
          page.drawText(line, {
            x: block.indent ? 48 : 36,
            y,
            size: 9.5,
            font: block.bold ? bold : font,
            color: rgb(0.12, 0.14, 0.13),
          });
          y -= 14;
        }
        y -= 4;
      }
    }

    // Footer with page counter
    page.drawLine({ start: { x: 36, y: 42 }, end: { x: 559, y: 42 }, thickness: 0.6, color: rgb(0.82, 0.79, 0.72) });
    page.drawText(`Government e-Marketplace (GeM) · Sample Bid Document for Verification`, {
      x: 36,
      y: 26,
      size: 8,
      font,
      color: rgb(0.42, 0.4, 0.37),
    });
    page.drawText(`${i + 1} / ${total}`, {
      x: 530,
      y: 26,
      size: 8.5,
      font: bold,
      color: rgb(0.2, 0.22, 0.21),
    });
  }

  const bytes = await pdf.save();
  fs.writeFileSync(outPath, bytes);
  return bytes;
}

async function readPdf(filePath) {
  const data = new Uint8Array(fs.readFileSync(filePath));
  const task = getDocument({ data, useSystemFonts: true, isEvalSupported: false });
  const pages = await pageTexts(await task.promise);
  await task.destroy();
  return pages;
}

// ---------------------------------------------------------------------------
// 1. Vault Documents (Initial State + 2 Fix Replacements)
// ---------------------------------------------------------------------------
const VAULT_SPECS = [
  {
    key: "udyam",
    dir: VAULT_DIR,
    file: "01_Udyam_Registration_Certificate.pdf",
    accent: rgb(0.11, 0.26, 0.2),
    badge: "MINISTRY OF MSME · GOVERNMENT OF INDIA",
    heading: "Udyam Registration Certificate",
    footer: "Sample Vault Document · GeM-Ready End-to-End Demo Workflow (Apex Fluidics & Valves Pvt. Ltd.)",
    lines: [
      `Udyam Registration Number: ${COMPANY.udyam_number}`,
      `Name of Enterprise: ${COMPANY.legal_name}`,
      "Type of Enterprise: Small Enterprise",
      "Major Activity: Manufacturing",
      "NIC Codes: 2812, 2591",
      "NIC Activity Details: 2812 - Manufacture of fluid power equipment; 2591 - Forging, pressing, stamping",
      "Date of Udyam Registration: 15-06-2021",
      `Official Address: ${COMPANY.registered_address}`,
    ],
  },
  {
    key: "pan",
    dir: VAULT_DIR,
    file: "02_Company_PAN_Card.pdf",
    accent: rgb(0.13, 0.22, 0.36),
    badge: "INCOME TAX DEPARTMENT · GOVT. OF INDIA",
    heading: "Permanent Account Number (PAN) Record",
    footer: "Sample Vault Document · GeM-Ready End-to-End Demo Workflow (Apex Fluidics & Valves Pvt. Ltd.)",
    lines: [
      `Permanent Account Number (PAN): ${PAN}`,
      `Name of Company: ${COMPANY.legal_name}`,
      "Entity Category: Company (4th character C)",
      "Date of Incorporation: 12-04-2019",
      "Status: Active & Verified",
    ],
  },
  {
    key: "gst",
    dir: VAULT_DIR,
    file: "03_GST_Registration_REG06.pdf",
    accent: rgb(0.11, 0.26, 0.2),
    badge: "GOODS AND SERVICES TAX · FORM GST REG-06",
    heading: "Registration Certificate (Form GST REG-06)",
    footer: "Sample Vault Document · GeM-Ready End-to-End Demo Workflow (Apex Fluidics & Valves Pvt. Ltd.)",
    lines: [
      `GSTIN: ${GSTIN}`,
      `Legal Name of Business: ${COMPANY.legal_name}`,
      "Constitution of Business: Private Limited Company",
      "State Jurisdiction: Karnataka (Code 29)",
      "Date of Registration: 01-07-2019",
      `Principal Place of Business: ${COMPANY.registered_address}`,
    ],
  },
  {
    key: "ca_turnover",
    dir: VAULT_DIR,
    file: "04_CA_Turnover_Certificate_58_40L_UDIN.pdf",
    accent: rgb(0.18, 0.14, 0.12),
    badge: "CHARTERED ACCOUNTANT CERTIFICATE · ICAI UDIN",
    heading: "Annual Financial Turnover Certificate (Last 3 FYs)",
    footer: "Sample Vault Document · ICAI UDIN 26194520KLMNOP8814 · Apex Fluidics & Valves Pvt. Ltd.",
    lines: [
      `Name of Enterprise: ${COMPANY.legal_name}`,
      `PAN: ${PAN}  |  GSTIN: ${GSTIN}`,
      "FY 2023-24 Turnover: INR 49.80 Lakhs",
      "FY 2024-25 Turnover: INR 58.60 Lakhs",
      "FY 2025-26 Turnover: INR 66.80 Lakhs",
      "Average Annual Financial Turnover: INR 58.40 Lakhs",
      "UDIN Number: 26194520KLMNOP8814",
      "Issued On: 12-09-2026  |  Valid Until: 30-09-2027",
      "Certifying Firm: Rao & Murthy Chartered Accountants (FRN 008412S)",
    ],
  },
  {
    key: "iso_initial",
    dir: VAULT_DIR,
    file: "05_ISO_9001_2015_Expiring_Feb2027.pdf",
    accent: rgb(0.14, 0.24, 0.29),
    badge: "QUALITY MANAGEMENT SYSTEM · ISO 9001:2015",
    heading: "ISO 9001:2015 Certificate of Registration",
    footer: "Initial Vault Version (Expires 28-Feb-2027) · Replace with Fixes_To_Upload_In_Vault version after Audit",
    lines: [
      "Standard: ISO 9001:2015",
      "Certificate Number: IND-QMS-2024-7821",
      `Certified To: ${COMPANY.legal_name}`,
      "Scope of Certification: Design, Precision CNC Machining & Manufacture of Hydraulic Valves and Fluid Assemblies",
      "Issue Date: 01-03-2024",
      "Valid Until: 28-02-2027",
      "Accredited Body: TUV India Certification Services Pvt. Ltd. (NABCB Accredited)",
    ],
  },
  {
    key: "work_order_initial",
    dir: VAULT_DIR,
    file: "06_PSU_Work_Order_CRAC_14_50L.pdf",
    accent: rgb(0.24, 0.19, 0.11),
    badge: "GOVERNMENT E-MARKETPLACE · CONTRACT & CRAC RECORD",
    heading: "Purchase Order & Consignee Receipt (CRAC) Proof",
    footer: "Initial Vault Version (INR 14.50 Lakhs) · Replace with 24.50L order in Fixes_To_Upload_In_Vault after Audit",
    lines: [
      "GeM Contract No: GEMC-511687790241830",
      "Buyer: Bharat Electronics Limited (BEL)",
      `Seller: ${COMPANY.legal_name} (GSTIN: ${GSTIN})`,
      "Scope of Supply: Precision Hydraulic Actuator Manifolds (45 Assemblies)",
      "Total Order Value: INR 14.50 Lakhs",
      "Issue Date: 18-11-2025",
      "CRAC Completion Status: 100% Accepted & Inspected without LD",
    ],
  },
  // Fixes for Workflow 1:
  {
    key: "iso_fixed",
    dir: WF1_FIX_DIR,
    file: "05_ISO_9001_2015_Renewed_Mar2029.pdf",
    accent: rgb(0.11, 0.26, 0.2),
    badge: "QUALITY MANAGEMENT SYSTEM · RENEWED ISO 9001:2015",
    heading: "Renewed ISO 9001:2015 Certificate of Registration",
    footer: "Fix File for Workflow 1 · Upload in Vault to satisfy BHEL 90-day Offer Validity window",
    lines: [
      "Standard: ISO 9001:2015 (Recertified)",
      "Certificate Number: IND-QMS-2026-9940",
      `Certified To: ${COMPANY.legal_name}`,
      "Scope of Certification: Design, Precision CNC Machining & Manufacture of Hydraulic Valves and Fluid Assemblies",
      "Issue Date: 01-12-2026",
      "Valid Until: 01-03-2029",
      "Accredited Body: TUV India Certification Services Pvt. Ltd. (NABCB Accredited)",
    ],
  },
  {
    key: "work_order_fixed",
    dir: WF1_FIX_DIR,
    file: "06_PSU_Work_Order_CRAC_24_50L.pdf",
    accent: rgb(0.11, 0.26, 0.2),
    badge: "GOVERNMENT E-MARKETPLACE · COMPLETED CONTRACT & CRAC",
    heading: "Purchase Order & Consignee Receipt (CRAC) Proof",
    footer: "Fix File for Workflow 1 · Upload in Vault to meet BHEL INR 20.00 Lakhs single-order rule",
    lines: [
      "GeM Contract No: GEMC-511689041287712",
      "Buyer: Hindustan Aeronautics Limited (HAL)",
      `Seller: ${COMPANY.legal_name} (GSTIN: ${GSTIN})`,
      "Scope of Supply: High-Pressure Industrial Hydraulic Valves & Test Bench Manifolds",
      "Total Order Value: INR 24.50 Lakhs",
      "Issue Date: 14-05-2026",
      "CRAC Completion Status: 100% Accepted, Delivered & Commissioned",
    ],
  },
  // Fix PAN & GST when running the workflow on the built-in Sri Lakshmi company account:
  {
    key: "pan_sri_lakshmi",
    dir: WF1_FIX_DIR,
    file: "02_Company_PAN_Card_SriLakshmi_AABCS4821K.pdf",
    accent: rgb(0.13, 0.22, 0.36),
    badge: "INCOME TAX DEPARTMENT · GOVT. OF INDIA",
    heading: "Permanent Account Number (PAN) Record",
    footer: "Fix File when running Workflow 1 on Sri Lakshmi Precision Engineering Pvt. Ltd.",
    lines: [
      "Permanent Account Number (PAN): AABCS4821K",
      "Name of Company: Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "Entity Category: Company (4th character C)",
      "Date of Incorporation: 20-08-2019",
      "Status: Active & Verified",
    ],
  },
  {
    key: "gst_sri_lakshmi",
    dir: WF1_FIX_DIR,
    file: "03_GST_Registration_SriLakshmi_29AABCS4821K1Z5.pdf",
    accent: rgb(0.11, 0.26, 0.2),
    badge: "GOODS AND SERVICES TAX · FORM GST REG-06",
    heading: "Registration Certificate (Form GST REG-06)",
    footer: "Fix File when running Workflow 1 on Sri Lakshmi Precision Engineering Pvt. Ltd.",
    lines: [
      "GSTIN: 29AABCS4821K1Z5",
      "Legal Name of Business: Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "Constitution of Business: Private Limited Company",
      "State Jurisdiction: Karnataka (Code 29)",
      "Date of Registration: 01-04-2020",
      "Principal Place of Business: Plot 42-B, Peenya Industrial Area Phase II, Bengaluru - 560058",
    ],
  },
];

// ---------------------------------------------------------------------------
// 2. Bid 1 (Workflow 1: Fixable Blockers -> Fix in Vault + Build Packet -> GO)
// ---------------------------------------------------------------------------
const BID_1_PATH = path.join(WF1_DIR, "Bid_1_BHEL_Hydraulic_Valves_GEM_2026_B_7841209.pdf");
const BID_1_PAGES = [
  {
    sectionTitle: "Bid Details",
    blocks: [
      { kind: "kv", label: "Bid Number", value: "GEM/2026/B/7841209", shade: true },
      { kind: "kv", label: "Dated", value: "02-12-2026", shade: false },
      { kind: "kv", label: "Bid End Date/Time", value: "15-01-2027 15:00:00", shade: true },
      { kind: "kv", label: "Bid Offer Validity (From End Date)", value: "90 (Days)", shade: false },
      { kind: "kv", label: "Ministry/State Name", value: "Ministry of Heavy Industries", shade: true },
      { kind: "kv", label: "Organisation Name", value: "Bharat Heavy Electricals Limited (BHEL)", shade: false },
      { kind: "kv", label: "Office Name", value: "Boiler Auxiliaries Plant, Ranipet, Tamil Nadu", shade: true },
      { kind: "kv", label: "Total Quantity", value: "120 Nos", shade: false },
      { kind: "kv", label: "Item Category", value: "Industrial Hydraulic Control Valves and Fluid Manifolds", shade: true },
      { kind: "kv", label: "Estimated Bid Value", value: "Rs. 32,00,000", shade: false },
    ],
  },
  {
    sectionTitle: "Financial, Experience & MSE Eligibility Criteria",
    blocks: [
      { kind: "kv", label: "Minimum Average Annual Turnover of the bidder", value: "45 Lakh (s)", shade: true },
      { kind: "kv", label: "Years of Past Experience Required", value: "3 Year (s)", shade: false },
      { kind: "kv", label: "MSE Exemption for Years of Experience and Turnover", value: "No", shade: true },
      { kind: "kv", label: "MSE Purchase preference", value: "Yes (25% quantity reserved at L1 + 15%)", shade: false },
      { kind: "kv", label: "MII Purchase Preference", value: "Yes (Minimum 50% Class-I Local Content)", shade: true },
      { kind: "kv", label: "EMD Amount", value: "65000", shade: false },
      {
        kind: "kv",
        label: "Document required from seller",
        value: "Experience Criteria, Bidder Turnover, Certificate (Requested in ATC)",
        shade: true,
      },
      { kind: "heading", text: "Mandatory Qualifying Rules" },
      { kind: "text", text: "1. Active PAN Card and GSTIN certificate matching seller legal entity name are mandatory." },
      { kind: "text", text: "2. Registered Udyam Certificate required for MSE EMD exemption. Only manufacturers with valid NIC Code: 2812 are eligible for MSE EMD waiver." },
      { kind: "text", text: "3. Bidder must have successfully executed at least one similar completed order of value not less than INR 20.00 Lakhs during the last 3 financial years." },
      { kind: "text", text: "4. Bidder Turnover Certificate must be issued by a practicing Chartered Accountant with valid ICAI UDIN." },
    ],
  },
  {
    sectionTitle: "Buyer Added Bid Specific Terms and Conditions (ATC)",
    blocks: [
      { kind: "heading", text: "Quality & Validity Conditions" },
      {
        kind: "text",
        text: "1. ISO 9001:2015 Certificate Requirement: Seller must hold a valid ISO 9001:2015 certificate which must remain valid through the bid end date plus 90 days bid offer validity period (minimum up to 15-04-2027).",
      },
      { kind: "heading", text: "Mandatory Bid Declarations" },
      { kind: "text", text: "2. Seller shall upload signed Bid Security Declaration (Annexure-A on company letterhead)." },
      { kind: "text", text: "3. Seller shall furnish Non-Blacklisting Undertaking (Annexure-B) confirming the entity has not been blacklisted or debarred." },
      { kind: "text", text: "4. Seller shall declare Make in India Class-I / Class-II Local Content Declaration (Annexure-C)." },
      { kind: "heading", text: "Merged Packet Sequence & File Size Limit" },
      {
        kind: "text",
        text: "5. All supporting documents must be merged into a single PDF (maximum file size 10 MB) in the exact sequence below: 1. Covering Index & Compliance Matrix 2. Udyam Registration Certificate 3. PAN Card 4. GST Registration Certificate 5. CA Turnover Certificate (UDIN) 6. ISO 9001:2015 Certificate 7. Work Order & CRAC Proof 8. Bid Security Declaration (Annexure-A) 9. Non-Blacklisting Undertaking (Annexure-B) 10. Make in India Local Content Declaration (Annexure-C)",
      },
    ],
  },
  {
    sectionTitle: "Disclaimer",
    blocks: [
      {
        kind: "text",
        text: "The additional terms and conditions have been incorporated by the Buyer after approval of the Competent Authority in Buyer Organization, whereby Buyer organization is solely responsible for any restriction arising due to these ATCs regarding the following:",
      },
      { kind: "text", indent: true, text: "1. Seeking experience from specific organization." },
      { kind: "text", indent: true, text: "2. Seeking EMD submission from exempted entities." },
      { kind: "text", indent: true, text: "3. Specifying brand or make in technical specification." },
      { kind: "text", indent: true, text: "4. Asking for documents in physical form." },
      { kind: "text", indent: true, text: "5. Asking for samples with the bid." },
      { kind: "text", indent: true, text: "6. Insisting on foreign certification without Indian equivalent." },
      { kind: "text", indent: true, text: "7. Terms contravening MSME policy or MSE Purchase Preference." },
      {
        kind: "text",
        text: "Further, if any seller has any objection against any of the additional terms and conditions, they may raise a representation against the bid within 4 days of the bid publication date.",
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// 3. Bid 2 (Workflow 2: Structural Mismatch + Contradictory & Banned Buyer ATC)
// ---------------------------------------------------------------------------
const BID_2_PATH = path.join(WF2_DIR, "Bid_2_NTPC_Pumps_ATC_Traps_GEM_2026_B_7954310.pdf");
const BID_2_PAGES = [
  {
    sectionTitle: "Bid Details",
    blocks: [
      { kind: "kv", label: "Bid Number", value: "GEM/2026/B/7954310", shade: true },
      { kind: "kv", label: "Dated", value: "07-12-2026", shade: false },
      { kind: "kv", label: "Bid End Date/Time", value: "25-01-2027 14:00:00", shade: true },
      { kind: "kv", label: "Bid Offer Validity (From End Date)", value: "120 (Days)", shade: false },
      { kind: "kv", label: "Ministry/State Name", value: "Ministry of Power", shade: true },
      { kind: "kv", label: "Organisation Name", value: "NTPC Limited", shade: false },
      { kind: "kv", label: "Office Name", value: "Korba Super Thermal Power Project, Chhattisgarh", shade: true },
      { kind: "kv", label: "Total Quantity", value: "18 Sets", shade: false },
      { kind: "kv", label: "Item Category", value: "High-Pressure Boiler Feed Pumps and HT Switchgear Panels", shade: true },
      { kind: "kv", label: "Estimated Bid Value", value: "Rs. 1,40,00,000", shade: false },
    ],
  },
  {
    sectionTitle: "Financial, Experience & Category Requirements",
    blocks: [
      { kind: "kv", label: "Minimum Average Annual Turnover of the bidder", value: "120 Lakh (s)", shade: true },
      { kind: "kv", label: "Years of Past Experience Required", value: "5 Year (s)", shade: false },
      { kind: "kv", label: "MSE Exemption for Years of Experience and Turnover", value: "Yes", shade: true },
      { kind: "kv", label: "EMD Amount", value: "280000", shade: false },
      {
        kind: "kv",
        label: "Document required from seller",
        value: "Experience Criteria, Bidder Turnover, Certificate (Requested in ATC)",
        shade: true,
      },
      { kind: "heading", text: "Eligibility & Scope Rules" },
      { kind: "text", text: "1. Bidder must have valid Udyam registration under NIC Code: 3101 (Electricity distribution & control switchgear apparatus)." },
      { kind: "text", text: "2. Active PAN Card and GSTIN Certificate required." },
      { kind: "text", text: "3. Audited Turnover Certificate with ICAI UDIN and ISO 9001:2015 Certificate mandatory." },
      { kind: "text", text: "4. Completed single similar order of value not less than INR 60.00 Lakhs in the last 3 years." },
    ],
  },
  {
    sectionTitle: "Buyer Added Bid Specific Terms and Conditions (ATC)",
    blocks: [
      { kind: "heading", text: "Buyer Special Restrictions & Overrides" },
      {
        kind: "text",
        text: "1. Turnover & MSE Policy Override: Bidder must demonstrate a minimum average annual turnover of INR 150.00 Lakhs during the last 3 financial years. MSE bidders shall have no exemption from this turnover threshold or 5 years experience criteria.",
      },
      {
        kind: "text",
        text: "2. Brand & Foreign Certification Mandate: Pumps offered shall strictly be Make: Grundfos only, carrying valid CE mark and US FDA approval.",
      },
      {
        kind: "text",
        text: "3. Physical Document Submission: All bidders must submit physical hard copies of technical credentials and sealed bank instruments by speed post in a sealed cover prior to bid closing.",
      },
      {
        kind: "text",
        text: "4. Sample Submission Prior to Opening: Bidders must submit 2 samples along with the bid prior to technical evaluation at NTPC Korba store.",
      },
      {
        kind: "text",
        text: "5. EMD Exemption Restriction: EMD exemption is restricted only to OEM manufacturers registered under NIC 3101.",
      },
      {
        kind: "text",
        text: "6. Mandatory Declarations: Bid Security Declaration and Non-Blacklisting Undertaking are required with the offer.",
      },
    ],
  },
  {
    sectionTitle: "Disclaimer",
    blocks: [
      {
        kind: "text",
        text: "The additional terms and conditions have been incorporated by the Buyer after approval of the Competent Authority in Buyer Organization, whereby Buyer organization is solely responsible for the impact of these clauses regarding the following:",
      },
      { kind: "text", indent: true, text: "1. Seeking experience from specific organization." },
      { kind: "text", indent: true, text: "2. Seeking EMD submission from exempted entities." },
      { kind: "text", indent: true, text: "3. Specifying brand or make in technical spec." },
      { kind: "text", indent: true, text: "4. Asking for documents in physical form." },
      { kind: "text", indent: true, text: "5. Asking for samples with the bid." },
      { kind: "text", indent: true, text: "6. Insisting on foreign certification without Indian equivalent." },
      { kind: "text", indent: true, text: "7. Clauses contravening MSME policy or MSE Purchase Preference." },
      {
        kind: "text",
        text: "Further, if any seller has any objection against any of the additional terms and conditions, they may raise a representation in this regard against the bid within 4 days of the bid publication date through GeM portal before evaluation.",
      },
    ],
  },
];

// Generate all PDFs
console.log(`Generating Demo Workflows into: ${OUT_ROOT}`);
console.log(`Verified GSTIN for ${COMPANY.legal_name}: ${GSTIN}`);

const initialVaultDocs = [];
const vaultByKey = {};

for (const spec of VAULT_SPECS) {
  const outPath = path.join(spec.dir, spec.file);
  await buildCertificatePdf({
    outPath,
    accent: spec.accent,
    badge: spec.badge,
    heading: spec.heading,
    lines: spec.lines,
    footer: spec.footer,
  });
  const pages = await readPdf(outPath);
  const f = extractDocFields(pages.join("\n"));
  if (!f.detectedType) {
    throw new Error(`OCR failed to detect type for ${spec.file}`);
  }
  const docObj = {
    id: `demo-${spec.key}`,
    doc_type: f.detectedType,
    title: spec.heading,
    file_name: spec.file,
    file_size_kb: Math.max(1, Math.round(fs.statSync(outPath).size / 1024)),
    issue_date: f.issueDate?.value ?? "2026-01-01",
    expiry_date: f.expiryDate?.value ?? null,
    udin_number: f.udin?.value ?? null,
    verified_by_user: true,
    extracted_summary: spec.file,
    extracted_pan: f.pan?.value,
    extracted_gstin: f.gstin?.value,
    extracted_nic_codes: f.nicCodes?.value,
    enterprise_type: f.enterpriseType?.value,
    major_activity: f.majorActivity?.value,
    turnover_lakhs: f.turnoverLakhs?.value,
    work_order_value_lakhs: f.orderValueLakhs?.value,
    buyer_name: f.buyer?.value,
  };
  vaultByKey[spec.key] = docObj;
  if (spec.dir === VAULT_DIR) initialVaultDocs.push(docObj);
  console.log(
    `  [OK] ${spec.file} -> type=${f.detectedType}` +
      (f.pan ? ` PAN=${f.pan.value}` : "") +
      (f.gstin ? ` GSTIN=${f.gstin.value}` : "") +
      (f.udyam ? ` Udyam=${f.udyam.value}` : "") +
      (f.nicCodes ? ` NIC=${f.nicCodes.value.join(",")}` : "") +
      (f.turnoverLakhs ? ` AvgTurnover=₹${f.turnoverLakhs.value}L` : "") +
      (f.udin ? ` UDIN=${f.udin.value}` : "") +
      (f.expiryDate ? ` Expiry=${f.expiryDate.value}` : "") +
      (f.orderValueLakhs ? ` Order=₹${f.orderValueLakhs.value}L` : "")
  );
}

// Build Bid 1 & Bid 2
await buildGemBidPdf({
  outPath: BID_1_PATH,
  headerTag: "GOVERNMENT E-MARKETPLACE (GeM) · BID DOCUMENT",
  bidTitle: "BHEL Industrial Hydraulic Control Valves & Manifolds",
  pagesSpec: BID_1_PAGES,
});
await buildGemBidPdf({
  outPath: BID_2_PATH,
  headerTag: "GOVERNMENT E-MARKETPLACE (GeM) · BID DOCUMENT",
  bidTitle: "NTPC Boiler Feed Pumps & HT Switchgear Panels",
  pagesSpec: BID_2_PAGES,
});

// Verify Workflow 1: Before Fix -> After Vault Fixes -> After Packet Built
const bid1Pages = await readPdf(BID_1_PATH);
const bid1Spec = buildTenderSpec(extractTender(bid1Pages), bid1Pages, {
  id: "demo-bid-1",
  fileName: path.basename(BID_1_PATH),
  pdfUrl: "",
  pdfFileId: "demo-bid-1",
});
const bid1Before = runDeterministicAudit(COMPANY, initialVaultDocs, bid1Spec, false);

const fixedVaultDocs = initialVaultDocs.map((d) => {
  if (d.doc_type === "iso") return vaultByKey.iso_fixed;
  if (d.doc_type === "work_order") return vaultByKey.work_order_fixed;
  return d;
});
const bid1AfterVault = runDeterministicAudit(COMPANY, fixedVaultDocs, bid1Spec, false);
const bid1Ready = runDeterministicAudit(COMPANY, fixedVaultDocs, bid1Spec, true);

// Verify Workflow 2: With Fixed Vault Docs
const bid2Pages = await readPdf(BID_2_PATH);
const bid2Spec = buildTenderSpec(extractTender(bid2Pages), bid2Pages, {
  id: "demo-bid-2",
  fileName: path.basename(BID_2_PATH),
  pdfUrl: "",
  pdfFileId: "demo-bid-2",
});
const bid2Audit = runDeterministicAudit(COMPANY, fixedVaultDocs, bid2Spec, false);

console.log("\n--- WORKFLOW 1 (BHEL Bid_1) ---");
console.log(`Initial Vault: verdict=${bid1Before.overall_verdict} (fail=${bid1Before.fail_count}, verify=${bid1Before.verify_count}, pass=${bid1Before.pass_count})`);
for (const c of bid1Before.checks) console.log(`  [${c.status}] ${c.title}: ${c.takeaway ?? c.explanation_en}`);

console.log(`After Vault Fixes (ISO 2029 + Work Order 24.5L): verdict=${bid1AfterVault.overall_verdict} (fail=${bid1AfterVault.fail_count}, verify=${bid1AfterVault.verify_count}, pass=${bid1AfterVault.pass_count})`);
console.log(`After Packet Builder Declarations Confirmed: verdict=${bid1Ready.overall_verdict} (fail=${bid1Ready.fail_count}, verify=${bid1Ready.verify_count}, pass=${bid1Ready.pass_count})`);

console.log("\n--- WORKFLOW 2 (NTPC Bid_2) ---");
console.log(`Even with Fixed Vault: verdict=${bid2Audit.overall_verdict} (fail=${bid2Audit.fail_count}, verify=${bid2Audit.verify_count}, pass=${bid2Audit.pass_count})`);
for (const c of bid2Audit.checks) console.log(`  [${c.status}] ${c.title}: ${c.takeaway ?? c.explanation_en}`);
console.log(`  ATC Flags detected: ${(bid2Spec.atc_review?.flags ?? []).map((f) => f.kind).join(", ")}`);
console.log(`  ATC Conflicts detected: ${(bid2Spec.atc_review?.conflicts ?? []).map((c) => c.kind).join(", ")}`);
console.log(`  PAN type=${panHolderType(PAN)}, GST state=${gstState(GSTIN)}`);
