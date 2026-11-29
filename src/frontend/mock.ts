import type { CheckResult, Decision, IssueStateOutput } from "../core/contract";
import type { PanelData } from "./panel/model";

/**
 * Mock panel data, one entry per state in spec 0008. Used by the panel tests and, until the core service exists
 * (M2), by the resolver so every state can be previewed on a real site:
 *
 *   forge variables set -e harsh-dev PRECEDENT_MOCK_STATE conflicts
 *
 * Remove the resolver fallback when `core.getIssueState` stops throwing NotImplementedError.
 */

const T = 1_772_000_000;

const decision = (id: string, statement: string, extra: Partial<Decision> = {}): Decision => ({
  id,
  statement,
  kind: "free_text",
  rule: { kind: "free_text" },
  status: "accepted",
  ownerAccountId: "owner-1",
  scopeKeys: ["project:NWP"],
  revision: 1,
  decidedAt: T,
  createdAt: T,
  updatedAt: T,
  source: { type: "comment", issueKey: "NWP-1" },
  confidence: 1,
  ...extra,
});

export const MOCK_DECISIONS: Decision[] = [
  decision("DEC-1", "No customer email addresses or phone numbers in application logs.", {
    kind: "data_policy",
    rule: { kind: "data_policy", sinkPatterns: ["log"], fieldPatterns: ["email", "phone"] },
    scopeKeys: ["site"],
  }),
  decision("DEC-2", "All public API routes are versioned under /v2.", {
    kind: "api_convention",
    rule: { kind: "api_convention", pathMustMatch: "^/v2/" },
  }),
  decision(
    "DEC-3",
    "Product services call the payments gateway service. No direct Stripe SDK in product services.",
    {
      kind: "tech_choice",
      rule: {
        kind: "tech_choice",
        forbidTerms: ["stripe sdk"],
        forbidPackages: ["stripe"],
        preferred: "gateway",
      },
      scopeKeys: ["component:NWP/loyalty"],
      source: { type: "comment", issueKey: "NWP-3", url: "https://example.atlassian.net/browse/NWP-3" },
    },
  ),
];

const PROPOSAL = decision("DEC-5", "Loyalty points never expire.", {
  status: "proposed",
  ownerAccountId: undefined,
  decidedAt: undefined,
  confidence: 0.82,
  scopeKeys: ["component:NWP/loyalty"],
});

const RULE_CONFLICT: CheckResult = {
  decisionId: "DEC-3",
  verdict: "conflict",
  method: "rule",
  evidence: "integrate the Stripe SDK directly",
  targetQuote: "For the refund flow we will integrate the Stripe SDK directly in the loyalty service.",
  decisionQuote: "No direct Stripe SDK in product services.",
};

const MODEL_CONFLICT: CheckResult = {
  decisionId: "DEC-1",
  verdict: "conflict",
  method: "model",
  confidence: 0.86,
  targetQuote: "Log the customer's email on every failed refund so support can follow up.",
  decisionQuote: "No customer email addresses or phone numbers in application logs.",
};

const issue = (over: Partial<IssueStateOutput> = {}): IssueStateOutput => ({
  state: "clear",
  openConflicts: [],
  coverage: { applicable: 3, checked: 3, unchecked: [] },
  stale: false,
  hiddenCount: 0,
  ...over,
});

const base: PanelData = {
  issue: issue(),
  decisions: MOCK_DECISIONS,
  proposals: [],
  following: [],
  canConfirm: false,
  approvers: ["Priya (payments lead)"],
};

export const MOCK_PANEL = {
  empty: { ...base, decisions: [], issue: issue({ coverage: { applicable: 0, checked: 0, unchecked: [] } }) },
  clear: base,
  conflicts: {
    ...base,
    issue: issue({ state: "conflicts", openConflicts: [RULE_CONFLICT, MODEL_CONFLICT] }),
  },
  following: {
    ...base,
    issue: issue({ state: "conflicts", openConflicts: [RULE_CONFLICT] }),
    following: ["DEC-3"],
  },
  proposals: { ...base, proposals: [PROPOSAL] },
  "proposals-approver": { ...base, proposals: [PROPOSAL], canConfirm: true },
  checking: { ...base, issue: issue({ state: "checking" }) },
  inconclusive: {
    ...base,
    issue: issue({
      state: "inconclusive",
      openConflicts: [
        { decisionId: "DEC-2", verdict: "inconclusive", reason: "model_unavailable", method: "model" },
      ],
      coverage: { applicable: 11, checked: 8, unchecked: ["DEC-2", "DEC-8", "DEC-9"] },
    }),
  },
  restricted: { ...base, issue: issue({ hiddenCount: 1 }) },
} satisfies Record<string, PanelData>;

export type MockState = keyof typeof MOCK_PANEL;

export const isMockState = (s: unknown): s is MockState => typeof s === "string" && s in MOCK_PANEL;
