import fs from "node:fs";
import path from "node:path";
// Builds the two demo bids in public/samples/. They are made up for the prototype:
// every page says so in its header and footer. The organisation names are only there
// to look like a real GeM bid; neither organisation issued these documents.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function wrapText(text, maxChars = 88) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = "";
  for (const w of words) {
    if ((current + " " + w).trim().length > maxChars) {
      if (current) lines.push(current);
      current = w;
    } else {
      current = current ? current + " " + w : w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawHeaderFooter(page, font, boldFont, bidNumber, buyerShort, pageNum, totalPages, isAtc = false) {
  const { width, height } = page.getSize();
  // Top bar
  page.drawRectangle({
    x: 36,
    y: height - 54,
    width: width - 72,
    height: 28,
    color: isAtc ? rgb(0.49, 0.11, 0.11) : rgb(0.06, 0.12, 0.24),
  });
  page.drawText("SAMPLE FOR DEMO - NOT A REAL GeM BID  |  " + (isAtc ? "BUYER ADDED ATC" : "BID DOCUMENT"), {
    x: 46,
    y: height - 44,
    size: 9,
    font: boldFont,
    color: rgb(1, 1, 1),
  });
  page.drawText(bidNumber, {
    x: width - 160,
    y: height - 44,
    size: 9,
    font: boldFont,
    color: rgb(0.95, 0.78, 0.32),
  });

  // Bottom line + page number
  page.drawLine({
    start: { x: 36, y: 42 },
    end: { x: width - 36, y: 42 },
    thickness: 0.75,
    color: rgb(0.8, 0.84, 0.89),
  });
  page.drawText(`Made-up sample for the GeM-Ready demo. Not issued by ${buyerShort} or GeM.`, {
    x: 36,
    y: 28,
    size: 8,
    font,
    color: rgb(0.45, 0.5, 0.58),
  });
  page.drawText(`Page ${pageNum} of ${totalPages}`, {
    x: width - 105,
    y: 28,
    size: 8.5,
    font: boldFont,
    color: rgb(0.15, 0.2, 0.3),
  });
}

function drawSectionBox(page, font, boldFont, yStart, title, paragraphs, highlight = false) {
  const { width } = page.getSize();
  const boxWidth = width - 72;
  let allLines = [];
  for (const p of paragraphs) {
    allLines.push(...wrapText(p, 86));
    allLines.push("");
  }
  const boxHeight = Math.max(64, 34 + allLines.length * 14);

  page.drawRectangle({
    x: 36,
    y: yStart - boxHeight,
    width: boxWidth,
    height: boxHeight,
    color: highlight ? rgb(1, 0.97, 0.91) : rgb(0.97, 0.98, 0.99),
    borderColor: highlight ? rgb(0.85, 0.47, 0.02) : rgb(0.82, 0.86, 0.91),
    borderWidth: highlight ? 1.4 : 0.8,
  });

  page.drawText(title, {
    x: 48,
    y: yStart - 20,
    size: 10.5,
    font: boldFont,
    color: highlight ? rgb(0.62, 0.24, 0.03) : rgb(0.06, 0.14, 0.28),
  });

  let cursorY = yStart - 38;
  for (const line of allLines) {
    if (line !== "") {
      page.drawText(line, {
        x: 48,
        y: cursorY,
        size: 9.2,
        font,
        color: rgb(0.15, 0.2, 0.28),
      });
    }
    cursorY -= 14;
  }

  return yStart - boxHeight - 14;
}

async function generateBhelPdf(outPath) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const totalPages = 45;
  const bidNumber = "GEM/2026/B/5489210";
  const buyerShort = "BHEL Electronics Division, Bengaluru";

  const specialPages = {
    1: {
      isAtc: false,
      sections: [
        {
          title: "BID DETAILS — SCHEDULE & BUYER SUMMARY",
          highlight: true,
          paragraphs: [
            "Bid Number: GEM/2026/B/5489210   |   Dated: 02-Dec-2026",
            "Item Category: CNC Machined SS-316L Hydraulic Flanges & High-Pressure Manifold Assemblies",
            "Quantity: 450 Sets   |   Estimated Bid Value: INR 48,50,000 (Rs. 48.50 Lakhs)",
            "Ministry/State Name: Ministry of Heavy Industries   |   Organisation: Bharat Heavy Electricals Limited (BHEL)",
            "Office Name: Electronics Division, Mysuru Road, Bengaluru - 560026, Karnataka",
            "Bid End Date/Time: 15-Jan-2027 15:00:00   |   Bid Opening Date/Time: 15-Jan-2027 15:30:00",
          ],
        },
        {
          title: "EMD & MSE / STARTUP PREFERENCE SUMMARY (STANDARD GeM BLOCK)",
          highlight: false,
          paragraphs: [
            "EMD Required: Yes   |   EMD Amount: INR 97,000 (2% of Estimated Value)",
            "MSE Purchase Preference: Yes (15% price band, 25% allocation subject to L1 matching)",
            "Standard MSE EMD Exemption: Micro & Small Enterprises holding valid Udyam Registration are eligible for EMD exemption subject to Buyer ATC terms (Refer Section IV, Page 41).",
          ],
        },
      ],
    },
    3: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 3.1 — BID OFFER VALIDITY & DELIVERY SCHEDULE",
          highlight: true,
          paragraphs: [
            "Bid Offer Validity (From End Date): 90 (Ninety) Days — i.e., valid up to 15-Apr-2027.",
            "Type of Bid: Two Packet Bid (Technical Evaluation followed by Financial Opening).",
            "Delivery Period: 45 Calendar Days from issue of GeM Contract Order at BHEL Central Stores, Bengaluru.",
            "All statutory quality certificates and registrations submitted in Technical Bid must remain valid throughout the Bid Offer Validity period.",
          ],
        },
      ],
    },
    7: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 7.2 — MINIMUM AVERAGE ANNUAL TURNOVER",
          highlight: true,
          paragraphs: [
            "The minimum average annual financial turnover of the bidder during the last three financial years (FY 2023-24, FY 2024-25, FY 2025-26) ending 31st March 2026 should be INR 24.00 Lakhs.",
            "Documentary Evidence: Audited Balance Sheet / Profit & Loss Statement OR a Chartered Accountant (CA) Turnover Certificate carrying a valid 18-digit ICAI UDIN.",
            "MSE Relaxation: Relaxed by 50% (to INR 12.00 Lakhs) for verified MSE OEM manufacturers subject to technical capability.",
          ],
        },
      ],
    },
    12: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 12.1 — PAST PERFORMANCE & SIMILAR WORK ORDERS",
          highlight: true,
          paragraphs: [
            "Bidder or its OEM must have regularly manufactured and supplied same or similar category CNC Machined Hydraulic Flanges / Precision Valves to Central/State Govt, PSU, or Defence organisations for at least 2 (Two) financial years.",
            "Minimum Single Past Order Proof: At least 1 (One) executed purchase order + completion/CRAC certificate of value not less than INR 15.00 Lakhs within the last 3 years.",
          ],
        },
      ],
    },
    18: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 18.4 — MANDATORY STATUTORY & TAX DOCUMENTS",
          highlight: true,
          paragraphs: [
            "1. Udyam Registration Certificate: Must match Manufacturing activity under NIC Code 2812 (Fluid Power Equipment) or 2591 (Machining/Forging of Metal).",
            "2. GSTIN Certificate: Active GST registration in the same legal entity name and PAN.",
            "3. PAN Card: Permanent Account Number matching GeM Seller Profile & CA Turnover Certificate.",
            "4. CA Turnover Certificate with valid UDIN verified on ICAI portal.",
          ],
        },
      ],
    },
    24: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 24.1 — QUALITY MANAGEMENT SYSTEM (ISO 9001:2015)",
          highlight: true,
          paragraphs: [
            "The participating OEM/Manufacturer must hold an active ISO 9001:2015 Quality Management System certificate covering CNC Precision Machining / Hydraulic Components.",
            "CRITICAL VALIDITY RULE: The ISO 9001:2015 certificate must be valid on the Bid End Date (15-Jan-2027) AND remain valid through the Bid Offer Validity period (+90 days, i.e., >= 15-Apr-2027). Expired or near-expiry certificates without valid renewal proof shall lead to technical rejection.",
          ],
        },
      ],
    },
    33: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 33.2 — MANDATORY BID PACKET ASSEMBLY SEQUENCE",
          highlight: true,
          paragraphs: [
            "Technical Bid documents MUST be merged into a single indexed PDF (max 10 MB) in the exact sequence below:",
            "1. Document Checklist & Covering Index",
            "2. Udyam Registration Certificate (MSE Proof)",
            "3. PAN Card & Active GSTIN Certificate",
            "4. CA Audited Turnover Certificate (with ICAI UDIN)",
            "5. Valid ISO 9001:2015 Certificate",
            "6. Past Similar Work Orders & CRAC Proofs",
            "7. Bid Security Declaration (Annexure-A on Company Letterhead)",
            "8. Non-Blacklisting Undertaking (Annexure-B)",
            "9. Make in India (MII) Class-I Local Content Self-Declaration (Annexure-C)",
          ],
        },
      ],
    },
    41: {
      isAtc: true,
      sections: [
        {
          title: "BUYER ADDED ATC — SECTION IV, CLAUSE 14.3 (OVERRIDING PROVISION)",
          highlight: true,
          paragraphs: [
            "CROSS-PAGE ATC OVERRIDE (READ CAREFULLY):",
            "14.3(a) OEM-ONLY MSE EMD EXEMPTION: Notwithstanding generic MSE exemption clauses on Page 1 of the GeM Bid, Traders / Resellers are STRICTLY NOT ELIGIBLE for EMD exemption or MSE Purchase Preference under this BHEL tender. Only Original Equipment Manufacturers (OEMs) classified as 'Manufacturing' on Udyam with matching NIC code may claim EMD exemption.",
            "14.3(b) CERTIFICATE VALIDITY WINDOW: All mandatory quality certificates (ISO 9001:2015) MUST remain valid for at least Bid End Date + Bid Offer Validity (15-Jan-2027 + 90 days = 15-Apr-2027). Certificates expiring before 15-Apr-2027 will be marked NON-COMPLIANT.",
            "14.3(c) MANDATORY BID SECURITY DECLARATION: Even EMD-exempt MSE OEMs MUST upload signed Annexure-A (Bid Security Declaration) failing which the bid will be summarily rejected.",
          ],
        },
      ],
    },
    43: {
      isAtc: true,
      sections: [
        {
          title: "ANNEXURE-A, B, C — PRESCRIBED UNDERTAKING FORMATS",
          highlight: false,
          paragraphs: [
            "Annexure-A: Bid Security Declaration accepting 1-year debarment if bid is withdrawn during validity.",
            "Annexure-B: Non-Blacklisting & Non-Debarment Self-Declaration across Central/State PSUs and GeM.",
            "Annexure-C: Public Procurement (Preference to Make in India) Class-I Local Supplier (>50% Local Content) Declaration.",
          ],
        },
      ],
    },
  };

  for (let i = 1; i <= totalPages; i++) {
    const page = pdfDoc.addPage([595.28, 841.89]); // A4
    const spec = specialPages[i];
    const isAtc = spec ? spec.isAtc : i >= 38;
    drawHeaderFooter(page, font, boldFont, bidNumber, buyerShort, i, totalPages, isAtc);

    let y = 765;
    if (spec) {
      for (const sec of spec.sections) {
        y = drawSectionBox(page, font, boldFont, y, sec.title, sec.paragraphs, sec.highlight);
      }
    } else {
      const sectionLabel = isAtc
        ? `BUYER ADDITIONAL TERMS & CONDITIONS (ATC) — PART ${i - 37}`
        : `GeM GENERAL TERMS & CONDITIONS (GTC) — TECHNICAL SPECIFICATION CLAUSE ${i}.0`;
      drawSectionBox(
        page,
        font,
        boldFont,
        y,
        sectionLabel,
        [
          `Standard GeM Bid Clause ${i}.1: All material supplied under Bid ${bidNumber} shall conform to ASTM A182 F316L / IS 2062 dimensional tolerances and ultrasonic NDT test reports.`,
          `Clause ${i}.2: Inspection shall be carried out at BHEL Bengaluru Electronics Division upon receipt. Rejected lots must be replaced within 15 days at seller cost.`,
          `Clause ${i}.3: Warranty period of 24 months from date of commissioning or 30 months from date of dispatch, whichever is earlier, applies uniformly across all 450 assemblies.`,
        ],
        false
      );
    }
  }

  const bytes = await pdfDoc.save();
  fs.writeFileSync(outPath, bytes);
}

