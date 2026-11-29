import type { Decision, GetDecisionsOutput } from "../core/contract";

/**
 * M1 spike only (#18): the four Northwind Payments decisions from spec 0010, returned by get-decisions until the
 * core service is built in M2. Delete this file when `core.getDecisions` stops throwing NotImplementedError.
 */
const DECIDED = 1_772_000_000; // fixed, so responses are stable

const base = {
  status: "accepted",
  ownerAccountId: "sample-owner",
  revision: 1,
  decidedAt: DECIDED,
  createdAt: DECIDED,
  updatedAt: DECIDED,
  confidence: 1,
} as const;

export const SAMPLE_DECISIONS: Decision[] = [
  {
    ...base,
    id: "DEC-1",
    statement: "No customer email addresses or phone numbers in application logs.",
    rationale: "A past incident leaked customer emails through debug logs.",
    kind: "data_policy",
    rule: {
      kind: "data_policy",
      sinkPatterns: ["log", "logger", "console"],
      fieldPatterns: ["email", "phone"],
    },
    scopeKeys: ["site"],
    source: { type: "comment", issueKey: "NWP-1" },
  },
  {
    ...base,
    id: "DEC-2",
    statement: "All public API routes are versioned under /v2.",
    kind: "api_convention",
    rule: { kind: "api_convention", pathMustMatch: "^/v2/", appliesToPrefix: "/" },
    scopeKeys: ["project:NWP"],
    source: { type: "comment", issueKey: "NWP-2" },
  },
  {
    ...base,
    id: "DEC-3",
    statement:
      "Product services call the payments gateway service. No direct Stripe SDK in product services.",
    rationale: "A direct Stripe integration caused an outage when keys rotated.",
    kind: "tech_choice",
    rule: {
      kind: "tech_choice",
      forbidTerms: ["stripe sdk"],
      forbidPackages: ["stripe"],
      preferred: "gateway",
    },
    scopeKeys: ["component:NWP/loyalty", "component:NWP/checkout"],
    source: { type: "comment", issueKey: "NWP-3" },
  },
  {
    ...base,
    id: "DEC-4",
    statement: "Loyalty points never expire.",
    kind: "free_text",
    rule: { kind: "free_text" },
    scopeKeys: ["component:NWP/loyalty"],
    source: { type: "comment", issueKey: "NWP-4" },
  },
];

export function spikeDecisions(scope: string): GetDecisionsOutput & { note: string } {
  return {
    decisions: SAMPLE_DECISIONS,
    hiddenCount: 0,
    note: `Sample decisions from the Northwind Payments demo (requested scope: ${scope || "none"}). Real decisions arrive with the core service.`,
  };
}
