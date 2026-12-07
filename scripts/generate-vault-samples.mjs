import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function loadDotEnv(file = ".env.local") {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || m[1].startsWith("#")) continue;
    let val = m[2];
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(m[1] in process.env)) process.env[m[1]] = val;
  }
}

const DOCS = [
  {
    id: "doc-udyam",
    doc_type: "udyam",
    title: "Udyam Registration Certificate (MSE)",
    file_name: "Udyam_SriLakshmi_2026.pdf",
    issue_date: "2022-05-14",
    expiry_date: null,
    udin_number: null,
    verified_by_user: true,
    extracted_summary: "Micro/Small Enterprise · Manufacturing · NIC 2812, 2591",
    extracted_nic_codes: ["2812", "2591"],
    enterprise_type: "Small",
    major_activity: "Manufacturing",
    accent: rgb(0.11, 0.26, 0.2),
    badge: "MINISTRY OF MSME · UDYAM REGISTRATION",
    heading: "Udyam Registration Certificate",
    lines: [
      "Udyam Registration Number: UDYAM-KR-03-0048192",
      "Name of Enterprise: Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "Type of Enterprise: Small Enterprise",
      "Major Activity: Manufacturing",
      "NIC Codes: 2812 (Fluid Power Equipment), 2591 (Forging & Machining)",
      "Date of Udyam Registration: 14-05-2022",
      "Registered Unit: Plot 42-B, Peenya Industrial Area Phase II, Bengaluru - 560058",
    ],
  },
  {
    id: "doc-pan",
    doc_type: "pan",
    title: "Company PAN Card",
    file_name: "PAN_AABCS4821K.pdf",
    issue_date: "2019-08-20",
    expiry_date: null,
    udin_number: null,
    verified_by_user: true,
    extracted_summary: "PAN: AABCS4821K · Sri Lakshmi Precision Engineering Pvt. Ltd.",
    extracted_pan: "AABCS4821K",
    accent: rgb(0.13, 0.22, 0.36),
    badge: "INCOME TAX DEPARTMENT · GOVT. OF INDIA",
    heading: "Permanent Account Number (PAN) Record",
    lines: [
      "Permanent Account Number (PAN): AABCS4821K",
      "Name of Company: Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "Entity Category: Company (4th character C)",
      "Date of Incorporation: 20-08-2019",
      "Status: Active & Verified",
    ],
  },
  {
    id: "doc-gst",
    doc_type: "gst",
    title: "GST Registration Certificate (REG-06)",
    file_name: "GSTIN_29AABCS4821K1Z5.pdf",
    issue_date: "2020-04-01",
    expiry_date: null,
    udin_number: null,
    verified_by_user: true,
    extracted_summary: "GSTIN: 29AABCS4821K1Z5 · Active · Karnataka",
    extracted_gstin: "29AABCS4821K1Z5",
    accent: rgb(0.11, 0.26, 0.2),
    badge: "GOODS AND SERVICES TAX · FORM GST REG-06",
    heading: "Registration Certificate (Form GST REG-06)",
    lines: [
      "GSTIN: 29AABCS4821K1Z5",
      "Legal Name of Business: Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "Constitution of Business: Private Limited Company",
      "State Jurisdiction: Karnataka (Code 29)",
      "Date of Registration: 01-04-2020",
      "Principal Place of Business: Peenya Industrial Area Phase II, Bengaluru - 560058",
    ],
  },
  {
    id: "doc-ca",
    doc_type: "ca_turnover",
    title: "CA Turnover Certificate (3 FYs)",
    file_name: "CA_Turnover_FY24_26_UDIN.pdf",
    issue_date: "2026-09-18",
    expiry_date: "2027-09-30",
    udin_number: "26214890BGHJKL4129",
    verified_by_user: true,
    extracted_summary: "3-FY Avg Turnover: ₹64.20 Lakhs · ICAI UDIN: 26214890BGHJKL4129",
    turnover_lakhs: 64.2,
    accent: rgb(0.18, 0.14, 0.12),
    badge: "CHARTERED ACCOUNTANT CERTIFICATE · ICAI UDIN",
    heading: "Annual Financial Turnover Certificate (Last 3 FYs)",
    lines: [
      "Name of Enterprise: Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "PAN: AABCS4821K  |  GSTIN: 29AABCS4821K1Z5",
      "FY 2023-24 Turnover: INR 55.40 Lakhs",
      "FY 2024-25 Turnover: INR 63.80 Lakhs",
      "FY 2025-26 Turnover: INR 73.40 Lakhs",
      "Average Annual Financial Turnover: INR 64.20 Lakhs",
      "UDIN Number: 26214890BGHJKL4129",
      "Issued On: 18-09-2026  |  Valid Until: 30-09-2027",
    ],
  },
  {
    id: "doc-iso",
    doc_type: "iso",
    title: "ISO 9001:2015 Certificate",
    file_name: "ISO_9001_2015_Certificate.pdf",
    issue_date: "2024-03-21",
    expiry_date: "2027-03-20",
    udin_number: null,
    verified_by_user: true,
    extracted_summary: "Scope: CNC Precision Machining & Hydraulic Assemblies · Valid through 20-Mar-2027",
    accent: rgb(0.55, 0.25, 0.12),
    badge: "QUALITY MANAGEMENT SYSTEM · ISO 9001:2015",
    heading: "ISO 9001:2015 Certificate of Registration",
    lines: [
      "This is to certify that Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "Scope of Certification: CNC Precision Machining & Hydraulic Assemblies",
      "Standard: ISO 9001:2015 Quality Management System",
      "Certificate Number: QMS-IN-2024-90184",
      "Issue Date: 21-03-2024",
      "Expiry Date: 20-03-2027",
    ],
  },
  {
    id: "doc-work-order",
    doc_type: "work_order",
    title: "PSU Work Order & CRAC (sample)",
    file_name: "Sample_PSU_PO_CRAC_18_5L.pdf",
    issue_date: "2025-11-10",
    expiry_date: null,
    udin_number: null,
    verified_by_user: false,
    extracted_summary: "Order Value: ₹18.50 Lakhs (sample PSU buyer) · CRAC verification pending",
    work_order_value_lakhs: 18.5,
    buyer_name: "Sample PSU buyer, Bengaluru",
    accent: rgb(0.24, 0.25, 0.24),
    badge: "PURCHASE ORDER & WORK ORDER · CRAC PROOF",
    heading: "Executed PSU Purchase Order & Supply Summary",
    lines: [
      "Contract / Purchase Order No: GEMC-511687790123456",
      "Buyer Name: Sample PSU buyer, Bengaluru",
      "Supplier Name: Sri Lakshmi Precision Engineering Pvt. Ltd.",
      "Item Description: SS-316L Hydraulic Manifolds & Precision Flanges",
      "Total Order Value: INR 18.50 Lakhs",
      "Dated: 10-11-2025",
      "Acceptance Status: Delivery completed; final CRAC sign-off pending review",
    ],
  },
];