async function generateHalPdf(outPath) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const totalPages = 22;
  const bidNumber = "GEM/2026/B/5510384";
  const buyerShort = "HAL Aircraft Division, Nashik";

  const specialPages = {
    1: {
      isAtc: false,
      sections: [
        {
          title: "BID DETAILS — HAL NASHIK PROCUREMENT",
          highlight: true,
          paragraphs: [
            "Bid Number: GEM/2026/B/5510384   |   Dated: 01-Dec-2026",
            "Item Category: Pneumatic Directional Control Valves & CNC Valve Blocks (200 Units)",
            "Estimated Value: INR 36,00,000 (Rs. 36.00 Lakhs)   |   Buyer: Hindustan Aeronautics Limited (HAL), Nashik",
            "Bid End Date: 08-Jan-2027 14:00:00   |   Bid Offer Validity: 60 Days (Valid till 09-Mar-2027)",
            "EMD Amount: INR 72,000 (MSE Udyam OEM Exempted)",
          ],
        },
      ],
    },
    5: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 5.1 — TURNOVER & PAST PERFORMANCE",
          highlight: true,
          paragraphs: [
            "Minimum Average Annual Financial Turnover (Last 3 FYs): INR 18.00 Lakhs.",
            "Past Experience Required: 2 Years in Pneumatic/Hydraulic Valve Manufacturing with minimum 1 similar order >= INR 10.00 Lakhs.",
          ],
        },
      ],
    },
    11: {
      isAtc: false,
      sections: [
        {
          title: "CLAUSE 11.2 — STATUTORY & QUALITY COMPLIANCE",
          highlight: true,
          paragraphs: [
            "Mandatory: Active Udyam (Manufacturing), PAN, GSTIN, CA Turnover Certificate with UDIN, and ISO 9001:2015 valid through 09-Mar-2027.",
          ],
        },
      ],
    },
    18: {
      isAtc: true,
      sections: [
        {
          title: "BUYER ADDED ATC — PACKET SEQUENCE & DECLARATIONS",
          highlight: true,
          paragraphs: [
            "Submit single merged PDF containing: 1. Cover Index, 2. Udyam, 3. PAN/GST, 4. CA Turnover, 5. ISO 9001, 6. Past Work Order, 7. Bid Security Declaration, 8. Non-Blacklisting Declaration, 9. MII Local Content Declaration.",
          ],
        },
      ],
    },
  };

  for (let i = 1; i <= totalPages; i++) {
    const page = pdfDoc.addPage([595.28, 841.89]);
    const spec = specialPages[i];
    const isAtc = spec ? spec.isAtc : i >= 17;
    drawHeaderFooter(page, font, boldFont, bidNumber, buyerShort, i, totalPages, isAtc);
    let y = 765;
    if (spec) {
      for (const sec of spec.sections) {
        y = drawSectionBox(page, font, boldFont, y, sec.title, sec.paragraphs, sec.highlight);
      }
    } else {
      drawSectionBox(
        page,
        font,
        boldFont,
        y,
        `HAL STANDARD TENDER CLAUSE ${i}.0`,
        [
          `Standard Clause ${i}.1: Pneumatic control valves must undergo 10-bar hydrostatic & leak proof bench testing prior to dispatch to HAL Nashik.`,
          `Clause ${i}.2: All packing must comply with Defence Aerospace moisture-barrier standards.`,
        ],
        false
      );
    }
  }

  const bytes = await pdfDoc.save();
  fs.writeFileSync(outPath, bytes);
}

const outDir = path.join(process.cwd(), "public", "samples");
fs.mkdirSync(outDir, { recursive: true });
await generateBhelPdf(path.join(outDir, "gem-bid-5489210.pdf"));
await generateHalPdf(path.join(outDir, "gem-bid-5510384.pdf"));
console.log("Generated sample GeM PDFs in public/samples/");
