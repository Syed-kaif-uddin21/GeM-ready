import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import type { CompanyProfile, TenderSpec, VaultDocument } from "./types";
import { formatDisplayDate } from "./rulesEngine.ts";
import { miiClass } from "./docExtractor.ts";

function toWinAnsiSafe(text: string): string {
  return text
    .replaceAll("₹", "Rs. ")
    .replaceAll("•", "-")
    .replaceAll("≥", ">=")
    .replaceAll("≤", "<=")
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replaceAll("’", "'")
    .replace(/[^\x20-\xFF]/g, " ");
}

function wrapLines(text: string, maxChars = 84): string[] {
  const words = toWinAnsiSafe(text).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars) {
      if (line) lines.push(line);
      line = w;
    } else {
      line = line ? line + " " + w : w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** City from an address like "..., Bengaluru - 560058, Karnataka". */
function cityOf(address: string): string {
  const parts = address.split(",").map((p) => p.trim());
  const withPin = parts.find((p) => /\d{6}/.test(p));
  return (withPin ?? parts[parts.length - 2] ?? address).replace(/[-\s]*\d{6}.*/, "").trim() || address;
}

/** Declaration text, built only from Vault and bid data. The seller signs it; GeM-Ready never does. */
export function declarationText(
  id: string,
  company: CompanyProfile,
  tender: TenderSpec
): string {
  const lc = company.local_content_pct ?? 0;
  const cls = miiClass(lc);
  if (id === "bid_security") {
    return `In accordance with Bid Number ${tender.gem_bid_number} issued by ${tender.buyer_name}, we, ${company.legal_name} (PAN: ${company.pan}, GSTIN: ${company.gstin}, Udyam: ${company.udyam_number}), hereby submit this Bid Security Declaration in lieu of Earnest Money Deposit${tender.emd_amount_inr ? ` (INR ${tender.emd_amount_inr.toLocaleString("en-IN")})` : ""}. We accept that if we withdraw or modify our bid during the bid validity period${tender.bid_validity_days ? ` (${tender.bid_validity_days} days from ${formatDisplayDate(tender.bid_end_date)})` : ""}, or fail to sign the contract or furnish Performance Security if awarded, we may be suspended from participating in the Buyer's bids for the period stated in the bid.`;
  }
  if (id === "non_blacklisting") {
    return `We, ${company.legal_name}, having registered office at ${company.registered_address}, solemnly declare and affirm that our firm (PAN: ${company.pan}, GSTIN: ${company.gstin}) has NOT been blacklisted, debarred or banned by any Central/State Government Ministry, Department, PSU or the Government e-Marketplace (GeM) as on the date of this declaration${tender.bid_end_date ? ` and the Bid End Date (${formatDisplayDate(tender.bid_end_date)})` : ""}.`;
  }
  if (id === "mii_declaration") {
    if (cls === "Non-local") {
      return `We, ${company.legal_name}, declare that the local content of the goods offered under GeM Bid ${tender.gem_bid_number} is ${lc}%, which is 20% or less. We therefore do not claim Class-I or Class-II local supplier status under the Public Procurement (Preference to Make in India) Order 2017.`;
    }
    return `In line with the Public Procurement (Preference to Make in India) Order 2017 as revised, we, ${company.legal_name} (Udyam: ${company.udyam_number}), hereby certify that the goods offered under GeM Bid ${tender.gem_bid_number} (${tender.title}) meet the local content requirement of a ${cls} local supplier, with ${lc}% local content, and that the local value addition is made at our facility at ${cityOf(company.registered_address)}.`;
  }
  return "";
}

export interface PacketBuildResult {
  bytes: Uint8Array;
  fileName: string;
  pageCount: number;
  sizeMb: number;
  limitMb: number;
  overLimit: boolean;
  /** Sections that went in as a placeholder page because no real file was available. */
  missing: string[];
  sections: { order: number; label: string; firstPage: number; pages: number; kind: string }[];
}

type Loaded =
  | { kind: "pdf"; doc: PDFDocument; pages: number }
  | { kind: "image"; bytes: Uint8Array; mime: string; pages: 1 }
  | { kind: "placeholder"; reason: string; pages: 1 }
  | { kind: "generated"; pages: 1 };

/**
 * Stitches the bid packet: a covering index, then each section in the bid's order. Vault sections
 * use the seller's real uploaded files (PDF pages copied as they are, photos placed on A4 pages).
 * A section without a real file gets a clearly marked placeholder page and is listed in `missing`.
 */
export async function buildBidReadyPacketPdf(
  company: CompanyProfile,
  vaultDocs: VaultDocument[],
  tender: TenderSpec,
  loadFile: (fileId: string) => Promise<{ bytes: Uint8Array; mime: string; name: string } | null>
): Promise<PacketBuildResult> {
  const docMap = new Map(vaultDocs.map((d) => [d.doc_type, d]));
  const missing: string[] = [];

  // Pass 1: load every section so the index can show real page numbers.
  const loaded: Loaded[] = [];
  for (const item of tender.packet_sequence) {
    if (item.source_type === "generated") {
      loaded.push({ kind: "generated", pages: 1 });
      continue;
    }
    const vd = item.doc_type ? docMap.get(item.doc_type) : undefined;
    if (item.source_type === "manual" || !vd) {
      missing.push(item.label);
      loaded.push({ kind: "placeholder", reason: item.source_type === "manual" ? "This item is specific to the bid. Attach it yourself." : "This document is not in your Vault yet.", pages: 1 });
      continue;
    }
    const fileRef = vd.file_id || vd.storage_url;
    const f = fileRef ? await loadFile(fileRef) : null;
    if (!f) {
      missing.push(item.label);
      loaded.push({ kind: "placeholder", reason: fileRef ? "The stored file could not be read." : "Demo record: no real file has been uploaded for it.", pages: 1 });
      continue;
    }
    if (f.mime === "application/pdf" || /\.pdf$/i.test(f.name)) {
      try {
        const src = await PDFDocument.load(f.bytes, { ignoreEncryption: true });
        if (src.isEncrypted) throw new Error("encrypted");
        loaded.push({ kind: "pdf", doc: src, pages: src.getPageCount() });
      } catch {
        missing.push(item.label);
        loaded.push({ kind: "placeholder", reason: `${f.name} could not be merged (it may be password-protected). Attach it separately.`, pages: 1 });
      }
    } else if (/^image\/(png|jpe?g)$/.test(f.mime)) {
      loaded.push({ kind: "image", bytes: f.bytes, mime: f.mime, pages: 1 });
    } else {
      missing.push(item.label);
      loaded.push({ kind: "placeholder", reason: `${f.name} is not a PDF, JPG or PNG.`, pages: 1 });
    }
  }

  const sections: PacketBuildResult["sections"] = [];
  let cursor = 1;
  tender.packet_sequence.forEach((item, i) => {
    sections.push({ order: item.order, label: item.label, firstPage: cursor, pages: loaded[i].pages, kind: loaded[i].kind });
    cursor += loaded[i].pages;
  });
  const totalPages = cursor - 1;

  // Pass 2: assemble.
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Technical bid packet ${tender.gem_bid_number}`);
  pdfDoc.setAuthor(company.legal_name);
  pdfDoc.setProducer("GeM-Ready prototype");
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const text = (page: PDFPage, s: string, x: number, y: number, size: number, f: PDFFont = font, color = rgb(0.12, 0.16, 0.24)) =>
    page.drawText(toWinAnsiSafe(s), { x, y, size, font: f, color });

  const header = (page: PDFPage, badge: string) => {
    const { width, height } = page.getSize();
    page.drawRectangle({ x: 36, y: height - 56, width: width - 72, height: 30, color: rgb(0.106, 0.263, 0.196) });
    text(page, company.legal_name.toUpperCase(), 46, height - 45, 9.5, bold, rgb(1, 1, 1));
    text(page, badge, width - 190, height - 45, 8.5, bold, rgb(0.98, 0.93, 0.8));
    text(page, `PAN: ${company.pan}  |  GSTIN: ${company.gstin}  |  Udyam: ${company.udyam_number}`, 36, height - 72, 8, font, rgb(0.35, 0.41, 0.5));
  };

  for (let i = 0; i < tender.packet_sequence.length; i++) {
    const item = tender.packet_sequence[i];
    const sec = loaded[i];
    const badge = `SECTION ${item.order} OF ${tender.packet_sequence.length}`;

    if (sec.kind === "pdf") {
      const copied = await pdfDoc.copyPages(sec.doc, sec.doc.getPageIndices());
      copied.forEach((p) => pdfDoc.addPage(p));
      continue;
    }
    if (sec.kind === "image") {
      const page = pdfDoc.addPage([595.28, 841.89]);
      const img = sec.mime === "image/png" ? await pdfDoc.embedPng(sec.bytes) : await pdfDoc.embedJpg(sec.bytes);
      const maxW = 595.28 - 72, maxH = 841.89 - 110;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1);
      const w = img.width * scale, h = img.height * scale;
      page.drawImage(img, { x: (595.28 - w) / 2, y: (841.89 - h) / 2 + 10, width: w, height: h });
      continue;
    }

    const page = pdfDoc.addPage([595.28, 841.89]);
    header(page, badge);
    let y = 735;
    text(page, `${item.order}. ${item.label}`, 40, y, 13.5, bold, rgb(0.06, 0.14, 0.28));
    y -= 24;

    if (sec.kind === "placeholder") {
      page.drawRectangle({ x: 40, y: y - 120, width: 515, height: 120, color: rgb(1, 0.96, 0.9), borderColor: rgb(0.85, 0.47, 0.02), borderWidth: 1.2 });
      text(page, "ATTACHMENT MISSING: REPLACE THIS PAGE BEFORE UPLOAD", 54, y - 26, 10, bold, rgb(0.62, 0.24, 0.03));
      let dy = y - 48;
      for (const l of wrapLines(sec.reason, 80)) {
        text(page, l, 54, dy, 9.5);
        dy -= 15;
      }
      text(page, "Upload the real document in GeM-Ready's Vault and rebuild the packet.", 54, dy - 6, 9.5);
      continue;
    }

    if (item.declaration_id === "cover_index") {
      text(page, `TO: ${tender.buyer_name}${tender.buyer_location ? `, ${tender.buyer_location}` : ""}`, 40, y, 10, bold);
      y -= 18;
      text(page, `SUBJECT: Technical bid documents for ${tender.gem_bid_number}`, 40, y, 9.5);
      y -= 28;
      page.drawRectangle({ x: 40, y: y - 24, width: 515, height: 24, color: rgb(0.94, 0.91, 0.86) });
      text(page, "SEQ", 48, y - 16, 8.5, bold);
      text(page, "DOCUMENT (IN THE ORDER THE BID ASKS FOR)", 86, y - 16, 8.5, bold);
      text(page, "PAGES", 470, y - 16, 8.5, bold);
      y -= 36;
      for (const s of sections) {
        text(page, `${s.order}`, 52, y, 9, bold);
        const lbl = toWinAnsiSafe(s.label);
        text(page, lbl.length > 70 ? lbl.slice(0, 68) + "..." : lbl, 86, y, 9);
        text(page, s.pages === 1 ? `${s.firstPage}` : `${s.firstPage}-${s.firstPage + s.pages - 1}`, 470, y, 9, bold);
        if (s.kind === "placeholder") text(page, "missing", 510, y, 8, bold, rgb(0.72, 0.22, 0.16));
        y -= 20;
      }
      y -= 16;
      for (const l of wrapLines(
        "Declarations in this packet are drafts filled from the seller's own records. The authorised signatory must read, sign (on letterhead or with a DSC) and upload them on GeM. GeM-Ready does not sign, price or submit bids.",
        92
      )) {
        text(page, l, 40, y, 8.5, font, rgb(0.35, 0.41, 0.5));
        y -= 13;
      }
      continue;
    }

    // Declaration draft
    for (const l of wrapLines(declarationText(item.declaration_id ?? "", company, tender), 82)) {
      text(page, l, 40, y, 10.2);
      y -= 18;
    }
    y -= 42;
    text(page, `For ${company.legal_name},`, 40, y, 10, bold);
    y -= 40;
    text(page, "Signature: ______________________________", 40, y, 10);
    y -= 18;
    text(page, company.signatory_name, 40, y, 10.5, bold);
    y -= 15;
    text(page, `${company.signatory_designation}  |  Authorised Signatory`, 40, y, 9, font, rgb(0.35, 0.42, 0.5));
    y -= 15;
    text(page, "Date: ____________     Place: ____________", 40, y, 9, font, rgb(0.35, 0.42, 0.5));
  }

  // Footer on every page, including the seller's own copied pages
  const all = pdfDoc.getPages();
  all.forEach((p, idx) => {
    const { width } = p.getSize();
    const sec = sections.find((s) => idx + 1 >= s.firstPage && idx + 1 < s.firstPage + s.pages);
    p.drawText(toWinAnsiSafe(`${tender.gem_bid_number}  |  ${sec ? `Section ${sec.order}` : ""}  |  Packet page ${idx + 1} of ${all.length}`), {
      x: 36,
      y: 14,
      size: 7.5,
      font,
      color: rgb(0.4, 0.42, 0.45),
    });
    void width;
  });

  const bytes = await pdfDoc.save({ useObjectStreams: true });
  const safeBid = tender.gem_bid_number.replace(/[^A-Za-z0-9]+/g, "_");
  const limitMb = tender.max_packet_mb ?? 10;
  const sizeMb = bytes.byteLength / (1024 * 1024);
  return {
    bytes,
    fileName: `GeM_Ready_Packet_${safeBid}.pdf`,
    pageCount: totalPages,
    sizeMb,
    limitMb,
    overLimit: sizeMb > limitMb,
    missing,
    sections,
  };
}
