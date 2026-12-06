/*
 * Reads the text of a certificate the seller uploads to the Vault (Udyam, PAN, GST REG-06,
 * CA turnover certificate, ISO 9001, work order) and suggests its type and key fields.
 * Every suggestion carries the snippet it came from, and the seller confirms before saving.
 * Also: deterministic checks that need no internet (GSTIN check digit, PAN holder type,
 * GST state code, Make in India class).
 */
import type { DocType } from "./types";
import { firstDate, parseAmount } from "./tenderExtractor.ts";

export interface Found<T> {
  value: T;
  snippet: string;
}

export interface DocFields {
  detectedType: DocType | null;
  typeReason: string | null;
  textChars: number;
  pan?: Found<string>;
  gstin?: Found<string>;
  udyam?: Found<string>;
  udin?: Found<string>;
  nicCodes?: Found<string[]>;
  enterpriseType?: Found<string>; // Micro / Small / Medium
  majorActivity?: Found<string>; // Manufacturing / Services / Trading
  entityName?: Found<string>;
  issueDate?: Found<string>;
  expiryDate?: Found<string>;
  turnoverLakhs?: Found<number>;
  orderValueLakhs?: Found<number>;
  buyer?: Found<string>;
}

const snip = (text: string, i: number, len: number) =>
  text.slice(Math.max(0, i - 50), Math.min(text.length, i + len + 70)).replace(/\s+/g, " ").trim();

function find(text: string, re: RegExp): { m: RegExpExecArray; snippet: string } | null {
  const m = re.exec(text);
  return m ? { m, snippet: snip(text, m.index, m[0].length) } : null;
}

function dateAfter(text: string, label: RegExp, windowLen = 70): Found<string> | undefined {
  const re = new RegExp(label.source, label.flags.includes("g") ? label.flags : label.flags + "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const from = m.index + m[0].length;
    const d = firstDate(text.slice(from, from + windowLen));
    if (d) return { value: d.iso, snippet: snip(text, m.index, m[0].length + d.index + d.length) };
  }
  return undefined;
}

function amountAfter(text: string, label: RegExp, windowLen = 140): Found<number> | undefined {
  const re = new RegExp(label.source, label.flags.includes("g") ? label.flags : label.flags + "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const from = m.index + m[0].length;
    const w = text.slice(from, from + windowLen);
    const a = /(?:INR|Rs\.?|₹)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr\b)?|(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr\b)/i.exec(w);
    if (a) {
      const parsed = parseAmount(a[1] ?? a[3], a[2] ?? a[4]);
      if (parsed && parsed.lakhs > 0) {
        return { value: Math.round(parsed.lakhs * 100) / 100, snippet: snip(text, m.index, m[0].length + a.index + a[0].length) };
      }
    }
  }
  return undefined;
}

