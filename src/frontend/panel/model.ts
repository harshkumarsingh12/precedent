import type { CheckResult, Decision, IssueStateOutput } from "../../core/contract";
import { REASON_LABEL, decisionTitle, plural } from "../shared/copy";

/**
 * What the issue panel and the badge render, assembled by the resolver's `getPanel` (spec 0008).
 *
 * `issue`, `decisions` and `proposals` come from the core contract. `following`, `canConfirm` and `approvers` are
 * not in the contract yet: they are listed as an open question in spec 0008 and default to "nothing" until the
 * contract carries them.
 */
export interface PanelData {
  issue: IssueStateOutput;
  /** Accepted decisions in the work item's scope. */
  decisions: Decision[];
  /** Captured candidates waiting for an approver. */
  proposals: Decision[];
  /** Decision ids whose conflict the user chose to follow and that wait for a recheck (finding 4). */
  following: string[];
  /** Whether the current user may confirm proposals in this scope. Decided in core, never here (finding 2). */
  canConfirm: boolean;
  /** Display names of who can confirm, shown to everyone else. */
  approvers: string[];
}

export interface CardView {
  decision: Decision;
  result: CheckResult;
  following: boolean;
}

export interface Notice {
  appearance: "information" | "warning" | "error";
  text: string;
  action?: "retry" | "check-again";
}

/** Everything a screen needs, already decided. Rendering is a straight walk over this. */
export type PanelView =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "checking"; headline: string }
  | {
      state: "empty" | "clear" | "conflicts" | "inconclusive";
      headline: string;
      cards: CardView[];
      proposals: Decision[];
      canConfirm: boolean;
      confirmHint?: string;
      notices: Notice[];
      /** Decisions in scope without an open conflict, shown collapsed. */
      others: Decision[];
    };

export type PanelInput =
  { status: "loading" } | { status: "error"; error: unknown } | { status: "ready"; data: PanelData };

const ERROR_MESSAGE = "Precedent could not load the decisions for this work item.";

/** Most confident first; rule results (which carry evidence, not a confidence) lead. */
const byConfidence = (a: CheckResult, b: CheckResult) => (b.confidence ?? 1) - (a.confidence ?? 1);

export function panelView(input: PanelInput): PanelView {
  if (input.status === "loading") return { state: "loading" };
  if (input.status === "error") return { state: "error", message: ERROR_MESSAGE };

  const { issue, decisions, proposals, following, canConfirm, approvers } = input.data;
  const byId = new Map(decisions.map((d) => [d.id, d]));
  const applicable = Math.max(issue.coverage.applicable, decisions.length);

  if (issue.state === "checking") {
    return { state: "checking", headline: `Checking against ${plural(applicable, "decision")}` };
  }

  const cards: CardView[] = [...issue.openConflicts]
    .filter((r) => r.verdict === "conflict")
    .sort(byConfidence)
    .flatMap((result) => {
      const decision = byId.get(result.decisionId);
      return decision ? [{ decision, result, following: following.includes(result.decisionId) }] : [];
    });
  const conflicted = new Set(cards.map((c) => c.decision.id));
  const others = decisions.filter((d) => !conflicted.has(d.id));

  const notices: Notice[] = [];
  const inconclusive = issue.openConflicts.filter((r) => r.verdict === "inconclusive");
  for (const r of inconclusive) {
    const d = byId.get(r.decisionId);
    notices.push({
      appearance: "warning",
      text: `Could not check ${d ? d.id : "a decision"}: ${REASON_LABEL[r.reason ?? "not_checked"]}.`,
      action: "check-again",
    });
  }
  // Decisions with no result at all; the ones with an inconclusive result already have their own notice.
  const reported = new Set(inconclusive.map((r) => r.decisionId));
  const unchecked =
    issue.coverage.unchecked.length > 0
      ? issue.coverage.unchecked.filter((id) => !reported.has(id)).length
      : Math.max(0, applicable - issue.coverage.checked - inconclusive.length);
  if (unchecked > 0 && applicable > 0) {
    notices.push({
      appearance: "warning",
      text: `${unchecked} of ${plural(applicable, "decision")} not checked yet.`,
      action: "check-again",
    });
  }
  if (issue.stale) {
    notices.push({
      appearance: "information",
      text: "This work item changed since the last check.",
      action: "check-again",
    });
  }
  if (issue.hiddenCount > 0) {
    notices.push({
      appearance: "information",
      text: `${plural(issue.hiddenCount, "restricted decision")} ${issue.hiddenCount === 1 ? "applies" : "apply"}. Ask its owner.`,
    });
  }

  const confirmHint =
    proposals.length > 0 && !canConfirm
      ? approvers.length > 0
        ? `Only ${approvers.join(", ")} can confirm decisions here.`
        : "Only an approver for this scope can confirm decisions here."
      : undefined;

  const base = { cards, proposals, canConfirm, confirmHint, notices, others };

  if (cards.length > 0) {
    return {
      ...base,
      state: "conflicts",
      headline: plural(cards.length, "conflict") + " with recorded decisions",
    };
  }
  if (applicable === 0 && issue.hiddenCount === 0) {
    return { ...base, state: "empty", headline: "No decisions apply to this work item yet." };
  }
  if (
    notices.some((n) => n.action === "check-again") ||
    issue.state === "inconclusive" ||
    issue.state === "unknown"
  ) {
    return { ...base, state: "inconclusive", headline: "Not fully checked" };
  }
  return {
    ...base,
    state: "clear",
    headline: `${plural(applicable, "decision")} ${applicable === 1 ? "applies" : "apply"}. No conflicts.`,
  };
}

/** The badge line: "Clear", "2 conflicts", "1 to confirm", "Checking", "Not fully checked". */
export function badgeText(view: PanelView): string {
  switch (view.state) {
    case "loading":
      return "Loading";
    case "error":
      return "Unavailable";
    case "checking":
      return "Checking";
    case "conflicts":
      return plural(view.cards.length, "conflict");
    case "inconclusive":
      return "Not fully checked";
    default:
      return view.proposals.length > 0
        ? `${view.proposals.length} to confirm`
        : view.state === "empty"
          ? "No decisions"
          : "Clear";
  }
}

export const cardTitle = (c: CardView) => decisionTitle(c.decision);
