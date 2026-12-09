import type { CheckResult, Decision, DecisionKind, InconclusiveReason } from "../../core/contract";

/**
 * Every string a screen shows for an internal value. Screens never print a raw enum, field name or scope key
 * (spec 0008, acceptance criterion 4).
 */

export const KIND_LABEL: Record<DecisionKind, string> = {
  tech_choice: "Technology choice",
  data_policy: "Data policy",
  api_convention: "API convention",
  process_rule: "Process rule",
  free_text: "General decision",
};

export const REASON_LABEL: Record<InconclusiveReason, string> = {
  model_unavailable: "the checking model was unavailable",
  cap_reached: "today's checking limit was reached",
  read_failed: "the work item could not be read",
  low_confidence: "the result was too uncertain to report",
  ambiguous_intent: "the text could be read either way",
  unsupported_analysis: "the change is outside what Precedent can analyse",
  not_checked: "it has not been checked yet",
};

/** `component:NWP/loyalty` → `NWP / loyalty component`. */
export function scopeLabel(key: string): string {
  const [type, value = ""] = key.split(/:(.*)/s);
  switch (type) {
    case "site":
      return "Whole site";
    case "project":
      return `${value} project`;
    case "component":
      return `${value.replace("/", " / ")} component`;
    case "repo":
      return `${value} repository`;
    default:
      return key;
  }
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function formatDate(epochSeconds?: number): string {
  if (!epochSeconds) return "date unknown";
  return new Date(epochSeconds * 1000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "checked by rule" or "checked by model, 86% confidence". Rule results carry evidence, not a fake 100%. */
export function methodLabel(r: Pick<CheckResult, "method" | "confidence">): string {
  if (r.method === "rule") return "checked by rule";
  return r.confidence === undefined
    ? "checked by model"
    : `checked by model, ${Math.round(r.confidence * 100)}% confidence`;
}

export const decisionTitle = (d: Pick<Decision, "id" | "statement">) => `${d.id}: ${d.statement}`;

export const SAMPLE_WORKSPACE_COPY = {
  loadAction: "Load sample workspace",
  resetAction: "Reset sample workspace",
  recoveryNote:
    "If loading the sample workspace stops partway through, use Reset sample workspace to delete the partial NWP project before seeding again.",
} as const;
