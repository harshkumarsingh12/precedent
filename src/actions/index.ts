import { core } from "../core/index";
import { toCtx, type ForgeInvocationContext } from "../shared/context";
import { NotImplementedError } from "../shared/errors";
import type { AgentRulesFormat, GetDecisionsOutput } from "../core/contract";
import { spikeDecisions } from "./spike-fixture";

/**
 * Rovo and MCP action handlers. Inputs are model-extracted and can be wrong: validate them, and never use them
 * for authorization. The acting user always comes from the invocation context (spec 0006, 0007).
 */
export type Payload = Record<string, unknown> & {
  context?: ForgeInvocationContext & { jira?: { projectKey?: string; issueKey?: string } };
};

const origin = (p: Payload) => (p.context && "mcp" in p.context ? "mcp" : "rovo") as "mcp" | "rovo";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** A missing or malformed scope falls back to the Jira context the action was invoked from (spec 0006). */
export const scopeOf = (p: Payload) => str(p.scope) || str(p.context?.jira?.projectKey) || "";

/**
 * M1 spike (#18, #19): log the shape of the invocation so the team learns what Forge passes to an action from Rovo
 * chat versus a Rovo Studio agent over MCP, and whether a user is present. Only key names and a boolean; never
 * account ids or input values.
 */
function logInvocation(action: string, p: Payload, c?: ForgeInvocationContext) {
  const context = c ?? p.context;
  console.log(
    JSON.stringify({
      spike: "action",
      action,
      payloadKeys: Object.keys(p).sort(),
      contextKeys: context ? Object.keys(context).sort() : [],
      hasUser: Boolean(context?.principal?.accountId ?? context?.accountId),
    }),
  );
}

export const actionGetDecisions = async (
  p: Payload,
  c?: ForgeInvocationContext,
): Promise<GetDecisionsOutput & { note?: string }> => {
  logInvocation("get-decisions", p, c);
  const scope = scopeOf(p);
  try {
    return await core.getDecisions(toCtx(c ?? p.context, origin(p)), { scope });
  } catch (err) {
    // Until the core service exists (M2, spec 0002), answer with the sample decisions so the spike can prove the
    // Rovo and MCP paths end to end. Any other error propagates.
    if (err instanceof NotImplementedError) return spikeDecisions(scope);
    throw err;
  }
};

export const actionCheckProposal = (p: Payload, c?: ForgeInvocationContext) =>
  core.checkProposal(toCtx(c ?? p.context, origin(p)), {
    scope: scopeOf(p),
    text: str(p.text) || undefined,
    diff: str(p.diff) || undefined,
  });

export const actionRecordDecision = (p: Payload, c?: ForgeInvocationContext) =>
  core.recordDecision(toCtx(c ?? p.context, origin(p)), {
    statement: str(p.statement),
    rationale: str(p.rationale) || undefined,
    scope: scopeOf(p),
    source: { type: "agent" },
  });

/** Export requires an explicit repository scope; missing scope never falls back to the Jira project (spec 0006). */
export const actionExportAgentRules = async (p: Payload, c?: ForgeInvocationContext) => {
  const scope = str(p.scope);
  if (!scope) {
    throw new Error("Invalid repository scope: expected repo:<slug>.");
  }
  return core.exportAgentRules(toCtx(c ?? p.context, origin(p)), {
    scope,
    format: (str(p.format) === "rovodev_review" ? "rovodev_review" : "agents_md") as AgentRulesFormat,
  });
};

export const actionExplainDecision = (p: Payload, c?: ForgeInvocationContext) =>
  core.explainDecision(toCtx(c ?? p.context, origin(p)), { query: str(p.query) });