export function extractDocFields(rawText: string): DocFields {
  const text = rawText.replace(/[\r\n\t]+/g, " ");
  const out: DocFields = { detectedType: null, typeReason: null, textChars: text.replace(/\s/g, "").length };

  const udyam = find(text, /UDYAM-[A-Z]{2}-\d{2}-\d{7}/i);
  if (udyam) out.udyam = { value: udyam.m[0].toUpperCase(), snippet: udyam.snippet };

  const gstin = find(text, /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/);
  if (gstin) out.gstin = { value: gstin.m[0], snippet: gstin.snippet };

  const pan = find(text, /\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/);
  if (pan) out.pan = { value: pan.m[0], snippet: pan.snippet };
  else if (out.gstin) out.pan = { value: out.gstin.value.slice(2, 12), snippet: `From GSTIN ${out.gstin.value} (characters 3 to 12)` };

  const udin = find(text, /UDIN\s*(?:no\.?|number)?\s*[:\-]?\s*([0-9]{8}[A-Z0-9]{10})\b/i) ?? find(text, /\b([0-9]{8}(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10})\b/);
  if (udin) out.udin = { value: udin.m[1].toUpperCase(), snippet: udin.snippet };

  // NIC: "2812 - Manufacture of fluid power equipment" or "NIC Code: 2812, 2591"
  const nic = new Set<string>();
  let nicSnippet = "";
  for (const m of text.matchAll(/\b(\d{4})\d?\s*[-–:]\s*(?:Manufacture|Manufacturing|Repair|Wholesale|Retail|Other|Machining|Forging|Casting)/gi)) {
    nic.add(m[1]);
    nicSnippet ||= snip(text, m.index ?? 0, m[0].length);
  }
  const nicLabel = find(text, /NIC\s*(?:\d\s*digit\s*)?codes?\s*[:\-]?\s*((?:\d{4,5}[\s,\/and]*){1,6})/i);
  if (nicLabel) {
    for (const c of nicLabel.m[1].match(/\d{4,5}/g) ?? []) nic.add(c.slice(0, 4));
    nicSnippet ||= nicLabel.snippet;
  }
  if (nic.size) out.nicCodes = { value: Array.from(nic), snippet: nicSnippet };

  const et = find(text, /(?:type\s+of\s+enterprise|enterprise\s+type|classification)[^A-Za-z]{0,20}(micro|small|medium)/i) ?? find(text, /\b(micro|small|medium)\s+enterprise\b/i);
  if (et) out.enterpriseType = { value: et.m[1][0].toUpperCase() + et.m[1].slice(1).toLowerCase(), snippet: et.snippet };
  const act = find(text, /major\s+activity[^A-Za-z]{0,20}(manufacturing|services|trading)/i);
  if (act) out.majorActivity = { value: act.m[1][0].toUpperCase() + act.m[1].slice(1).toLowerCase(), snippet: act.snippet };

  const name = find(text, /(?:name\s+of\s+(?:the\s+)?(?:enterprise|business|taxpayer|company|organi[sz]ation)|legal\s+name(?:\s+of\s+(?:the\s+)?business)?|certified\s+to|this\s+is\s+to\s+certify\s+that)\s*[:\-]?\s*(?:M\/s\.?\s*)?([A-Z][A-Za-z0-9&.,'()\- ]{2,80}?)(?=\s{2,}|\s+(?:having|located|address|PAN|GSTIN|has|is|with|for|registered)\b|[,;]|$)/i);
  if (name) out.entityName = { value: name.m[1].trim(), snippet: name.snippet };

  out.expiryDate = dateAfter(text, /valid\s+(?:till|until|up\s*to|upto|through|thru)|expir(?:y|es|ation)(?:\s+date)?(?:\s+on)?|date\s+of\s+expiry|certificate\s+expiry|validity(?:\s+period)?(?:\s+up\s*to)?/i);
  out.issueDate = dateAfter(text, /date\s+of\s+(?:udyam\s+)?(?:issue|registration|incorporation|certification|initial\s+registration)|issued?\s+(?:on|date)|issue\s+date|original\s+certification\s+date|\bdated\b|\bdate\s*:/i);

  out.turnoverLakhs =
    amountAfter(text, /average\s+(?:annual\s+)?(?:financial\s+)?turnover|turnover[^.]{0,60}?average/i) ?? averageOfYears(text);
  out.orderValueLakhs = amountAfter(text, /total\s+(?:order\s+|contract\s+)?value|order\s+value|contract\s+value|grand\s+total|total\s+amount/i);
  const buyer = find(text, /(?:buyer|purchaser|consignee|issued\s+by|buyer\s+organi[sz]ation)\s*(?:name)?\s*[:\-]\s*([A-Z][A-Za-z0-9&.,'()\- ]{2,70}?)(?=\s{2,}|[,;]|\s+(?:address|GSTIN|date|contract)\b|$)/i);
  if (buyer) out.buyer = { value: buyer.m[1].trim(), snippet: buyer.snippet };

  // Type, most specific evidence first
  const rules: [DocType, RegExp | (() => boolean), string][] = [
    ["udyam", () => Boolean(out.udyam) || /udyam\s+registration\s+certificate/i.test(text), "Udyam registration number found"],
    ["iso", /ISO\s*9001/i, "\"ISO 9001\" found"],
    ["ca_turnover", () => /\bUDIN\b/i.test(text) && /turnover/i.test(text), "UDIN and turnover found"],
    ["gst", /form\s+GST\s+REG[-\s]?06|goods\s+and\s+services\s+tax|registration\s+certificate[^.]{0,80}GSTIN/i, "GST registration (REG-06) wording found"],
    ["pan", /permanent\s+account\s+number|income\s+tax\s+department/i, "PAN card wording found"],
    ["bis", /bureau\s+of\s+indian\s+standards|\bBIS\b[^.]{0,40}licen[cs]e/i, "BIS licence wording found"],
    ["work_order", /purchase\s+order|work\s+order|contract\s+order|supply\s+order|consignee\s+receipt|\bCRAC\b|GEMC-\d+/i, "Order / contract / CRAC wording found"],
  ];
  for (const [type, test, reason] of rules) {
    const ok = typeof test === "function" ? test() : test.test(text);
    if (ok) {
      out.detectedType = type;
      out.typeReason = reason;
      break;
    }
  }
  return out;
}

/** Average of up to three "FY 2023-24 ... Rs X lakh" figures. */
function averageOfYears(text: string): Found<number> | undefined {
  const vals: number[] = [];
  let first = -1;
  for (const m of text.matchAll(/(?:FY\s*)?20\d{2}\s*[-–]\s*\d{2,4}[^0-9₹]{0,40}?(?:INR|Rs\.?|₹)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr\b)?/gi)) {
    const a = parseAmount(m[1], m[2]);
    if (a && a.lakhs > 0) {
      vals.push(a.lakhs);
      if (first < 0) first = m.index ?? 0;
    }
    if (vals.length === 3) break;
  }
  if (vals.length < 2) return undefined;
  const avg = Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 100) / 100;
  return { value: avg, snippet: `Average of ${vals.length} yearly figures: ${vals.map((v) => v.toFixed(2)).join(", ")} lakh` };
}

/* ------------------------------------------------------------------ */
/* Offline checks                                                       */
/* ------------------------------------------------------------------ */

const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The 15th character of a GSTIN is a check digit over the first 14; a typo almost always breaks it. */
export function gstinCheckDigitOk(gstin: string): boolean {
  const g = gstin.trim().toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = GST_CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36] === g[14];
}

const PAN_HOLDER: Record<string, string> = {
  P: "Individual / proprietor",
  C: "Company",
  H: "Hindu Undivided Family",
  F: "Firm / LLP",
  A: "Association of Persons",
  T: "Trust",
  B: "Body of Individuals",
  L: "Local authority",
  J: "Artificial juridical person",
  G: "Government",
};

/** The 4th character of a PAN says what kind of holder it belongs to. */
export function panHolderType(pan: string): string | null {
  return PAN_HOLDER[pan?.trim().toUpperCase()[3] ?? ""] ?? null;
}

const GST_STATES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
  "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
  "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman & Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
  "97": "Other Territory", "99": "Centre Jurisdiction",
};

/** The first two digits of a GSTIN are the state code. */
export function gstState(gstin: string): string | null {
  return GST_STATES[gstin?.trim().slice(0, 2) ?? ""] ?? null;
}

/**
 * Supplier class under the Public Procurement (Preference to Make in India) Order 2017,
 * as revised on 16 Sep 2020: Class-I at 50% local content or more, Class-II above 20%
 * and below 50%, Non-local at 20% or less.
 */
export function miiClass(localContentPct: number): "Class-I" | "Class-II" | "Non-local" {
  if (localContentPct >= 50) return "Class-I";
  if (localContentPct > 20) return "Class-II";
  return "Non-local";
}
