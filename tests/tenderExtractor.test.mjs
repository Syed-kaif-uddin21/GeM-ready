// Runs the real PDF reader on the two sample bid PDFs and checks it finds what the
// hand-made sample data says is in them. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageTexts } from "../src/lib/pdfText.ts";
import { extractTender, buildTenderSpec, parseAmount, firstDate, classifyPacketItem } from "../src/lib/tenderExtractor.ts";

const root = path.resolve(import.meta.dirname, "..");

async function readSample(name) {
  const data = new Uint8Array(fs.readFileSync(path.join(root, "public", "samples", name)));
  const task = getDocument({ data, useSystemFonts: true, isEvalSupported: false });
  const pages = await pageTexts(await task.promise);
  await task.destroy();
  return pages;
}

test("amounts and dates parse the way Indian bid documents write them", () => {
  assert.deepEqual(parseAmount("24.00", "Lakhs"), { lakhs: 24, hasUnit: true });
  assert.deepEqual(parseAmount("24", "Lakh (s)"), { lakhs: 24, hasUnit: true });
  assert.equal(parseAmount("48,50,000").lakhs, 48.5);
  assert.equal(parseAmount("1.2", "Crore").lakhs, 120);
  assert.equal(firstDate("Bid End Date/Time: 15-Jan-2027 15:00:00").iso, "2027-01-15");
  assert.equal(firstDate("बिड बंद होने की तारीख/समय 24-01-2027 18:00:00").iso, "2027-01-24");
  assert.equal(firstDate("no date here"), null);
});

test("packet items named in a bid map to vault documents and drafts", () => {
  assert.deepEqual(classifyPacketItem("PAN Card & Active GSTIN Certificate").map((i) => i.doc_type), ["pan", "gst"]);
  assert.equal(classifyPacketItem("Valid ISO 9001:2015 Certificate")[0].doc_type, "iso");
  assert.equal(classifyPacketItem("Bid Security Declaration (Annexure-A on Company Letterhead)")[0].declaration_id, "bid_security");
  assert.equal(classifyPacketItem("Past Similar Work Orders & CRAC Proofs")[0].doc_type, "work_order");
  assert.equal(classifyPacketItem("Something the buyer invented")[0].source_type, "manual");
});

test("BHEL sample: every requirement found, with its page", async () => {
  const pages = await readSample("gem-bid-5489210.pdf");
  const ex = extractTender(pages);
  assert.equal(ex.readable, true);
  assert.equal(ex.pageCount, 45);
  assert.equal(ex.bidNumber.value, "GEM/2026/B/5489210");
  assert.equal(ex.bidEndDate.value, "2027-01-15");
  assert.equal(ex.validityDays.value, 90);
  assert.equal(ex.validityDays.page, 3);
  assert.equal(ex.emdInr.value, 97000);
  assert.equal(ex.emdOemOnly.value, true);
  assert.equal(ex.emdOemOnly.page, 41, "the ATC override on p.41 wins over the page-1 summary");
  assert.equal(ex.minTurnoverLakhs.value, 24);
  assert.equal(ex.minTurnoverLakhs.page, 7);
  assert.equal(ex.mseRelaxationPct.value, 50);
  assert.equal(ex.minExperienceYears.value, 2);
  assert.equal(ex.minOrderLakhs.value, 15);
  assert.equal(ex.minOrderLakhs.page, 12);
  assert.equal(ex.iso9001.value, true);
  assert.equal(ex.isoWindow.page, 41);
  assert.equal(ex.udin.value, true);
  assert.deepEqual(ex.nicCodes.value, ["2812", "2591"]);
  assert.deepEqual(ex.declarations.map((d) => d.id).sort(), ["bid_security", "mii_declaration", "non_blacklisting"]);
  assert.equal(ex.packetSequence.value.length, 9);
  assert.equal(ex.packetSequence.page, 33);
  assert.equal(ex.maxPacketMb.value, 10);
  assert.equal(ex.atcStartPage, 38);
  assert.match(ex.organisation.value, /Bharat Heavy Electricals/);

  const spec = buildTenderSpec(ex, pages, { id: "t", fileName: "gem-bid-5489210.pdf", pdfUrl: "" });
  assert.deepEqual(spec.unknown_fields, []);
  assert.equal(spec.packet_sequence.length, 10, "PAN and GST become two items, like the hand-made sample");
  assert.equal(spec.clauses.mse_emd_atc.is_atc_override, true);
  assert.equal(spec.clauses.turnover.source_page, 7);
});

