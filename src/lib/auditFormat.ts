/*
 * Shared formatting helpers for Audit rows and the Inspector card so
 * page numbers (p.X) and ATC tags never duplicate across labels.
 */

/**
 * Strips embedded page numbers (e.g. `(p.24)`, `& p.43`, `Page 18`) and redundant
 * leading `ATC` prefixes (since the ATC indicator badge renders separately).
 */
export function cleanClauseRef(rawRef: string, isAtcOverride?: boolean): string {
  let s = (rawRef ?? "").trim();
  if (!s) return "";

  // Remove embedded page citations because every row/card displays `p.X` in its own dedicated slot
  s = s
    .replace(/\(\s*p\.\s*\d+\s*\)/gi, "")
    .replace(/\s*&\s*p\.\s*\d+\b/gi, "")
    .replace(/\bPage\s+\d+\b/gi, "")
    .replace(/\bp\.\s*\d+\b/gi, "");

  if (isAtcOverride) {
    s = s.replace(/^ATC\b[\s,:·-]*/i, "");
  }

  s = s.replace(/\s{2,}/g, " ").replace(/^[·,&\s]+|[·,&\s]+$/g, "").trim();
  if (!s) return isAtcOverride ? "Buyer ATC" : "Bid Schedule";
  return s;
}
