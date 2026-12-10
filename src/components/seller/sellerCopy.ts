/*
 * Plain words for the simple seller view. The rules engine keeps its own technical titles;
 * this file only decides what a small seller reads first.
 */
import type { AuditCheckResult, DocType, OverallVerdict, TenderSpec } from "@/lib/types";

export type SellerStep = "vault" | "intake" | "audit" | "packet";

export const STEPS: { id: SellerStep; label: string; short: string }[] = [
  { id: "vault", label: "Your documents", short: "Documents" },
  { id: "intake", label: "Check a bid", short: "Check" },
  { id: "audit", label: "Fix problems", short: "Fix" },
  { id: "packet", label: "Get your packet", short: "Packet" },
];

export const DOC_ORDER: DocType[] = ["udyam", "pan", "gst", "ca_turnover", "iso", "work_order", "bis"];

export const DOC_NAMES: Record<DocType, string> = {
  udyam: "Udyam registration",
  pan: "Company PAN card",
  gst: "GST registration",
  ca_turnover: "CA turnover certificate",
  iso: "ISO 9001 certificate",
  work_order: "Past work order and receipt (CRAC)",
  bis: "BIS licence",
};

export const DOC_MISSING_HINT: Record<DocType, string> = {
  udyam: "Most bids ask for this.",
  pan: "Every bid asks for this.",
  gst: "Every bid asks for this.",
  ca_turnover: "Asked when a bid sets a turnover limit.",
  iso: "Asked by many PSU bids.",
  work_order: "Asked when a bid wants past supply proof.",
  bis: "Only if a bid asks for it.",
};

type Plain = { pass: string; fail: string; verify: string };

const HEADLINES: Record<string, Plain> = {
  RULE_IDENTITY_PAN_GST: {
    pass: "Your PAN and GST number match",
    fail: "Your PAN and GST number do not match",
    verify: "Check your PAN and GST number",
  },
  RULE_UDYAM_NIC: {
    pass: "Your Udyam registration covers this item",
    fail: "Your Udyam registration does not cover this item",
    verify: "Check that your Udyam registration covers this item",
  },
  RULE_ATC_OEM_EMD: {
    pass: "Earnest money (EMD) is not a problem",
    fail: "The EMD exemption may not apply to you",
    verify: "Check whether the EMD exemption applies to you",
  },
  RULE_TURNOVER_MATH: {
    pass: "Your turnover is enough",
    fail: "Your turnover is below what the bid asks",
    verify: "Check the turnover this bid asks for",
  },
  RULE_CA_UDIN: {
    pass: "Your CA certificate has its UDIN",
    fail: "Your CA certificate needs a UDIN",
    verify: "Check the UDIN on your CA certificate",
  },
  RULE_PAST_WORK_ORDER: {
    pass: "Your past order meets the bid",
    fail: "Your past order is missing or too small",
    verify: "Confirm you have the buyer's receipt (CRAC) for your past order",
  },
  RULE_ISO_EXPIRY_WINDOW: {
    pass: "Your ISO 9001 certificate lasts long enough",
    fail: "Your ISO 9001 certificate ends too early",
    verify: "Check the dates on your ISO 9001 certificate",
  },
  RULE_MANDATORY_DECLARATIONS: {
    pass: "Your declarations are ready",
    fail: "Make the declarations this bid asks for",
    verify: "Make the declarations this bid asks for",
  },
  RULE_PACKET_SEQUENCE: {
    pass: "Your documents are in the bid's order",
    fail: "Put your documents in the bid's order",
    verify: "Put your documents in the bid's order",
  },
  RULE_ATC_BANNED_CLAUSES: {
    pass: "No buyer terms on GeM's banned list",
    fail: "Some buyer terms may be on GeM's banned list",
    verify: "Some buyer terms may be on GeM's banned list",
  },
  RULE_ATC_FIELD_CONFLICTS: {
    pass: "The buyer's terms match the bid details",
    fail: "The buyer's terms disagree with the bid details",
    verify: "The buyer's terms disagree with the bid details",
  },
};

export function plainHeadline(check: AuditCheckResult): string {
  const h = HEADLINES[check.rule_id];
  if (!h) return check.title;
  return check.status === "PASS" ? h.pass : check.status === "FAIL_FATAL" ? h.fail : h.verify;
}

export type FixTarget = { label: string; to: "vault" | "packet"; docType?: DocType };

/** The one button under a problem, or null when the seller only needs to read the bid. */
export function fixTarget(check: AuditCheckResult): FixTarget | null {
  switch (check.fix_action) {
    case "renew_iso":
      return { label: "Upload the new certificate", to: "vault", docType: "iso" };
    case "verify_work_order":
    case "upload_work_order":
      return { label: "Go to your work order", to: "vault", docType: "work_order" };
    case "update_udyam":
      return { label: "Update your Udyam", to: "vault", docType: "udyam" };
    case "update_turnover":
    case "upload_udin":
      return { label: "Update your CA certificate", to: "vault", docType: "ca_turnover" };
    case "update_identity":
      return { label: "Fix PAN or GST", to: "vault", docType: "gst" };
    case "open_packet_builder":
      return { label: "Make them in step 4", to: "packet" };
    default:
      return null;
  }
}

export function stampWords(verdict: OverallVerdict): string {
  return verdict === "NO_GO" ? "Not ready yet" : verdict === "CONDITIONAL" ? "Almost ready" : "Ready to bid";
}

export function shortBuyer(t: TenderSpec): string {
  const org =
    t.buyer_name.match(/\(([A-Za-z.&]{2,8})\)/)?.[1]?.toUpperCase() ?? t.buyer_name.split("(")[0].trim();
  const city = t.buyer_location.split(",").pop()?.trim() ?? "";
  return city && !org.includes(city) ? `${org}, ${city}` : org;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function closesIn(days: number): string {
  if (days < 0) return "Closed";
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  return `Closes in ${days} days`;
}
