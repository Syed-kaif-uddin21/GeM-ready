import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const OUT_PATH = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "GeM-Ready_Complete_Presentation_Guide.pdf"
);

const W = 595.28; // A4 portrait
const H = 841.89;
const ML = 42;
const MR = 42;
const CW = W - ML - MR;
const TOP = H - 58;
const BOT = 48;

const C = {
  forest: rgb(0.106, 0.263, 0.196), // #1B4332
  forestDark: rgb(0.067, 0.15, 0.115),
  sand: rgb(0.98, 0.969, 0.941), // #FAF7F0
  card: rgb(0.992, 0.984, 0.969), // #FDFBF7
  well: rgb(0.937, 0.91, 0.863), // #EFE8DC
  border: rgb(0.84, 0.808, 0.745), // #D7CEBC
  ink: rgb(0.067, 0.075, 0.071), // #111312
  body: rgb(0.18, 0.195, 0.185),
  muted: rgb(0.353, 0.341, 0.31), // #5A574F
  red: rgb(0.725, 0.22, 0.161), // #B93829
  redBg: rgb(0.992, 0.949, 0.949),
  amber: rgb(0.706, 0.325, 0.035), // #B45309
  amberBg: rgb(0.996, 0.965, 0.906),
  greenBg: rgb(0.922, 0.961, 0.937),
  mint: rgb(0.584, 0.835, 0.698), // #95D5B2
  white: rgb(1, 1, 1),
};

function safe(text) {
  return String(text ?? "")
    .replaceAll("₹", "Rs. ")
    .replaceAll("•", "-")
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replaceAll("’", "'")
    .replaceAll("‘", "'")
    .replaceAll("“", '"')
    .replaceAll("”", '"')
    .replaceAll("→", "->")
    .replaceAll("↗", "->")
    .replaceAll("≥", ">=")
    .replaceAll("≤", "<=")
    .replaceAll("≠", "!=")
    .replaceAll("·", "|")
    .replaceAll("`", "")
    .replace(/[^\x20-\xFF]/g, " ");
}

