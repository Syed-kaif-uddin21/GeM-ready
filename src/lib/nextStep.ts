import type { AuditCheckResult } from "./types";

/**
 * The one line a seller reads first: what to do about this check, before the clause and the reasons.
 * Built only from the check's own rule, status and fix action, so it never says more than the rules
 * engine found. English only for now; the explanation under it follows the chosen language.
 */
export function nextStep(check: AuditCheckResult): string {
  const { rule_id: id, status } = check;
  const text = check.explanation_en;
  if (status === "PASS") return "Nothing to fix. Keep the proof ready for your packet.";

  // A value the PDF did not show is never guessed: send the seller to the page.
  if (/could not be read from the bid PDF/.test(text)) {
    return `Open the bid at page ${check.source_page} and check this value yourself before you bid.`;
  }

  if (id === "RULE_IDENTITY_PAN_GST") {
    return status === "FAIL_FATAL"
      ? "Correct your PAN or GSTIN in the Vault so both match your company record."
      : "Compare your GSTIN's last character with your GST certificate and correct it in the Vault.";
  }
  if (id === "RULE_UDYAM_NIC") {
    return /No Udyam certificate/.test(text)
      ? "Upload your Udyam certificate in the Vault."
      : "Your Udyam NIC codes do not cover this bid. Check the codes the bid asks for before you bid.";
  }
  if (id === "RULE_ATC_OEM_EMD") {
    return status === "FAIL_FATAL"
      ? "Plan to pay the EMD: this bid limits the MSE exemption to manufacturers. Check your seller type in the Vault."
      : "Plan to pay the EMD, or confirm with the buyer before you bid.";
  }
  if (id === "RULE_TURNOVER_MATH") {
    if (status === "FAIL_FATAL") {
      return "Check your 3-year turnover in the Vault. If it is right, you are below this bid's minimum.";
    }
    if (/Ask the buyer which applies/.test(text)) {
      return "Ask the buyer which turnover rule applies, through the Representation window, before you bid.";
    }
    return "Get proof of the OEM's turnover, or ask the buyer whether the MSE relaxation covers it.";
  }
  if (id === "RULE_CA_UDIN") {
    return "Get a CA turnover certificate with an 18-character UDIN and upload it to the Vault.";
  }
  if (id === "RULE_PAST_WORK_ORDER") {
    if (status === "FAIL_FATAL") {
      return "Check your past order and years in the Vault. If they are right, you are below this bid's minimum.";
    }
    if (/estimated value/.test(text)) {
      return "Ask the buyer for the bid's estimated value, or type it on the review screen.";
    }
    return "Confirm the completion proof (CRAC) for your work order in the Vault.";
  }
  if (id === "RULE_ISO_EXPIRY_WINDOW") {
    return "Upload a renewed ISO 9001 certificate that stays valid past the cutoff date.";
  }
  if (id === "RULE_MANDATORY_DECLARATIONS") {
    return "Draft the declarations in Packet Builder, then sign each one yourself.";
  }
  if (id === "RULE_PACKET_SEQUENCE") {
    return "Assemble the packet in Packet Builder, in the order the bid asks for.";
  }
  if (id === "RULE_ATC_BANNED_CLAUSES") {
    return "Ask the buyer to change the flagged clause through the Representation window. You decide whether to send it.";
  }
  if (id === "RULE_ATC_FIELD_CONFLICTS") {
    return "Ask the buyer which requirement applies, through the Representation window, before you bid.";
  }
  return status === "FAIL_FATAL"
    ? "Fix this before you bid: read the clause below."
    : "Confirm this before you bid: read the clause below.";
}
