// Builds a packet with one real uploaded file and reads it back. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageTexts } from "../src/lib/pdfText.ts";
import { buildBidReadyPacketPdf, declarationText } from "../src/lib/packetBuilder.ts";
import { INITIAL_COMPANY, INITIAL_VAULT_DOCS, SAMPLE_TENDERS } from "../src/lib/mockData.ts";

async function onePagePdf(text) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([595, 842]).drawText(text, { x: 40, y: 780, size: 12, font });
  return doc.save();
}

test("the packet merges real files in the bid's order and marks missing ones", async () => {
  const bid = SAMPLE_TENDERS[1];
  const caBytes = await onePagePdf("REAL CA CERTIFICATE PAGE");
  const docs = INITIAL_VAULT_DOCS.map((d) => (d.doc_type === "ca_turnover" ? { ...d, file_id: "ca-1", mime: "application/pdf" } : d));
  const result = await buildBidReadyPacketPdf(INITIAL_COMPANY, docs, bid, async (id) =>
    id === "ca-1" ? { bytes: caBytes, mime: "application/pdf", name: "ca.pdf" } : null
  );

  const task = getDocument({ data: new Uint8Array(result.bytes), isEvalSupported: false, verbosity: 0 });
  const pages = await pageTexts(await task.promise);
  await task.destroy();

  assert.equal(pages.length, result.pageCount);
  assert.ok(pages.some((t) => t.includes("REAL CA CERTIFICATE PAGE")), "uploaded file is inside the packet");
  assert.ok(result.missing.some((m) => /Udyam/.test(m)), "a demo record without a file is listed as missing");
  assert.ok(!result.missing.some((m) => /^CA Turnover/.test(m)), "the uploaded file is not listed as missing");
  assert.ok(pages.every((t) => /Packet page \d+ of \d+/.test(t)), "every page has the packet footer");
  assert.equal(result.overLimit, false);
});

test("Make in India declaration follows the local-content class", () => {
  const bid = SAMPLE_TENDERS[0];
  assert.match(declarationText("mii_declaration", { ...INITIAL_COMPANY, local_content_pct: 72 }, bid), /Class-I local supplier/);
  assert.match(declarationText("mii_declaration", { ...INITIAL_COMPANY, local_content_pct: 15 }, bid), /do not claim Class-I or Class-II/);
});