async function renderSamplePdf(spec) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();

  // Warm sand-beige paper tint
  page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.985, 0.975, 0.95) });

  // Outer border
  page.drawRectangle({
    x: 34,
    y: 44,
    width: width - 68,
    height: height - 88,
    borderColor: spec.accent,
    borderWidth: 2,
    color: rgb(0.996, 0.992, 0.98),
  });

  // Top header ribbon
  page.drawRectangle({ x: 34, y: height - 108, width: width - 68, height: 64, color: spec.accent });
  page.drawText(spec.badge, { x: 52, y: height - 72, size: 10, font: bold, color: rgb(0.96, 0.94, 0.88) });
  page.drawText("SAMPLE FOR DEMO - NOT AN OFFICIAL GOVERNMENT CERTIFICATE", {
    x: 52,
    y: height - 92,
    size: 8.5,
    font,
    color: rgb(0.88, 0.86, 0.78),
  });

  // Title
  page.drawText(spec.heading, { x: 52, y: height - 150, size: 18, font: bold, color: rgb(0.08, 0.09, 0.08) });
  page.drawLine({
    start: { x: 52, y: height - 164 },
    end: { x: width - 52, y: height - 164 },
    thickness: 1,
    color: rgb(0.86, 0.83, 0.77),
  });

  // Structured details block
  let y = height - 205;
  for (const line of spec.lines) {
    page.drawRectangle({
      x: 52,
      y: y - 14,
      width: width - 104,
      height: 36,
      color: rgb(0.97, 0.955, 0.92),
      borderColor: rgb(0.89, 0.86, 0.8),
      borderWidth: 0.75,
    });
    page.drawText(line, { x: 64, y: y, size: 11, font: bold, color: rgb(0.12, 0.14, 0.13) });
    y -= 50;
  }

  // Footer
  page.drawText(`Generated sample PDF for GeM-Ready Master Vault (${spec.file_name})`, {
    x: 52,
    y: 66,
    size: 8.5,
    font,
    color: rgb(0.45, 0.43, 0.39),
  });

  return Buffer.from(await pdf.save());
}