function wrapText(str, font, size, maxWidth) {
  const paragraphs = safe(str).split("\n");
  const lines = [];
  for (const para of paragraphs) {
    const clean = para.replace(/\s+/g, " ").trim();
    if (!clean) {
      lines.push("");
      continue;
    }
    const words = clean.split(" ");
    let current = "";
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        if (font.widthOfTextAtSize(word, size) > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, size) <= maxWidth) {
              chunk += ch;
            } else {
              lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [""];
}

class DocWriter {
  constructor(pdf, fonts) {
    this.pdf = pdf;
    this.f = fonts.regular;
    this.b = fonts.bold;
    this.m = fonts.mono;
    this.page = null;
    this.y = TOP;
    this.sectionLabel = "Overview";
  }

  newPage(sectionLabel = this.sectionLabel) {
    this.sectionLabel = sectionLabel;
    this.page = this.pdf.addPage([W, H]);
    this.page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 1, 1) });
    // Subtle header bar
    this.page.drawRectangle({ x: 0, y: H - 36, width: W, height: 36, color: C.sand });
    this.page.drawLine({ start: { x: 0, y: H - 36 }, end: { x: W, y: H - 36 }, thickness: 0.75, color: C.border });
    this.page.drawText(safe("GeM-Ready | Presentation & Product Defense Guide"), {
      x: ML,
      y: H - 23,
      size: 8.5,
      font: this.b,
      color: C.forest,
    });
    const rLabel = safe(sectionLabel);
    const rw = this.f.widthOfTextAtSize(rLabel, 8.5);
    this.page.drawText(rLabel, {
      x: W - MR - rw,
      y: H - 23,
      size: 8.5,
      font: this.f,
      color: C.muted,
    });
    this.y = TOP;
  }

  ensure(heightNeeded) {
    if (!this.page || this.y - heightNeeded < BOT) {
      this.newPage();
    }
  }

  coverPage() {
    this.page = this.pdf.addPage([W, H]);
    this.page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: C.forest });
    this.page.drawRectangle({ x: 0, y: 0, width: W, height: 270, color: C.sand });
    this.page.drawLine({ start: { x: 0, y: 270 }, end: { x: W, y: 270 }, thickness: 2, color: C.mint });

    // Badge
    this.page.drawRectangle({ x: ML, y: H - 110, width: 230, height: 24, color: C.forestDark });
    this.page.drawText(safe("PRESENTATION REVIEW STUDY GUIDE"), {
      x: ML + 12,
      y: H - 102,
      size: 9,
      font: this.b,
      color: C.mint,
    });

    const titleLines = wrapText("GeM-Ready: Complete Product, Business & Technical Guide", this.b, 27, CW);
    let ty = H - 165;
    for (const line of titleLines) {
      this.page.drawText(line, { x: ML, y: ty, size: 27, font: this.b, color: C.white });
      ty -= 34;
    }

    const subLines = wrapText(
      "Everything you need to explain during the review: Login & Security, Onboarding, Master Vault & Indian Business Certificates (Udyam, PAN, GSTIN, NIC, UDIN, ISO 9001, CRAC), New Bid Extraction Columns, Deterministic Audit Rules, Slide-Over PDF Proof, Legal Buyer ATC Representations, Packet Builder Deep Dive, and Anticipated Q&A.",
      this.f,
      11.5,
      CW
    );
    let sy = ty - 16;
    for (const line of subLines) {
      this.page.drawText(line, { x: ML, y: sy, size: 11.5, font: this.f, color: C.sand });
      sy -= 17;
    }

    // Key Promise Cards inside Dark Hero
    const highlights = [
      ["Zero AI Guessing", "100% deterministic regex + fixed compliance rules tied to exact bid page & clause quotes."],
      ["Plain-English Compliance", "Translates legal tender jargon into GO / NO-GO decisions in English, Kannada & Hindi."],
      ["Submission-Ready Packet", "Stitches Vault docs + statutory declarations in the exact order & 10 MB limit GeM demands."],
    ];
    let cy = sy - 26;
    for (const [k, v] of highlights) {
      this.page.drawRectangle({ x: ML, y: cy - 42, width: CW, height: 48, color: C.forestDark });
      this.page.drawText(safe(k), { x: ML + 14, y: cy - 10, size: 10.5, font: this.b, color: C.mint });
      this.page.drawText(safe(v), { x: ML + 14, y: cy - 28, size: 9, font: this.f, color: C.white });
      cy -= 58;
    }

    // Bottom Sand Area: Table of Contents summary
    this.page.drawText(safe("WHAT THIS GUIDE COVERS (10 PARTS)"), {
      x: ML,
      y: 238,
      size: 10,
      font: this.b,
      color: C.forest,
    });
    const toc = [
      "1. The Elevator Pitch: Problem, User & Core Philosophy",
      "2. Plain-English Business Glossary (GeM, Udyam/MSE, NIC, PAN, GSTIN, UDIN, ISO, CRAC, EMD, ATC)",
      "3. Screen 1 & 2: Login (/login) & Company Onboarding (/onboarding) - Why & How",
      "4. Screen 3: Master Vault (Vault Tab) - OCR, Security Storage, Filters & Reminders",
      "5. Screen 4: New Bid Upload (New Bid Tab) - Every Extracted Column Explained & Justified",
      "6. Screen 5: Audit Page (Audit Tab) - All 11 Rules, Buttons, PDF Drawer & ATC Representation",
      "7. Screen 6: Packet Builder (Packet Tab) - Deep Dive on Legal Citations, Merge Logic & Real GeM Use",
      "8. Live Demo Walkthrough (Workflow 1 Fix->GO vs Workflow 2 Structural + Illegal ATC)",
      "9. Hard Reviewer Q&A: 10 Questions Reviewers Always Ask (+ Sharp Answers)",
    ];
    let jy = 216;
    for (const item of toc) {
      this.page.drawText(safe(item), { x: ML, y: jy, size: 9.2, font: this.f, color: C.ink });
      jy -= 18;
    }
  }

  sectionHeading(num, title, subtitle) {
    this.newPage(`${num}. ${title}`);
    this.page.drawRectangle({ x: ML, y: this.y - 42, width: CW, height: 48, color: C.forest });
    this.page.drawText(safe(`SECTION ${num}`), {
      x: ML + 14,
      y: this.y - 12,
      size: 8.5,
      font: this.b,
      color: C.mint,
    });
    this.page.drawText(safe(title), {
      x: ML + 14,
      y: this.y - 31,
      size: 14.5,
      font: this.b,
      color: C.white,
    });
    this.y -= 58;
    if (subtitle) {
      this.para(subtitle, { color: C.muted, size: 9.8 });
    }
  }

  h2(title) {
    this.ensure(34);
    this.y -= 6;
    this.page.drawRectangle({ x: ML, y: this.y - 3, width: 3.5, height: 14, color: C.forest });
    this.page.drawText(safe(title), { x: ML + 10, y: this.y, size: 12, font: this.b, color: C.forest });
    this.y -= 20;
  }

  h3(title) {
    this.ensure(24);
    this.y -= 3;
    this.page.drawText(safe(title), { x: ML, y: this.y, size: 10.2, font: this.b, color: C.ink });
    this.y -= 15;
  }

  para(text, opts = {}) {
    const size = opts.size ?? 9.5;
    const font = opts.bold ? this.b : this.f;
    const color = opts.color ?? C.body;
    const lh = opts.lh ?? size + 4.5;
    const indent = opts.indent ?? 0;
    const lines = wrapText(text, font, size, CW - indent);
    for (const line of lines) {
      this.ensure(lh + 4);
      this.page.drawText(line, { x: ML + indent, y: this.y, size, font, color });
      this.y -= lh;
    }
    this.y -= opts.after ?? 5;
  }

  bullet(lead, text, opts = {}) {
    const size = opts.size ?? 9.4;
    const lh = size + 4.2;
    const full = lead ? `${lead}: ${text}` : text;
    const lines = wrapText(full, this.f, size, CW - 16);
    this.ensure(Math.min(lines.length * lh + 4, 48));
    this.page.drawCircle({ x: ML + 5, y: this.y + 3.2, size: 2, color: opts.dotColor ?? C.forest });
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) this.ensure(lh + 4);
      if (i === 0 && lead) {
        const prefixText = safe(`${lead}:`);
        const pw = this.b.widthOfTextAtSize(prefixText, size) + 4;
        if (pw < CW - 40 && lines[0].startsWith(prefixText)) {
          this.page.drawText(prefixText, { x: ML + 14, y: this.y, size, font: this.b, color: C.ink });
          this.page.drawText(lines[0].slice(prefixText.length).trimStart(), {
            x: ML + 14 + pw,
            y: this.y,
            size,
            font: this.f,
            color: C.body,
          });
        } else {
          this.page.drawText(lines[0], { x: ML + 14, y: this.y, size, font: this.f, color: C.body });
        }
      } else {
        this.page.drawText(lines[i], { x: ML + 14, y: this.y, size, font: this.f, color: C.body });
      }
      this.y -= lh;
    }
    this.y -= 3;
  }

  callout(title, body, tone = "sand") {
    const bg = tone === "green" ? C.greenBg : tone === "amber" ? C.amberBg : tone === "red" ? C.redBg : C.sand;
    const bar = tone === "green" ? C.forest : tone === "amber" ? C.amber : tone === "red" ? C.red : C.forest;
    const lines = wrapText(body, this.f, 9.2, CW - 28);
    const boxH = 26 + lines.length * 13.5 + 8;
    this.ensure(boxH + 6);
    this.page.drawRectangle({ x: ML, y: this.y - boxH + 10, width: CW, height: boxH, color: bg, borderColor: C.border, borderWidth: 0.6 });
    this.page.drawRectangle({ x: ML, y: this.y - boxH + 10, width: 3.5, height: boxH, color: bar });
    this.page.drawText(safe(title), { x: ML + 12, y: this.y - 6, size: 9.6, font: this.b, color: bar });
    let by = this.y - 22;
    for (const l of lines) {
      this.page.drawText(l, { x: ML + 12, y: by, size: 9.2, font: this.f, color: C.ink });
      by -= 13.5;
    }
    this.y -= boxH + 8;
  }

  table(headers, rows, colRatios, opts = {}) {
    const colWidths = colRatios.map((r) => Math.floor(r * CW));
    const padX = opts.padX ?? 6;
    const fontSize = opts.fontSize ?? 8.4;
    const lh = opts.lh ?? 11.4;
    const rowPadY = opts.rowPadY ?? 8;

    const headerLines = headers.map((h, i) => wrapText(h, this.b, 8.2, colWidths[i] - padX * 2));
    const headerMax = Math.max(...headerLines.map((l) => l.length));
    const headerH = Math.max(20, headerMax * 11 + 8);

    const drawHeader = () => {
      this.ensure(headerH + 18);
      this.page.drawRectangle({ x: ML, y: this.y - headerH + 6, width: CW, height: headerH, color: C.forest });
      let x = ML;
      headerLines.forEach((lines, i) => {
        let hy = this.y - 6;
        for (const l of lines) {
          this.page.drawText(l, { x: x + padX, y: hy, size: 8.2, font: this.b, color: C.white });
          hy -= 11;
        }
        x += colWidths[i];
      });
      this.y -= headerH;
    };

    drawHeader();

    rows.forEach((row, rIdx) => {
      const cellLines = row.map((cell, cIdx) =>
        wrapText(cell, cIdx === 0 ? this.b : this.f, fontSize, colWidths[cIdx] - padX * 2)
      );
      const maxLines = Math.max(...cellLines.map((l) => l.length));
      const rowH = Math.max(18, maxLines * lh + rowPadY);

      if (this.y - rowH < BOT) {
        this.newPage();
        drawHeader();
      }

      this.page.drawRectangle({
        x: ML,
        y: this.y - rowH + 6,
        width: CW,
        height: rowH,
        color: rIdx % 2 === 0 ? C.card : C.sand,
        borderColor: C.border,
        borderWidth: 0.5,
      });

      let x = ML;
      cellLines.forEach((lines, cIdx) => {
        let cy = this.y - 6;
        for (const l of lines) {
          this.page.drawText(l, {
            x: x + padX,
            y: cy,
            size: fontSize,
            font: cIdx === 0 ? this.b : this.f,
            color: cIdx === 0 ? C.ink : C.body,
          });
          cy -= lh;
        }
        x += colWidths[cIdx];
      });
      this.y -= rowH;
    });

    this.y -= 6;
  }

  stampFooters() {
    const pages = this.pdf.getPages();
    const total = pages.length;
    pages.forEach((p, idx) => {
      if (idx === 0) return; // Cover already styled
      p.drawLine({ start: { x: ML, y: 34 }, end: { x: W - MR, y: 34 }, thickness: 0.6, color: C.border });
      p.drawText(safe("GeM-Ready Presentation Defense & Product Reference Manual"), {
        x: ML,
        y: 20,
        size: 8,
        font: this.f,
        color: C.muted,
      });
      const pn = safe(`Page ${idx + 1} of ${total}`);
      const pw = this.b.widthOfTextAtSize(pn, 8);
      p.drawText(pn, { x: W - MR - pw, y: 20, size: 8, font: this.b, color: C.forest });
    });
  }
}