test("HAL sample: every requirement found, with its page", async () => {
  const pages = await readSample("gem-bid-5510384.pdf");
  const ex = extractTender(pages);
  assert.equal(ex.bidNumber.value, "GEM/2026/B/5510384");
  assert.equal(ex.bidEndDate.value, "2027-01-08");
  assert.equal(ex.validityDays.value, 60);
  assert.equal(ex.emdInr.value, 72000);
  assert.equal(ex.emdOemOnly.value, true);
  assert.equal(ex.minTurnoverLakhs.value, 18);
  assert.equal(ex.minExperienceYears.value, 2);
  assert.equal(ex.minOrderLakhs.value, 10);
  assert.equal(ex.iso9001.value, true);
  assert.equal(ex.udin.value, true);
  assert.deepEqual(ex.declarations.map((d) => d.id).sort(), ["bid_security", "mii_declaration", "non_blacklisting"]);
  assert.equal(ex.packetSequence.value.length, 9);
  assert.equal(ex.packetSequence.page, 18);
});

test("a GeM-format bid text: labels in English and Hindi, values after them", () => {
  const page1 = [
    "Bid Number/बोली क्रमांक (बिड संख्या): GEM/2026/B/7001234",
    "Dated/दिनांक : 01-12-2026",
    "Bid End Date/Time/बिड बंद होने की तारीख/समय 22-12-2026 17:00:00",
    "Bid Offer Validity (From End Date)/बिड पेशकश वैधता (बंद होने की तारीख से): 120 (Days)",
    "Ministry/State Name/मंत्रालय/राज्य का नाम Ministry of Defence",
    "Organisation Name/संगठन का नाम Indian Army",
    "Office Name/कार्यालय का नाम Ordnance Depot Pune",
    "Item Category/मद केटेगरी Office Chair (Q2)",
    "Minimum Average Annual Turnover of the bidder (For 3 Years)/बिडर का न्यूनतम औसत वार्षिक टर्नओवर (3 वर्षों के लिए) 45 Lakh (s)",
    "Years of Past Experience Required for same/similar service/उन्हीं/समान सेवा के लिए अपेक्षित विगत अनुभव के वर्ष 3 Year (s)",
    "MSE Exemption for Years of Experience and Turnover/अनुभव के वर्षों से एमएसई छूट और टर्नओवर Yes",
    "Past Performance/विगत प्रदर्शन 30 %",
    "EMD Amount/ईएमडी राशि 50000",
  ].join("\n");
  const page2 = "Under MSE category, only manufacturers for goods and Service Providers for Services are eligible for exemption from EMD. Traders are excluded from the purview of this Policy.";
  const ex = extractTender([page1, page2]);
  assert.equal(ex.bidNumber.value, "GEM/2026/B/7001234");
  assert.equal(ex.bidEndDate.value, "2026-12-22");
  assert.equal(ex.validityDays.value, 120);
  assert.equal(ex.minTurnoverLakhs.value, 45);
  assert.equal(ex.minExperienceYears.value, 3);
  assert.equal(ex.mseExemption.value, true);
  assert.equal(ex.pastPerformancePct.value, 30);
  assert.equal(ex.emdInr.value, 50000);
  assert.equal(ex.emdOemOnly.page, 2);
  assert.equal(ex.organisation.value, "Indian Army");
  const spec = buildTenderSpec(ex, [page1, page2], { id: "x", fileName: "bid.pdf", pdfUrl: "" });
  assert.equal(spec.mse_exempt_turnover_experience, true);
  assert.equal(spec.mse_turnover_relaxation_pct, 100);
  assert.ok(spec.unknown_fields.includes("packet_sequence"));
});

test("a scanned PDF (no text) is flagged, and nothing is guessed", () => {
  const ex = extractTender(["", " ", ""]);
  assert.equal(ex.readable, false);
  const spec = buildTenderSpec(ex, ["", " ", ""], { id: "s", fileName: "scan.pdf", pdfUrl: "" });
  for (const k of ["bid_end_date", "bid_validity_days", "min_turnover_lakhs", "min_experience_years", "emd_amount_inr"]) {
    assert.ok(spec.unknown_fields.includes(k), `${k} should be unknown`);
  }
});

// 50 of 64 public bids (read 15 Dec 2026) answer Yes; 4 answer No; 10 older ones do not print the field.
test("reads whether bidders' documents, representations included, are shown to all bidders", () => {
  const field = (answer) =>
    extractTender([
      `सभी बोलीदाताओं को दिखाना चाहते हैं ? संदर्भ मेनू है /Do you want to show documents uploaded by bidders to all bidders participated in bid? ${answer} (Documents submitted as part of a clarification or representation during the tender/bid process will also be displayed to other participated bidders after log in)`,
    ]).docsShownToBidders?.value;
  assert.equal(field("Yes"), true);
  assert.equal(field("No"), false);
  assert.equal(extractTender(["Bid Details. Type of Bid: Two Packet Bid"]).docsShownToBidders, undefined);
});
