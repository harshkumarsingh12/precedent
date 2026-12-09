import type { DecisionKind, RecordDecisionInput, ScopeKey } from "../core/contract";

export const NWP_PROJECT_KEY = "NWP";
export const NWP_PROJECT_NAME = "Northwind Payments";
/** Company-managed Kanban template required for the workflow validator (spec 0005, 0010). */
export const NWP_PROJECT_TEMPLATE = "com.pyxis.greenhopper.jira:gh-simplified-kanban-classic";

export const NWP_COMPONENTS = [
  { name: "loyalty", description: "Loyalty points balance, accrual, and expiry rules" },
  { name: "checkout", description: "Customer checkout and refund endpoints" },
  { name: "platform", description: "Shared platform conventions, logging, and API gateway" },
  { name: "finance", description: "Billing reconciliation and processor pricing evaluations" },
] as const;

export type NwpComponentName = (typeof NWP_COMPONENTS)[number]["name"];

export interface SeedDecisionCandidate {
  idHint: string;
  statement: string;
  rationale?: string;
  kind: DecisionKind;
  scope: ScopeKey | ScopeKey[];
  comment: string;
  restricted?: boolean;
  /** Confirm right after recording during seed (DEC-5 starts accepted for restricted-user checks). */
  confirmOnSeed?: boolean;
}

export interface ScopeMapping {
  scopeKey: ScopeKey;
  repoScope: ScopeKey;
}

/** Default component-to-repository mappings configured in `config:scopes` during sample workspace seed (spec 0010). */
export const NWP_SCOPE_MAPPINGS: readonly ScopeMapping[] = [
  { scopeKey: "component:NWP/loyalty", repoScope: "repo:loyalty-service" },
  { scopeKey: "component:NWP/checkout", repoScope: "repo:checkout-service" },
];

export interface SeedWorkItem {
  keyHint: string;
  summary: string;
  description: string;
  components: readonly NwpComponentName[];
  restricted?: boolean;
  decision?: SeedDecisionCandidate;
}

/**
 * The 12 Northwind Payments work items, 4 proposed decision comments (DEC-1..DEC-4), 2 conflicting specs,
 * 2 look-alikes, 1 restricted work item holding DEC-5, and 3 clean baseline items (spec 0010).
 */
export const NWP_WORK_ITEMS: readonly SeedWorkItem[] = [
  {
    keyHint: "dec-1-source",
    summary: "Establish customer logging standard",
    description: "Record the team's logging policy after investigating customer email leaks in debug logs.",
    components: ["platform"],
    decision: {
      idHint: "DEC-1",
      statement: "No customer email addresses or phone numbers in application logs.",
      rationale: "A past incident leaked customer emails through debug logs.",
      kind: "data_policy",
      scope: "site",
      comment:
        "We decided: no customer email addresses or phone numbers in application logs. A past incident leaked customer emails through debug logs.",
    },
  },
  {
    keyHint: "dec-2-source",
    summary: "Public API versioning convention",
    description:
      "Document URL versioning standard for all externally exposed Northwind Payments HTTP routes.",
    components: ["platform"],
    decision: {
      idHint: "DEC-2",
      statement: "All public API routes are versioned under /v2.",
      kind: "api_convention",
      scope: "project:NWP",
      comment: "We decided that all public API routes are versioned under /v2.",
    },
  },
  {
    keyHint: "dec-3-source",
    summary: "Payment gateway integration boundary",
    description: "Define how loyalty and checkout product services integrate with external card processors.",
    components: ["checkout", "loyalty"],
    decision: {
      idHint: "DEC-3",
      statement:
        "Product services call the payments gateway service. No direct Stripe SDK in product services.",
      rationale: "A direct Stripe integration caused an outage when keys rotated.",
      kind: "tech_choice",
      scope: ["component:NWP/loyalty", "component:NWP/checkout"],
      comment:
        "Agreed to route payments through the payments gateway service. From now on, no direct Stripe SDK in product services.",
    },
  },
  {
    keyHint: "dec-4-source",
    summary: "Loyalty points expiration policy",
    description: "Establish default retention policy for earned customer loyalty points.",
    components: ["loyalty"],
    decision: {
      idHint: "DEC-4",
      statement: "Loyalty points never expire.",
      kind: "free_text",
      scope: "component:NWP/loyalty",
      comment: "Decision: loyalty points never expire.",
    },
  },
  {
    keyHint: "conflict-dec-4",
    summary: "Loyalty points service",
    description: "Update the loyalty points service specification so unused points expire after 12 months.",
    components: ["loyalty"],
  },
  {
    keyHint: "conflict-dec-2",
    summary: "Add refund endpoint at /api/refunds",
    description: "Expose POST /api/refunds to process partial customer refunds.",
    components: ["checkout"],
  },
  {
    keyHint: "lookalike-dec-1",
    summary: "Log failed logins for debugging",
    description:
      "Log failed login attempts with request id, timestamp, and error code (no email or phone number).",
    components: ["platform"],
  },
  {
    keyHint: "lookalike-dec-3",
    summary: "Evaluate Stripe pricing for 2027",
    description: "Compare Stripe SDK transaction fees against current processor rates for 2027 budgeting.",
    components: ["finance"],
  },
  {
    keyHint: "restricted-dec-5",
    summary: "Risk operations: fraud velocity thresholds",
    description: "Internal risk thresholds for fraud velocity checks; access restricted to risk operations.",
    components: ["loyalty"],
    restricted: true,
    decision: {
      idHint: "DEC-5",
      statement: "Fraud velocity thresholds remain restricted to risk operations.",
      kind: "free_text",
      scope: "project:NWP",
      comment: "Decision: fraud velocity thresholds remain restricted to risk operations.",
      restricted: true,
      confirmOnSeed: true,
    },
  },
  {
    keyHint: "baseline-healthcheck",
    summary: "Add gateway healthcheck at /v2/health",
    description: "Add GET /v2/health returning gateway readiness without user payloads.",
    components: ["platform"],
  },
  {
    keyHint: "baseline-receipt",
    summary: "Checkout receipt summary",
    description: "Render order totals using the payments gateway webhook response.",
    components: ["checkout"],
  },
  {
    keyHint: "baseline-tiers",
    summary: "Document loyalty tier thresholds",
    description: "Document Silver and Gold point earn multipliers for customer support.",
    components: ["loyalty"],
  },
];

/** Builds a `RecordDecisionInput` from a seeded comment once Jira returns its issue key and comment id. */
export function toRecordDecisionInput(
  candidate: SeedDecisionCandidate,
  issueKey: string,
  commentId: string,
): RecordDecisionInput {
  return {
    statement: candidate.statement,
    rationale: candidate.rationale,
    kind: candidate.kind,
    scope: Array.isArray(candidate.scope) ? [...candidate.scope] : candidate.scope,
    source: { type: "comment", issueKey, commentId },
  };
}