async function generate() {
  const pdf = await PDFDocument.create();
  pdf.setTitle("GeM-Ready: Complete Presentation, Business & Technical Study Guide");
  pdf.setAuthor("GeM-Ready Engineering");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const d = new DocWriter(pdf, { regular, bold, mono });

  d.coverPage();

  // =========================================================================
  // SECTION 1: ELEVATOR PITCH & WHY IT EXISTS
  // =========================================================================
  d.sectionHeading(
    "1",
    "The Big Picture: Problem, Solution & Core Philosophy",
    "Use this 60-second explanation to open your presentation cleanly before showing the demo."
  );

  d.h2("What Problem Does GeM-Ready Solve?");
  d.para(
    "On India's Government e-Marketplace (GeM - gem.gov.in), government departments, PSUs (like BHEL, HAL, NTPC), and ministries buy crores of rupees worth of goods from Indian businesses. Most GeM tenders follow a Two-Packet System: first, the buyer opens your Technical Bid (your company certificates and eligibility proof). ONLY if you pass every technical rule does the buyer open your Financial Bid (your price)."
  );
  d.para(
    "In real life, small Indian MSMEs lose bids before anyone even sees their price - often getting disqualified or having their EMD money stuck - because of invisible paperwork traps buried inside 30 to 60-page bilingual bid PDFs:"
  );
  d.bullet("Hidden expiry math", "An ISO 9001 certificate that is valid today still disqualifies a bid if it expires inside the buyer's 90-day or 120-day Bid Offer Validity window.");
  d.bullet("Silent ATC overrides", "GeM summary fields on Page 1 may say 'MSE Exemption: Yes', while a buyer-written paragraph on Page 28 ('Additional Terms & Conditions / ATC') cancels that exemption or doubles the turnover requirement.");
  d.bullet("Identity & code mismatches", "A small typo between PAN and GSTIN, or bidding under the wrong 4-digit NIC code, or submitting an order below threshold triggers instant technical rejection.");
  d.bullet("Illegal buyer clauses", "Buyers sometimes insert clauses banned by GeM's own rules (e.g., naming a specific brand, demanding couriered physical documents, or asking for pre-bid samples) which a seller can challenge within 4 days if caught early.");
  d.bullet("Disorganized bid packets", "Uploading certificates in the wrong sequence, missing an unsigned Annexure declaration, or crossing GeM's 10 MB PDF limit gets bids thrown out at Level-1 scrutiny.");

  d.h2("How GeM-Ready Solves It (End-to-End Flow)");
  d.para(
    "GeM-Ready is a deterministic pre-bid compliance & submission workspace for MSMEs. You set up your verified Company Vault once, drop any GeM Bid PDF into New Bid, immediately see a binary GO / NO-GO checklist tied to exact page quotes, fix missing certificates or challenge illegal ATC clauses, and merge your final single-PDF technical bid packet in the exact sequence the buyer requires."
  );

  d.callout(
    "Why Deterministic Rules Instead of ChatGPT / AI? (Your Strongest Reviewer Talking Point)",
    "When compliance determines whether a business wins a Rs. 50 lakh contract or loses Rs. 2 lakh in EMD, 'probably passes' from an LLM is dangerous. An LLM can hallucinate numbers or silently guess missing values. GeM-Ready uses deterministic regex pattern matching and hard-coded compliance rules (rulesEngine.ts): every result cites the exact page and verbatim sentence from the PDF, and if a number cannot be read with certainty, it returns VERIFY ('Needs Review') or asks the seller to confirm - never a fake PASS.",
    "green"
  );

  // =========================================================================
  // SECTION 2: PLAIN-ENGLISH BUSINESS & GOVERNMENT GLOSSARY
  // =========================================================================
  d.sectionHeading(
    "2",
    "Plain-English Business Glossary (Every Term Explained)",
    "Simple definitions of every Indian government procurement, tax, and compliance term used across GeM-Ready."
  );

  d.table(
    ["Term", "What It Means in Plain English", "Why GeM-Ready Checks or Needs It"],
    [
      ["GeM (gem.gov.in)", "Government e-Marketplace: the mandatory national portal where Central/State ministries and PSUs purchase goods and services.", "Every GeM bid follows standard Bid Details + Buyer ATC + Disclaimer rules that GeM-Ready parses automatically."],
      ["Two-Packet Bid", "Bids split into Technical Bid (eligibility PDFs) first, Financial Bid (price) second. Failing Technical disqualifies you automatically.", "GeM-Ready protects your Technical Bid readiness before you lock funds or submit."],
      ["Udyam Registration (MSME / MSE)", "Official Ministry of MSME certificate classifying a business as Micro, Small, or Medium, and its Major Activity (Manufacturing, Services, or Trading).", "MSEs receive huge GeM benefits: EMD fee exemption, turnover/experience relaxations, and 25% Purchase Preference at L1+15%."],
      ["NIC Code", "4-digit National Industrial Classification code inside Udyam (e.g., 2812 = Fluid Power Equipment, 2591 = Forging, 3101 = Switchgear).", "Buyers restrict MSE eligibility to matching NIC codes. Wrong NIC = automatic Blocker even if turnover & ISO are valid."],
      ["PAN (Permanent Account Number)", "10-character Income Tax ID (e.g., AABCS4821K). Its 4th letter identifies legal entity type ('C' = Company, 'P' = Individual, 'F' = Firm/LLP).", "Must match your company profile and GSTIN. GeM rejects mismatched legal identities."],
      ["GSTIN & Form GST REG-06", "15-character GST Tax Registration Number (e.g., 29AABCS4821K1Z5). First 2 digits = State ('29' Karnataka), digits 3-12 = exact PAN, 15th char = Mod-36 check digit.", "REG-06 proves active GST status. GeM-Ready verifies PAN-in-GSTIN AND runs offline check-digit math to catch typos instantly."],
      ["Manufacturer / OEM vs Reseller", "OEM / Manufacturer makes the product (eligible for most MSE exemptions). Reseller / Trader buys and resells (often excluded by buyers).", "Buyers frequently add ATC clauses saying traders cannot claim MSE EMD exemption. Resellers get warned instead of falsely failing later."],
      ["CA Turnover Cert & ICAI UDIN", "3-Financial-Year Average Annual Turnover certificate signed by a Chartered Accountant, carrying an 18-character ICAI UDIN.", "PSUs verify UDIN on udin.icai.org to confirm the CA certificate isn't forged. Missing or invalid UDIN = audit flag."],
      ["ISO 9001:2015 Certificate (sometimes misheard as 'ISC')", "International Quality Management System standard proving factory/process quality control (distinct from BIS product marks or ISC).", "Many bids ask for ISO 9001 AND demand it stay valid past Bid End Date + Offer Validity (e.g., +90 days), not just today."],
      ["BIS / ISI Licence", "Bureau of Indian Standards product safety certification (optional in Vault for bids requiring BIS-marked goods).", "Included in Vault & Packet Builder classification whenever a buyer asks for BIS licence proof."],
      ["Work Order & CRAC Proof", "A past PSU/govt purchase order PLUS CRAC (Consignee Receipt & Acceptance Certificate confirming full delivery without rejection).", "PO alone shows an order existed; CRAC proves you actually delivered & got accepted. Bids check if one order meets the minimum Rs. Lakhs."],
      ["EMD (Earnest Money Deposit)", "Refundable security deposit (typically 2% of bid value, e.g., Rs. 65,000 - Rs. 2.8L) submitted while bidding to show seriousness.", "MSE Manufacturers are usually exempt unless excluded. Non-MSEs forfeit EMD if they back out after winning."],
      ["ePBG (Performance Bank Guarantee)", "Post-award bank guarantee (e.g., 3-5% of contract value held for X months) given by the WINNER to guarantee delivery/warranty.", "Extracted in New Bid for cost awareness so the MSME knows upfront cash-flow commitments before quoting."],
      ["ATC (Additional Terms & Conditions)", "Custom terms written by the Buyer Officer at the end of a GeM bid. Buyers sometimes insert restrictive or illegal conditions here.", "GeM-Ready scans ATC against both Page-1 Bid Details AND GeM's Disclaimer banned-clause list."],
      ["GeM Disclaimer & 4-Day Representation", "Standard legal section at the end of GeM bids listing banned buyer rules (no brand lock-in, no hard copies, etc.) and giving 4 days to protest.", "If a buyer violates GeM's banned list, you can file a formal Representation on GeM portal to get the clause corrected before bidding."],
      ["Make in India (MII) Class-I / Class-II", "DPIIT Public Procurement Order 2017 (revised 16 Sep 2020): Class-I >=50% Indian value addition; Class-II >20% to <50%; Non-local <=20%.", "Bids grant Purchase Preference to Class-I local suppliers. Packet Builder auto-fills the legal declaration from your % input."],
    ],
    [0.2, 0.42, 0.38]
  );

  d.callout(
    "Quick Note on 'ISC vs ISO' for Tomorrow's Q&A",
    "If anyone mentions 'ISC certificate', clarify politely: our compliance engine checks 'ISO 9001:2015' (International Organization for Standardization - Quality Management System) and also supports 'BIS' (Bureau of Indian Standards) quality certificates in the Vault. Every ISO check specifically validates expiry against Bid End Date + Offer Validity Days.",
    "sand"
  );

  // =========================================================================
  // SECTION 3: LOGIN & ONBOARDING
  // =========================================================================
  d.sectionHeading(
    "3",
    "Screen 1 & 2: Login (/login) & Company Onboarding (/onboarding)",
    "How authentication works, what data onboarding collects, and why every step is built for multi-tenant security."
  );

  d.h2("Page 1: Login & Sign Up Screen (/login)");
  d.bullet("Sign In vs Create Account Toggle", "Allows an MSME owner to either register a brand-new company workspace with Work Email + Password or log back into an existing account.");
  d.bullet("Continue with Google (OAuth 2.0 PKCE)", "Lets owners sign in with one click using their Google account via Supabase Auth -> /auth/callback. Avoids password friction while preserving cryptographic JWT sessions.");
  d.bullet("Why Security & Tenant Isolation Matter Here", "Government tender pricing, CA turnover numbers, and PSU customer Work Orders are confidential business trade secrets. GeM-Ready validates every API request using Supabase JWKS signature verification (getClaims()), Row Level Security (RLS) across all PostgreSQL tables, Same-Origin CSRF checks on writes, and per-company private storage folders (companies/<company_id>/...).");

  d.h2("Page 2: Register Your Legal Entity (/onboarding)");
  d.para(
    "Shown once right after a user signs up for the first time (until a company is linked in gem_ready.companies). Why do we collect these fields up front?"
  );
  d.table(
    ["Onboarding Input Field", "Why We Ask For It & What Validation Runs"],
    [
      ["Company Legal Name", "Baseline entity name printed on Cover Index, Declarations, and checked against PAN/GST/ISO certificates in Vault."],
      ["PAN Number", "Required 10-character Tax ID validated by regex (/^[A-Z]{3}[ABCFGHJLPT][A-Z]\\d{4}[A-Z]$/). Used as source of truth to detect Vault document mismatches."],
      ["GSTIN Number", "15-character tax ID validated offline using Mod-36 check-digit verification (gstinCheckDigitOk) AND displaying detected state name (e.g., Karnataka). Prevents fat-finger typos immediately."],
      ["Seller Type (Manufacturer/OEM vs Reseller/Trader)", "Crucial for EMD exemptions and MSE relaxations: Manufacturers qualify for OEM-only exemptions while Resellers receive explicit VERIFY/NO-GO warnings."],
      ["Udyam Registration Number & NIC Codes", "4-digit NIC codes determine industry eligibility on every tender check (e.g., 2812, 2591)."],
      ["Authorised Signatory Name, Designation, Address & Phone", "Auto-populates signature blocks and registered facility address on Bid Security, Non-Blacklisting, and Make in India declarations inside Packet Builder."],
    ],
    [0.34, 0.66]
  );

  // =========================================================================
  // SECTION 4: MASTER VAULT
  // =========================================================================
  d.sectionHeading(
    "4",
    "Screen 3: Master Vault (Vault Tab)",
    "A single source of truth for compliance documents - backed by PostgreSQL metadata and private Supabase Storage."
  );

  d.h2("Why Does Master Vault Exist?");
  d.para(
    "Indian MSMEs apply to 10-30 tenders a year. Without a Vault, the owner wastes hours every tender digging through WhatsApp/email for old GST, Udyam, Turnover, and ISO PDFs - often accidentally attaching an expired certificate. In Master Vault, you upload each certificate ONCE, verify its extracted values, and every future bid audit runs automatically against it."
  );

  d.h2("Every Feature & Button in Master Vault Justified");
  d.bullet("Upload Certificate PDF or Image (Camera / Drag & Drop)", "Accepts PDFs (parsed client-side via pdfjs-dist) AND phone photos/scans of licenses (PNG/JPG/WEBP processed locally using Tesseract OCR via ocrExtractor.ts -> recognizeImageText). Magic-byte file validation on the backend rejects spoofed executables/HTML.");
  d.bullet("Review Before Saving Modal (Human Verification)", "After OCR/PDF reads a file, it pre-fills extracted PAN, GSTIN, Udyam, NIC codes, UDIN, Issue/Expiry date, Average Turnover, or Order Value WITH exact evidence snippets so the seller confirms before saving. Gives option buttons to 'Update Company Turnover' or 'Update NIC Codes' in the master profile automatically.");
  d.bullet("Strict Database-Only Hydration (Load 6 Sample Docs Button)", "Empty vaults show a clear prompt rather than fake hardcoded cards. Every displayed document must actually exist in PostgreSQL (gem_ready.vault_documents) + private Storage bucket (gem-vault). For quick demos, 'Load 6 Generated Sample PDFs' seeds 6 genuine sample PDFs directly into Storage & DB.");
  d.bullet("30-Day Expiry Calendar Reminder (.ics Download)", "Generates a standard iCalendar (.ics) reminder file 30 days before an ISO or CA certificate expires so the owner can add a renewal alert straight into Google/Outlook Calendar.");
  d.bullet("Filter Pills: All | Expiring | Pending", "Clean 3-pill filter (simplified by removing the redundant 'Needs attention' filter): 'All' shows all uploaded certificates; 'Expiring' surfaces expired certificates or certificates expiring before the active bid's offer window; 'Pending' highlights unverified or incomplete items.");
  d.bullet("Entity Turnover & Years Quick Edit", "Lets the seller update 3-FY Average Turnover (Rs. Lakhs), Years in Operation, Seller Type, and Local Content % directly if a new balance sheet was finalized.");
  d.bullet("Delete & Preview Modal + Security Audit", "Trash button removes both the database row AND the binary file from Supabase Storage (`gem-vault`). Eye button opens a secure inline PDF/image preview fetched through authenticated `/api/vault/files`.");

  // =========================================================================
  // SECTION 5: NEW BID UPLOAD & EVERY EXTRACTED COLUMN
  // =========================================================================
  d.sectionHeading(
    "5",
    "Screen 4: New Bid Page (New Bid Tab - Extraction Deep Dive)",
    "Exact breakdown of what happens when you drop a GeM Bid PDF, every column/field extracted, and why each one is necessary."
  );

  d.h2("The 5-Step Local Extraction Pipeline");
  d.para(
    "When you upload a Bid PDF on the New Bid page, all 5 steps run right inside the browser (never uploading proprietary buyer tenders to external third-party LLMs): (1) Validate %PDF header -> (2) Read text & Y-coordinates of every page with pdfjs-dist -> (3) Match bilingual English/Hindi GeM labels + clean garbled Devanagari artifacts -> (4) Cross-check extracted rules against your Vault -> (5) Present an editable Review Screen before running the final audit."
  );

  d.h2("Every Single Extracted Field / Column Explained & Justified");
  d.para("Below are ALL fields shown in 'Everything the reader found, with its source' (from describeExtraction in tenderExtractor.ts) plus ATC/Declaration checks:");

  d.table(
    ["Extracted Field / Column", "What It Means in the Bid PDF", "Why It Matters & How It Is Used"],
    [
      ["Bid number", "Official GeM ID, e.g. GEM/2026/B/7841209 (or GEM/.../R/... for RA).", "Uniquely identifies the tender in audit runs, dropdown switcher, Cover Index, and declarations."],
      ["Buyer (Organisation / Ministry)", "Department issuing the bid (e.g., BHEL, HAL, NTPC, Ministry of Power).", "Shown in headers, Cover Index ('TO: ...'), and buyer representation drafts."],
      ["Item Category / Title", "Goods or services requested (e.g., Industrial Hydraulic Valves).", "Verifies business scope and fills Make in India local-content declaration."],
      ["Bid end date (Editable)", "Exact deadline date/time when bidding closes (Bid End Date/Time).", "Starts the closing countdown ('Closes in 31d') and forms the base date for ISO offer-window calculation."],
      ["Bid offer validity (Editable)", "Days the seller must keep their quoted price & credentials valid after Bid End Date (e.g., 90 or 120 Days).", "CRITICAL TRAP DETECTOR: Audit checks ISO expiry >= Bid End Date + Offer Validity Days (e.g., 15 Jan + 90d = 15 Apr)."],
      ["EMD Amount (Editable)", "Earnest Money Deposit in Rs. (or 0 if 'EMD Required: No').", "Checks whether MSE exemption saves this cash outlay or if buyer restricts exemption."],
      ["EMD exemption only for manufacturers (ATC)", "Detects phrases like 'traders excluded' or 'only OEMs exempt'.", "Triggers FAIL_FATAL if a Reseller tries to claim MSE EMD exemption illegally."],
      ["Minimum average turnover (Editable)", "Minimum 3-year average annual turnover required by bidder (Rs. Lakhs).", "Compared against your CA Turnover Certificate (`>= threshold`), factoring MSE exemptions if applicable."],
      ["MSE turnover relaxation (%)", "Special percentage relaxation given to Micro/Small enterprises (e.g., 50%).", "Reduces required turnover threshold for Udyam MSEs when explicitly granted in bid."],
      ["MSE exemption (exp & turnover)", "'Yes' or 'No' from GeM's standard Bid Details row.", "Determines whether small firms can bid even below turnover/experience bars - AND detects if Buyer ATC contradicts it."],
      ["Experience required (Editable)", "Minimum years of past similar supply/manufacturing experience.", "Checked against Company Years in Operation (with MSE relaxation check)."],
      ["Past performance (%)", "Minimum % of bid quantity previously supplied (e.g., 50% or 80%).", "Surfaced for bidder review alongside similar-order criteria."],
      ["Value of one similar order (Editable)", "Minimum Rs. value of a single completed past work order (e.g., Rs. 20.00L).", "Checked directly against your Work Order & CRAC value (`>= threshold`)."],
      ["Past orders as % of est. value", "GeM formula: e.g., '1 order >= 80%, OR 2 >= 50%, OR 3 >= 40%' of Estimated Value.", "Auto-computes minimum Rs. value by multiplying % * Estimated Bid Value (notes it transparently if Est. Value wasn't in PDF)."],
      ["ISO 9001 asked", "Boolean whether ISO 9001 Quality Certification appears in eligibility/ATC.", "Enforces presence of an active ISO certificate in your Vault."],
      ["Cert must stay valid through validity", "Detects wording requiring ISO validity through entire offer validity period.", "Enforces stricter cutoff date (Bid End + Offer Validity) instead of just Bid End Date."],
      ["CA cert with UDIN asked", "Detects 'UDIN' requirement near turnover/CA clauses.", "Enforces valid 18-character ICAI UDIN in Vault so CA certificate won't be rejected."],
      ["NIC codes", "Specific 4-digit NIC industry codes named in the bid.", "Verifies overlap with your company's registered Udyam NIC codes."],
      ["Document order & File size limit", "Numbered sequence list ('1... 2... 3...') and max PDF MB (default 10 MB).", "Drives Packet Builder section order AND flags size risk before uploading on GeM."],
      ["Documents GeM asks from seller", "GeM's 'Document required from seller' row (e.g. Turnover, Experience, ATC Certs).", "Fallback packet blueprint when no numbered list is given; classifies Vault vs Draft items automatically."],
      ["OEM average turnover", "Higher turnover required specifically from the Original Equipment Manufacturer (when bidding as OEM or dealer).", "Compared separately so manufacturers below OEM threshold see VERIFY instead of false pass."],
      ["ePBG % & ePBG months", "Performance Bank Guarantee percentage & duration required if you WIN.", "Advises MSME on post-award working capital lock-up."],
      ["MSE & MII Purchase Preference", "L1+15% (MSE) / L1+20% (MII) matching rules and quantity reservation %.", "Shows MSME/local manufacturers their competitive price-matching advantage!"],
      ["Type of bid", "Single / Two / Three Packet Bid format.", "Confirms whether Technical evaluation happens separately before Financial opening."],
      ["Declarations asked for", "Bid Security Declaration, Non-Blacklisting Undertaking, Make in India Local Content (Annexure-A/B/C).", "Automatically adds those exact editable draft annexures to Packet Builder."],
      ["Buyer clauses vs GeM's banned list", "Cross-checks buyer ATC against GeM Disclaimer items at end of same PDF.", "Flags brand lock-in, physical docs, samples, foreign certs, anti-MSE rules + calculates representation deadline."],
      ["Bid details vs buyer's ATC", "Detects contradictions between Page 1-2 Bid Details and later Buyer ATC.", "Catches silent MSE exemption revocation or inflated ATC turnover (e.g. Rs. 120L vs Rs. 150L)."],
      ["Payment term in buyer's ATC", "Custom payment days stated in ATC (e.g., 45 days or 90 days).", "Flags payment cycle terms early for working-capital planning."],
    ],
    [0.24, 0.36, 0.4],
    { fontSize: 8.1, lh: 10.6, rowPadY: 6 }
  );

  d.h2("Why Are There 6 Editable Boxes ('not found: type it') on New Bid Review?");
  d.para(
    "Scans or messy custom buyer tables occasionally hide a value or embed an image instead of selectable text. Instead of failing silently or guessing wrong (like an LLM), GeM-Ready marks missing values amber ('not found: type it') so the seller checks Page X and types the right number. If a field explicitly says 'not required' or 'bid sets none', it clearly distinguishes intentional 0s (no EMD required) from unreadable omissions! When ready, clicking 'Run the audit' saves the tender to the workspace, records an Audit Run history entry, and jumps straight to the first Blocker."
  );

  // =========================================================================
  // SECTION 6: AUDIT PAGE & ALL 11 COMPLIANCE RULES
  // =========================================================================
  d.sectionHeading(
    "6",
    "Screen 5: Compliance Audit Page (Audit Tab & Source PDF Drawer)",
    "Calm centered accordion checklist + on-demand full-height Source PDF verification + bilingual MSME accessibility."
  );

  d.h2("Every Header & UI Control Justified");
  d.bullet("Consolidated Header & Bid Selector Pill", "Next to the GeM-Ready wordmark sits the active tender switcher (`HAL | GEM/... | Closes in Xd`), letting you flip between multiple uploaded bids and sample tenders with instant re-auditing.");
  d.bullet("Vernacular Language Toggle (EN | Kannada | Hindi)", "Most MSME founders in industrial hubs (like Peenya, Bommasandra, Pimpri) read local languages far faster than dense legal English. Switching languages updates plain-English compliance guidance live without altering legal verification quotes.");
  d.bullet("Notification Bell & Account Menu", "Bell lists actionable Vault blockers/expiries across the active tender. Account menu shows DB persistence status ('Saved to the app's database'), recent Audit Runs log, 'How it works', 'Reset workspace data', and 'Sign Out'.");
  d.bullet("Audit Status Strip (NO-GO / CONDITIONAL / GO)", "Replaced misleading percentages like '44% ready' with clear binary compliance counts (e.g., 'NO-GO | 2 Blockers | 2 Need Review | 7 Passed'), proportional red/amber/green bar, and a neutral 'Source PDF | N pp' button so only ONE primary red action CTA competes for focus at a time.");
  d.bullet("Grouped Expandable Checklist + Focus Mode vs Slide-Over PDF Drawer", "On initial load, the PDF drawer is closed so the checklist breathes cleanly in a centered column (`max-w-3xl`), with ONLY the highest-priority Blocker expanded (clicking it collapses it cleanly like every other row). Clicking `Verify p.X ->` slides open a full-height 50/50 PDF Drawer on desktop (or full-screen sheet on mobile with `<- Back to Audit` / `Esc`) directly at page X!");
  d.bullet("Inside Every Card (`AuditProblemInspector`)", "Shows (1) 1-line instruction in active language, (2) 2-row comparison (`Bid requires:` vs `Your Vault:`, with explicit mismatch contrast badges e.g. `PAN AABCS4821K != GSTIN PAN AABCT1332L`), (3) verbatim PDF quote ending `— Clause X, p.Y`, (4) `View rule logic v` collapsible drawer proving the exact deterministic Python/JS rule & field inputs for judges/auditors, and (5) a single targeted Fix CTA button (`Upload updated certificate`, `Draft Annexures ->`, etc.).");

  d.h2("All 11 Deterministic Rules (rulesEngine.ts)");
  d.table(
    ["Rule ID & Title", "What It Compares", "PASS / VERIFY / FAIL_FATAL Trigger Logic"],
    [
      ["1. Identity: PAN & GSTIN\n(RULE_IDENTITY_PAN_GST)", "Company PAN, Vault PAN, Vault GSTIN chars 3-12 & check digit.", "PASS if GSTIN check digit valid & PAN matches GSTIN & Vault docs; else FAIL_FATAL."],
      ["2. Udyam NIC Match\n(RULE_UDYAM_NIC)", "Company/Vault NIC codes vs bid's required NIC codes.", "FAIL_FATAL if required NIC codes exist and zero overlap with company NIC codes; PASS on overlap."],
      ["3. OEM MSE EMD Exemption\n(RULE_EMD_EXEMPTION)", "Seller Type + Udyam vs bid EMD & ATC 'OEM/Manufacturer only' text.", "PASS if EMD=0 or MSE Manufacturer; FAIL_FATAL if Reseller & ATC excludes traders; VERIFY if Reseller & silent (Glomet case)."],
      ["4. 3-FY Avg Turnover\n(RULE_TURNOVER)", "Company/CA turnover vs Bid min turnover (+ MSE exemption & OEM turnover).", "PASS if MSE exempt (no ATC conflict) or avg >= threshold; VERIFY if missing, ATC conflicts, or OEM short; FAIL_FATAL if short."],
      ["5. CA Turnover UDIN\n(RULE_UDIN)", "18-char ICAI UDIN format (^[0-9]{8}[A-Z0-9]{10}$) if bid requires UDIN.", "PASS if valid 18-char UDIN stored (or bid doesn't ask); FAIL_FATAL if missing or malformed."],
      ["6. Work Order & CRAC\n(RULE_PAST_WORK_ORDER)", "Company years + highest single executed CRAC order vs bid minimum.", "PASS if MSE exempt (no conflict) or both years & order >= threshold; FAIL_FATAL if below threshold; VERIFY if missing figures."],
      ["7. ISO Offer-Window\n(RULE_ISO_EXPIRY_WINDOW)", "ISO expiry date >= Bid End Date + Offer Validity Days (e.g. +90d).", "FAIL_FATAL if expired or expires before end of Offer Validity window; PASS if valid past cutoff (+days buffer shown)."],
      ["8. Tender Declarations\n(RULE_MANDATORY_DECLS)", "Required annexures (Bid Security, Non-Blacklisting, Make in India) vs Packet state.", "VERIFY until reviewed & assembled in Packet Builder; flips to PASS once packet built."],
      ["9. Packet Order & Size\n(RULE_PACKET_SEQUENCE)", "Ordered document list vs Vault files & max MB limit.", "VERIFY until assembled in Packet Builder (checking under max MB); PASS once built within limit."],
      ["10. Buyer vs GeM List\n(RULE_ATC_BANNED_CLAUSES)", "Buyer ATC clauses matched against THIS bid's own Disclaimer banned list.", "VERIFY (with Representation Deadline + copy-ready Buyer Representation Draft) whenever any banned clause matches; else PASS."],
      ["11. Bid vs Buyer ATC\n(RULE_ATC_FIELD_CONFLICTS)", "Bid Details turnover, OEM turnover, experience, MSE exemption vs later ATC text.", "VERIFY with side-by-side quote comparison whenever ATC contradicts Page 1-2 Bid Details; else PASS."],
    ],
    [0.27, 0.31, 0.42],
    { fontSize: 8.2, lh: 10.8, rowPadY: 6 }
  );

  // =========================================================================
  // SECTION 7: PACKET BUILDER DEEP DIVE (PERSONAL QUESTIONS ANSWERED!)
  // =========================================================================
  d.sectionHeading(
    "7",
    "Screen 6: Packet Builder (Packet Tab) - Deep Dive",
    "Directly answers your questions: Is Packet Builder built? Is it actually used on GeM? What does the generated PDF contain and cite?"
  );

  d.callout(
    "Direct Answer: Yes, Packet Builder Is 100% Built & Critically Used for Real GeM Bidding!",
    "When sellers upload documents on gem.gov.in under 'Document required from seller' or Buyer ATC technical slots, GeM restricts uploads to single merged PDFs (often <= 10 MB) and buyers check strict document sequences. Missing a single declaration, uploading out of order, or submitting an unsigned annexure causes instant Technical Disqualification. Packet Builder (PacketBuilderView.tsx + packetBuilder.ts using pdf-lib) is ALREADY FULLY IMPLEMENTED and merges your real Vault PDFs + pre-filled declarations into a submission-ready PDF right in your browser.",
    "green"
  );

  d.h2("What Exactly Is Inside the Generated Bid Packet PDF?");
  d.para("When you open the Packet tab and build the packet, `buildBidReadyPacketPdf()` runs two passes in `pdf-lib` and stitches every piece in exact bid order:");

  d.bullet("Section 1 - Covering Index & Compliance Matrix (Auto-Generated Page 1)", "Printed on company forest-green letterhead with your PAN, GSTIN, Udyam, addressed `TO: <Buyer Name & Location>`, `SUBJECT: Technical bid documents for <GeM Bid Number>`. Features a clean 3-column table (`SEQ | DOCUMENT (IN THE ORDER THE BID ASKS FOR) | PAGES`) showing exact starting/ending page numbers of every document in the packet, plus a legal notice that the authorised signatory reviews & signs before uploading.");
  d.bullet("Sections 2 to 7 - Real Vault Certificates (Stitched From Storage)", "Each Vault item in the bid's sequence (`Udyam`, `PAN Card`, `GST REG-06`, `CA Turnover UDIN`, `ISO 9001:2015`, `PSU Work Order & CRAC`) is fetched from your private Supabase Storage bucket (`/api/vault/files`) and copied page-for-page into the merged PDF (PDFs preserve all pages; JPG/PNG photos are scaled neatly onto A4 pages). If any Vault doc is missing or password-protected, it inserts a bright warning page: `ATTACHMENT MISSING: REPLACE THIS PAGE BEFORE UPLOAD` so nothing slips through silently.");
  d.bullet("Sections 8 to 10 - Generated Statutory Declarations (Ready to Print / DSC-Sign)", "Every declaration requested by the bid PDF (Bid Security, Non-Blacklisting, Make in India) is generated using real Vault data AND printed with formal signature blocks (`For <Company Name>`, `Signature: ___`, `Signatory Name & Designation`, `Date / Place`):");

  d.table(
    ["Declaration Type", "Legal / Regulatory Basis", "Exact Content Pre-Filled"],
    [
      ["1. Bid Security Declaration (Annexure-A)", "Bid Number + EMD Waiver Undertaking (in lieu of Earnest Money Deposit)", "Names Buyer, GeM Bid No, Legal Name, PAN, GSTIN, Udyam, INR EMD figure & Bid Validity days; affirms bidder accepts suspension if bid is withdrawn/modified during validity or fails Performance Security."],
      ["2. Non-Blacklisting Undertaking (Annexure-B)", "GeM GTC & Central/State Government Debarment Compliance", "Declares on behalf of Legal Name + Registered Address (PAN/GSTIN) that the firm has NOT been blacklisted, debarred, or banned by any Central/State Ministry, Department, PSU, or GeM through the Bid End Date."],
      ["3. Make in India Local Content Declaration (Annexure-C)", "Public Procurement (Preference to Make in India) Order 2017 (as revised 16 Sep 2020)", "Certifies goods offered for the Bid Title & Bid No meet Class-I (>=50% local content), Class-II (>20% to <50%), or Non-local (<=20%) thresholds using your interactive Local Content % control, naming your manufacturing facility city."],
    ],
    [0.24, 0.3, 0.46]
  );

  d.h2("Page Footers, Size Guard & Why GeM-Ready Never Auto-Signs or Auto-Submits");
  d.bullet("Universal Stamp Footer on Every Page", "Every page (even copied government certificates) gets stamped at the bottom: `<Bid Number> | Section X | Packet page Y of Z` so evaluation committees can jump straight from the Cover Index to any proof page.");
  d.bullet("File Size & Blocker Gate", "Packet Builder blocks building if `Blockers > 0` (`Resolve audit blocker(s) first`), warns if the assembled PDF exceeds the bid's max MB limit (default 10 MB), and requires BOTH accountability ticks ('I have read the declaration drafts...' + 'I will sign them myself') before enabling 'Assemble & Download Bid-Ready Packet'. Once built, it sets Packet Ready -> Audit immediately switches to `GO (All Passed)`!");
  d.bullet("Why We Never Forge Signatures or Auto-Submit to GeM", "On gem.gov.in, signing declarations via Digital Signature Certificate (DSC) / Aadhaar eSign or company stamp carries legal liability under Indian contract law & IT Act 2000. Any tool claiming to 'auto-apply DSC' or bot-submit onto GeM violates legal accountability & GeM terms. Therefore GeM-Ready prepares 100% verified, properly sequenced drafts + real attachments cleanly - the human owner signs (wet ink on letterhead or DSC) and uploads on GeM.");

  // =========================================================================
  // SECTION 8: DEMO SCRIPT REFERENCE
  // =========================================================================
  d.sectionHeading(
    "8",
    "Live Demo Summary (The 2 Contrasting Workflows You Will Show)",
    "How our prepared `Demo-Workflows/` folder tells a complete, memorable product story in under 5 minutes."
  );

  d.h2("Setup Company (`Apex Fluidics & Valves Pvt. Ltd.`) & Initial Vault (6 PDFs)");
  d.para("Onboard with PAN AABCA7619D | GSTIN 29AABCA7619D1ZS | Udyam UDYAM-KR-03-0092418 | Manufacturer | NIC 2812, 2591, then upload all 6 PDFs from `Demo-Workflows/01_Company_Vault_Documents/` (Turnover Rs. 58.40L with UDIN, ISO expiring 28-Feb-2027, initial Work Order Rs. 14.50L).");

  d.table(
    ["Demo Stage", "What You Upload", "What Audit Shows & Key Demo Point"],
    [
      ["Workflow 1 - Before Fix", "Bid_1_BHEL_Hydraulic_Valves_GEM_2026_B_7841209.pdf", "Verdict: NO-GO (2 Blockers, 2 Need Review, 7 Passed). Exposes (1) Work Order Rs. 14.50L < Rs. 20.00L threshold, and (2) ISO expires 28-Feb-2027 (46d BEFORE BHEL's 15-Apr-2027 offer cutoff!). Open `Verify p.X ->` to prove clause on Slide-Over PDF Drawer & toggle Kannada/Hindi."],
      ["Workflow 1 - Fix in Vault", "Upload 2 PDFs from Fixes_To_Upload_In_Vault/ (ISO valid 2029 + HAL Order Rs. 24.50L)", "Audit drops to 0 Blockers (`CONDITIONAL · 2 Need Review · 9 Passed`). Show how OCR reads new expiry & order value automatically and saves to Supabase Storage."],
      ["Workflow 1 - Packet & GO", "Open Packet Tab -> Review 3 Annexures -> Tick Confirmations -> Download Packet", "Generates merged 10-section PDF with Cover Index, Vault certs & signed-ready declarations -> Audit reaches `GO (11/11 Passed)`!"],
      ["Workflow 2 - Unfixable Bid & ATC Traps", "Bid_2_NTPC_Pumps_ATC_Traps_GEM_2026_B_7954310.pdf", "Verdict: NO-GO (1 Blocker, 5 Need Review). Exposes COMPLETELY DIFFERENT problems: (1) Wrong NIC 3101 vs 2812/2591 (structural no-go saving Rs. 2.80L EMD!), (2) Bid Details say 120L + MSE Exemption Yes while ATC forces 150L + No MSE exemption, and (3) 5 Banned ATC clauses (Grundfos brand, CE/FDA cert, hard copy post, pre-bid samples) with an open 4-day Representation Draft ready to copy to GeM!"],
    ],
    [0.2, 0.28, 0.52]
  );

  // =========================================================================
  // SECTION 9: HARD REVIEWER Q&A
  // =========================================================================
  d.sectionHeading(
    "9",
    "Top 10 Questions Reviewers Will Ask (& Exact Answers)",
    "Practice these concise, confident answers so every architectural and business choice is 100% defended."
  );

  const qas = [
    [
      "Q1: Why not just upload the bid PDF to ChatGPT or Claude?",
      "ChatGPT is non-deterministic: it can hallucinate a Rs. 45L turnover number as Rs. 54L, miss a hidden sentence on page 34, or give a 'looks good!' false pass without checking Mod-36 GSTIN check digits or Bid End + Offer Validity date math. GeM-Ready uses zero-hallucination deterministic rules, cites exact page quotes, never silently passes unknown values, AND persists your Vault to build submission-ready packets.",
    ],
    [
      "Q2: Does your extraction break if a buyer formats a GeM PDF slightly differently or uploads a scan?",
      "If text is selectable (even bilingual English + Hindi PDFs from gem.gov.in), our extractor uses bilingual label regexes and strips Devanagari footer noise cleanly. If a buyer uploads a flat scanned image PDF (< 200 chars), GeM-Ready explicitly flags 'No readable text: probably a scan' and highlights the 6 key fields amber ('not found: type it') so nothing is ever guessed. Vault uploads already include full Tesseract OCR for images.",
    ],
    [
      "Q3: Look at the New Bid review screen - why make the user review/edit extracted values?",
      "Human-in-the-loop accountability is an intentional safety feature, not a limitation. Procurement compliance has high financial stakes: letting the MSME verify the 6 core thresholds ('found' vs 'bid sets none' vs 'not found: type it') guarantees clean data feeds into the rules engine while recording user-entered notes transparently.",
    ],
    [
      "Q4: What is the difference between Master Vault and just saving files in Google Drive?",
      "Google Drive stores dumb files. Master Vault parses each license via OCR/PDF extraction, validates check digits & UDIN formats offline, syncs turnover/NIC to the rules engine, checks every ISO expiry dynamically against EACH tender's Bid End + Offer Validity cutoff, creates 30-day .ics calendar reminders, and stitches files directly into Packet Builder.",
    ],
    [
      "Q5: Can GeM-Ready submit bids or sign DSCs automatically on GeM?",
      "No, and intentionally not! On GeM, technical declarations & DSC signatures create binding legal contracts under Indian law. Auto-submitting or auto-applying signatures carries serious legal/compliance risk. We prepare the 100% compliant, sequenced, verified packet cleanly so the authorised signatory signs (wet letterhead or DSC) and uploads on gem.gov.in.",
    ],
    [
      "Q6: What makes Workflow 2 ('ATC Check') special compared to ordinary checklist apps?",
      "Most tools only read Page 1 Bid Details. In real Indian procurement (highlighted by cases like Canwork Amenities v. Union of India), buyers secretly revoke MSE exemptions or hike turnover inside Page-30 ATC clauses, or insert banned brand/physical-copy demands. GeM-Ready reads GeM's own Disclaimer list from the PDF, cross-checks Page 1 vs ATC, computes the statutory 4-day representation deadline, and writes a cite-ready representation letter.",
    ],
    [
      "Q7: Why are Passed checks collapsed by default and why is there no '% Ready' score?",
      "Showing '78% Ready' is dangerous in tender bidding: a bid with 1 missing UDIN or expired ISO is 100% DISQUALIFIED regardless of 8 passing checks. Using binary `GO / NO-GO / CONDITIONAL` with Blockers expanded first and Passed collapsed forces immediate attention onto deal-breakers.",
    ],
    [
      "Q8: Why did you build EN | Kannada | Hindi language support?",
      "India's MSME ecosystem runs in regional languages. While legal tender quotes must stay verbatim English (to match the buyer PDF), explaining WHY a rule failed and WHAT action to take in Kannada or Hindi dramatically lowers barriers for factory owners.",
    ],
    [
      "Q9: How is sensitive company financial data protected against leaks?",
      "Every user signs in with Supabase Auth (Email or Google OAuth). Every API route checks cryptographically verified JWT claims (`getClaims()`), validates Same-Origin CSRF boundaries, stores files under isolated tenant folders (`companies/<company_id>/...`) with magic-byte upload checks, and enforces PostgreSQL Row Level Security across all tables.",
    ],
    [
      "Q10: What is the monetization / pricing model shown in the unlock modal?",
      "Sellers get transparent per-bid pricing (`Rs. 299` to unlock a single bid audit forever + free Packet Assembly) or `Rs. 1,999/month Pro` for frequent bidders across all tenders - far cheaper than losing a single Rs. 50,000+ EMD or hiring external tender consultants (who charge Rs. 2,000-5,000 per tender).",
    ],
  ];

  for (const [q, a] of qas) {
    d.callout(q, a, "sand");
  }

  d.stampFooters();
  const bytes = await pdf.save();
  fs.writeFileSync(OUT_PATH, bytes);
  console.log(`Generated: ${OUT_PATH} (${pdf.getPageCount()} pages, ${(bytes.byteLength / 1024).toFixed(1)} KB)`);
}

await generate();
