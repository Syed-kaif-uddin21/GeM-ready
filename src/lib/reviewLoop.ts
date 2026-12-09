import type { AuditReport, RuleStatus } from "./types";

/**
 * Upload → review → fix → re-check, until nothing is left. Each re-check is a round: a snapshot of
 * every check's status, so the seller sees what their fixes changed. Pending items that only the
 * buyer can settle (a representation, say) can be marked as checked by the seller, with a note;
 * they stay pending in the audit and are shown as the seller's own call, never as passed.
 */
export interface ReviewRound {
  n: number;
  at: string;
  statuses: Record<string, RuleStatus>;
  fail: number;
  verify: number;
  pass: number;
}

export interface SellerCheck {
  note: string;
  at: string;
}

export interface StatusChange {
  rule_id: string;
  title: string;
  from: RuleStatus | "NEW";
  to: RuleStatus;
}

export function snapshot(report: AuditReport, n: number, at: string): ReviewRound {
  const statuses: Record<string, RuleStatus> = {};
  for (const c of report.checks) statuses[c.rule_id] = c.status;
  return { n, at, statuses, fail: report.fail_count, verify: report.verify_count, pass: report.pass_count };
}

/** Checks whose status differs from the round, in the report's order. */
export function changesSince(round: ReviewRound | undefined, report: AuditReport): StatusChange[] {
  if (!round) return [];
  return report.checks
    .filter((c) => round.statuses[c.rule_id] !== c.status)
    .map((c) => ({ rule_id: c.rule_id, title: c.title, from: round.statuses[c.rule_id] ?? "NEW", to: c.status }));
}

/** What one re-check changed: statuses that differ between two rounds, in the report's order. */
export function changesBetween(prev: ReviewRound | undefined, last: ReviewRound | undefined, report: AuditReport): StatusChange[] {
  if (!prev || !last) return [];
  return report.checks
    .filter((c) => last.statuses[c.rule_id] && prev.statuses[c.rule_id] !== last.statuses[c.rule_id])
    .map((c) => ({ rule_id: c.rule_id, title: c.title, from: prev.statuses[c.rule_id] ?? "NEW", to: last.statuses[c.rule_id] }));
}

export type LoopStage ="fix_blockers" | "settle_pending" | "ready";

export interface LoopState {
  stage: LoopStage;
  blockers: number;
  /** Pending items the seller has not marked as checked. */
  openPending: number;
  /** Pending items the seller marked as checked. */
  sellerChecked: number;
}

export function loopState(report: AuditReport, sellerChecks: Record<string, SellerCheck> = {}): LoopState {
  const pending = report.checks.filter((c) => c.status === "VERIFY");
  const sellerChecked = pending.filter((c) => sellerChecks[c.rule_id]?.note.trim()).length;
  const openPending = pending.length - sellerChecked;
  const blockers = report.fail_count;
  const stage: LoopStage = blockers > 0 ? "fix_blockers" : openPending > 0 ? "settle_pending" : "ready";
  return { stage, blockers, openPending, sellerChecked };
}

export const STATUS_WORD: Record<RuleStatus | "NEW", string> = {
  FAIL_FATAL: "Blocker",
  VERIFY: "Pending",
  PASS: "Passed",
  NEW: "New check",
};
