// The certificate reader used when a seller uploads a file to the Vault, and the offline checks.
// Texts below are made up in the layout of the real documents. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractDocFields, gstinCheckDigitOk, panHolderType, gstState, miiClass } from "../src/lib/docExtractor.ts";

test("Udyam certificate: number, NIC codes, enterprise type, activity, type", () => {
  const f = extractDocFields(`UDYAM REGISTRATION CERTIFICATE
    UDYAM REGISTRATION NUMBER UDYAM-KR-03-0048192
    NAME OF ENTERPRISE  M/S SRI LAKSHMI PRECISION ENGINEERING PRIVATE LIMITED
    TYPE OF ENTERPRISE  Small
    MAJOR ACTIVITY  Manufacturing
    NIC 5 Digit codes: 28120, 25910
    DATE OF UDYAM REGISTRATION 14/05/2022`);
  assert.equal(f.detectedType, "udyam");
  assert.equal(f.udyam.value, "UDYAM-KR-03-0048192");
  assert.deepEqual(f.nicCodes.value, ["2812", "2591"]);
  assert.equal(f.enterpriseType.value, "Small");
  assert.equal(f.majorActivity.value, "Manufacturing");
  assert.equal(f.issueDate.value, "2022-05-14");
});

test("GST REG-06: GSTIN, PAN taken from it, type", () => {
  const f = extractDocFields(`Government of India  Form GST REG-06  Registration Certificate
    Registration Number : 29AABCS4821K1Z5
    Legal Name : SRI LAKSHMI PRECISION ENGINEERING PRIVATE LIMITED
    Date of Liability 01/07/2017`);
  assert.equal(f.detectedType, "gst");
  assert.equal(f.gstin.value, "29AABCS4821K1Z5");
  assert.equal(f.pan.value, "AABCS4821K");
});

test("CA turnover certificate: average of the three years, UDIN, type", () => {
  const f = extractDocFields(`TO WHOMSOEVER IT MAY CONCERN
    We certify the turnover of the company as per audited accounts:
    FY 2023-24  Rs 71.40 lakh
    FY 2024-25  Rs 63.10 lakh
    FY 2025-26  Rs 58.10 lakh
    UDIN: 26214592BKDFGH1234  Date: 12-04-2026`);
  assert.equal(f.detectedType, "ca_turnover");
  assert.equal(f.turnoverLakhs.value, 64.2);
  assert.equal(f.udin.value, "26214592BKDFGH1234");
});

test("ISO certificate: expiry date and type", () => {
  const f = extractDocFields(`CERTIFICATE OF REGISTRATION  This is to certify that the Quality Management System of
    Sri Lakshmi Precision Engineering Pvt Ltd  has been assessed and found to conform to ISO 9001:2015
    Date of Issue: 21-Mar-2024   Valid until: 20-Mar-2027`);
  assert.equal(f.detectedType, "iso");
  assert.equal(f.expiryDate.value, "2027-03-20");
  assert.equal(f.issueDate.value, "2024-03-21");
});

test("Work order: order value, buyer, type", () => {
  const f = extractDocFields(`PURCHASE ORDER  Buyer : Demo Public Sector Unit Stores
    Item: Hydraulic cylinder assemblies
    Total Order Value: Rs 18,50,000`);
  assert.equal(f.detectedType, "work_order");
  assert.equal(f.orderValueLakhs.value, 18.5);
  assert.equal(f.buyer.value, "Demo Public Sector Unit Stores");
});

test("A file with no text gives nothing, so the seller types the details", () => {
  const f = extractDocFields("   ");
  assert.equal(f.detectedType, null);
  assert.equal(f.textChars, 0);
  assert.equal(f.pan, undefined);
});

test("offline checks: GSTIN check digit, PAN holder type, state, Make in India class", () => {
  assert.equal(gstinCheckDigitOk("27AAACR5055K1Z7"), true); // a real published GSTIN
  assert.equal(gstinCheckDigitOk("29AABCS4821K1Z5"), true); // the demo company
  assert.equal(gstinCheckDigitOk("29AABCS4821K1Z6"), false); // one character off
  assert.equal(panHolderType("AABCS4821K"), "Company");
  assert.equal(panHolderType("ABCPK1234L"), "Individual / proprietor");
  assert.equal(gstState("29AABCS4821K1Z5"), "Karnataka");
  assert.equal(miiClass(50), "Class-I");
  assert.equal(miiClass(49.9), "Class-II");
  assert.equal(miiClass(20.1), "Class-II");
  assert.equal(miiClass(20), "Non-local");
});
