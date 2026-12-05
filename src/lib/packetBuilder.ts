import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { CompanyProfile, TenderSpec, VaultDocument } from "./types";
import { formatDisplayDate } from "./rulesEngine";

function toWinAnsiSafe(text: string): string {
  return text
    .replaceAll("₹", "Rs. ")
    .replaceAll("•", "-")
    .replaceAll("≥", ">=")
    .replaceAll("≤", "<=")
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

/**
 * Client-side prototype mirror of the FastAPI ReportLab + PyMuPDF Packet Builder.
 * Stitches an ordered, indexed, bid-ready PDF packet using exact verified Vault strings.
 */
export async function buildBidReadyPacketPdf(
  company: CompanyProfile,
  vaultDocs: VaultDocument[],
  tender: TenderSpec
): Promise<{ bytes: Uint8Array; fileName: string; pageCount: number }> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const docMap = new Map(vaultDocs.map((d) => [d.doc_type, d]));

  const drawSafe = (
    page: ReturnType<typeof pdfDoc.addPage>,
    text: string,
    opts: Parameters<ReturnType<typeof pdfDoc.addPage>["drawText"]>[1]
  ) => page.drawText(toWinAnsiSafe(text), opts);

  const addHeader = (
    page: ReturnType<typeof pdfDoc.addPage>,
    badge: string,
    pageNum: number
  ) => {
    const { width, height } = page.getSize();
    page.drawRectangle({
      x: 36,
      y: height - 56,
      width: width - 72,
      height: 30,
      color: rgb(0.06, 0.12, 0.24),
    });
    drawSafe(page, `${company.legal_name.toUpperCase()}`, {
      x: 46,
      y: height - 45,
      size: 9.5,
      font: boldFont,
      color: rgb(1, 1, 1),
    });
    drawSafe(page, badge, {
      x: width - 190,
      y: height - 45,
      size: 8.5,
      font: boldFont,
      color: rgb(0.98, 0.78, 0.28),
    });

    drawSafe(
      page,
      `PAN: ${company.pan}  |  GSTIN: ${company.gstin}  |  Udyam: ${company.udyam_number}`,
      {
        x: 36,
        y: height - 72,
        size: 8,
        font,
        color: rgb(0.35, 0.41, 0.5),
      }
    );
    page.drawLine({
      start: { x: 36, y: 40 },
      end: { x: width - 36, y: 40 },
      thickness: 0.7,
      color: rgb(0.82, 0.85, 0.9),
    });
    drawSafe(
      page,
      `GeM-Ready Assembled Technical Packet  -  Bid: ${tender.gem_bid_number}`,
      {
        x: 36,
        y: 26,
        size: 8,
        font,
        color: rgb(0.45, 0.5, 0.58),
      }
    );
    drawSafe(page, `Packet Page ${pageNum}`, {
      x: width - 100,
      y: 26,
      size: 8.5,
      font: boldFont,
      color: rgb(0.15, 0.2, 0.3),
    });
  };

  let pageNumber = 0;

  for (const item of tender.packet_sequence) {
    pageNumber += 1;
    const page = pdfDoc.addPage([595.28, 841.89]);
    addHeader(page, `SECTION ${item.order} OF ${tender.packet_sequence.length}`, pageNumber);

    let y = 735;
    drawSafe(page, `${item.order}. ${item.label}`, {
      x: 40,
      y,
      size: 13.5,
      font: boldFont,
      color: rgb(0.06, 0.14, 0.28),
    });
    y -= 24;

    if (item.declaration_id === "cover_index") {
      drawSafe(page, `TO: ${tender.buyer_name}, ${tender.buyer_location}`, {
        x: 40,
        y,
        size: 10,
        font: boldFont,
        color: rgb(0.15, 0.2, 0.28),
      });
      y -= 18;
      drawSafe(page, `SUBJECT: Technical Bid Submission for ${tender.gem_bid_number}`, {
        x: 40,
        y,
        size: 9.5,
        font,
        color: rgb(0.2, 0.25, 0.33),
      });
      y -= 28;

      page.drawRectangle({
        x: 40,
        y: y - 24,
        width: 515,
        height: 24,
        color: rgb(0.93, 0.95, 0.98),
      });
      page.drawText("SEQ", { x: 48, y: y - 16, size: 8.5, font: boldFont, color: rgb(0.1, 0.16, 0.26) });
      page.drawText("ATC MANDATED DOCUMENT", { x: 86, y: y - 16, size: 8.5, font: boldFont, color: rgb(0.1, 0.16, 0.26) });
      page.drawText("SOURCE", { x: 450, y: y - 16, size: 8.5, font: boldFont, color: rgb(0.1, 0.16, 0.26) });
      y -= 36;

      for (const seqItem of tender.packet_sequence) {
        drawSafe(page, `${seqItem.order}`, { x: 52, y, size: 9, font: boldFont, color: rgb(0.15, 0.2, 0.3) });
        drawSafe(page, seqItem.label, { x: 86, y, size: 9, font, color: rgb(0.15, 0.2, 0.3) });
        drawSafe(
          page,
          seqItem.source_type === "generated" ? "Auto-Drafted" : "Master Vault",
          {
            x: 450,
            y,
            size: 8.5,
            font: boldFont,
            color: seqItem.source_type === "generated" ? rgb(0.02, 0.45, 0.32) : rgb(0.14, 0.32, 0.65),
          }
        );
        y -= 22;
      }
    } else if (item.source_type === "vault" && item.doc_type) {
      const vaultDoc = docMap.get(item.doc_type);
      page.drawRectangle({
        x: 40,
        y: y - 150,
        width: 515,
        height: 150,
        color: rgb(0.97, 0.98, 0.99),
        borderColor: rgb(0.78, 0.84, 0.91),
        borderWidth: 1,
      });
      page.drawText("VERIFIED VAULT DOCUMENT ATTACHMENT", {
        x: 54,
        y: y - 24,
        size: 9.5,
        font: boldFont,
        color: rgb(0.04, 0.44, 0.31),
      });
      const details = [
        `File Name: ${vaultDoc?.file_name ?? "Not Uploaded"}`,
        `Entity Name: ${company.legal_name}`,
        `Issue Date: ${vaultDoc ? formatDisplayDate(vaultDoc.issue_date) : "N/A"}   |   Expiry Date: ${vaultDoc?.expiry_date ? formatDisplayDate(vaultDoc.expiry_date) : "Perpetual / No Expiry"}`,
        `Extracted Metadata: ${vaultDoc?.extracted_summary ?? "Pending"}`,
        vaultDoc?.udin_number ? `Verified ICAI UDIN: ${vaultDoc.udin_number}` : `Verified Status: ${vaultDoc?.verified_by_user ? "Owner Verified" : "Pending Final Sign-off"}`,
      ];
      let dy = y - 50;
      for (const dLine of details) {
        for (const wl of wrapLines(dLine, 78)) {
          drawSafe(page, wl, { x: 54, y: dy, size: 9.5, font, color: rgb(0.15, 0.2, 0.28) });
          dy -= 16;
        }
      }
    } else {
      // Auto-generated statutory declaration
      let bodyText = "";
      if (item.declaration_id === "bid_security") {
        bodyText =
          `In accordance with Bid Number ${tender.gem_bid_number} issued by ${tender.buyer_name}, we, ${company.legal_name} (PAN: ${company.pan}, GSTIN: ${company.gstin}, Udyam: ${company.udyam_number}), hereby submit this Bid Security Declaration in lieu of Earnest Money Deposit (INR ${tender.emd_amount_inr.toLocaleString("en-IN")}). We accept that if we withdraw or modify our bid during the bid validity period (${tender.bid_validity_days} days from ${formatDisplayDate(tender.bid_end_date)}), or fail to sign the contract/furnish Performance Security if awarded, we shall be suspended/debarred for 1 year from participating in GeM tenders of the Buyer.`;
      } else if (item.declaration_id === "non_blacklisting") {
        bodyText =
          `We, ${company.legal_name}, having registered office at ${company.registered_address}, solemnly declare and affirm that our company (PAN: ${company.pan}, GSTIN: ${company.gstin}) has NOT been blacklisted, debarred, or banned by any Central/State Government Ministry, PSU, Defence Organisation, or Government e-Marketplace (GeM) as on the Bid End Date (${formatDisplayDate(tender.bid_end_date)}).`;
      } else {
        bodyText =
          `In line with Public Procurement (Preference to Make in India) Order 2017 and subsequent revisions, we, ${company.legal_name} (Udyam Manufacturing OEM: ${company.udyam_number}), hereby certify that the goods offered under GeM Bid ${tender.gem_bid_number} (${tender.title}) qualify as Class-I Local Supplier with >50% local content manufactured at our Bengaluru facility.`;
      }

      const lines = wrapLines(bodyText, 82);
      for (const l of lines) {
        drawSafe(page, l, { x: 40, y, size: 10.2, font, color: rgb(0.12, 0.16, 0.24) });
        y -= 18;
      }

      y -= 42;
      drawSafe(page, `For ${company.legal_name},`, {
        x: 40,
        y,
        size: 10,
        font: boldFont,
        color: rgb(0.1, 0.15, 0.24),
      });
      y -= 36;
      drawSafe(page, `${company.signatory_name}`, {
        x: 40,
        y,
        size: 10.5,
        font: boldFont,
        color: rgb(0.06, 0.12, 0.24),
      });
      y -= 15;
      drawSafe(page, `${company.signatory_designation}  |  Authorised Signatory`, {
        x: 40,
        y,
        size: 9,
        font,
        color: rgb(0.35, 0.42, 0.5),
      });
    }
  }

  const bytes = await pdfDoc.save({ useObjectStreams: true });
  const safeBid = tender.gem_bid_number.replaceAll("/", "_");
  return {
    bytes,
    fileName: `GeM_Ready_Packet_${safeBid}.pdf`,
    pageCount: pageNumber,
  };
}