async function uploadToSupabaseStorage(supabaseUrl, key, bucket, objectPath, bytes) {
  const url = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/${bucket}/${objectPath}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "content-type": "application/pdf",
      "x-upsert": "true",
    },
    body: bytes,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Storage upload failed for ${objectPath} (${res.status}): ${errText}`);
  }
}

async function main() {
  loadDotEnv(".env.local");
  const outDir = path.join(process.cwd(), "public", "samples", "vault");
  fs.mkdirSync(outDir, { recursive: true });

  const upload = process.argv.includes("--upload");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const manifest = [];
  for (const spec of DOCS) {
    const bytes = await renderSamplePdf(spec);
    const outPath = path.join(outDir, spec.file_name);
    fs.writeFileSync(outPath, bytes);
    const storagePath = `samples/${spec.file_name}`;
    const sizeKb = Math.max(1, Math.round(bytes.byteLength / 1024));

    if (upload) {
      if (!supabaseUrl || !supabaseKey) {
        throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or key in .env.local");
      }
      await uploadToSupabaseStorage(supabaseUrl, supabaseKey, "gem-vault", storagePath, bytes);
      console.log(`Uploaded to Supabase Storage: gem-vault/${storagePath} (${sizeKb} KB)`);
    } else {
      console.log(`Generated ${outPath} (${sizeKb} KB)`);
    }

    manifest.push({
      id: spec.id,
      doc_type: spec.doc_type,
      title: spec.title,
      file_name: spec.file_name,
      file_size_kb: sizeKb,
      issue_date: spec.issue_date,
      expiry_date: spec.expiry_date,
      udin_number: spec.udin_number,
      verified_by_user: spec.verified_by_user,
      extracted_summary: spec.extracted_summary,
      ...(spec.extracted_nic_codes ? { extracted_nic_codes: spec.extracted_nic_codes } : {}),
      ...(spec.enterprise_type ? { enterprise_type: spec.enterprise_type } : {}),
      ...(spec.major_activity ? { major_activity: spec.major_activity } : {}),
      ...(spec.extracted_pan ? { extracted_pan: spec.extracted_pan } : {}),
      ...(spec.extracted_gstin ? { extracted_gstin: spec.extracted_gstin } : {}),
      ...(spec.turnover_lakhs !== undefined ? { turnover_lakhs: spec.turnover_lakhs } : {}),
      ...(spec.work_order_value_lakhs !== undefined ? { work_order_value_lakhs: spec.work_order_value_lakhs } : {}),
      ...(spec.buyer_name ? { buyer_name: spec.buyer_name } : {}),
      mime: "application/pdf",
      storage_bucket: "gem-vault",
      storage_path: storagePath,
      storage_url: `/api/vault/files?bucket=gem-vault&path=${encodeURIComponent(storagePath)}`,
      extracted_text: spec.lines.join("\n"),
    });
  }

  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
