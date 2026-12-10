import { Queue } from "@forge/events";
import type {
  CheckResult,
  Ctx,
  Decision,
  DecisionKind,
  DecisionRule,
  DecisionSource,
  FreshnessKey,
  IssueStateOutput,
  Resolution,
} from "../core/contract";
import { core } from "../core/index";
import { canReadSource as defaultCanReadSource } from "../permissions/index";
import { toCtx, type ForgeInvocationContext } from "../shared/context";
import { NotImplementedError } from "../shared/errors";
import { GUARD_QUEUE, type GuardJob } from "../triggers";

export interface ValidatorInput {
  issue: { key: string };
  transition?: { from?: { id: string }; to?: { id: string } };
}

export interface ValidatorResult {
  result: boolean;
  errorMessage?: string;
}

/** Stored guard policy under `config:guard` (spec 0005). */
export interface GuardConfig {
  mode: "lenient" | "strict";
  failure: "open" | "closed";
  openResolution: boolean;
  threshold: number;
}

export const DEFAULT_GUARD_CONFIG: Readonly<GuardConfig> = {
  mode: "lenient",
  failure: "open",
  openResolution: false,
  threshold: 0.7,
};

export const STRICT_CHECKING_MESSAGE = "Precedent is still checking this work item. Try again in a moment.";
export const FAIL_CLOSED_MESSAGE = "Precedent could not check this work item";

export type RuleChecker = (rule: DecisionRule, target: { text?: string; diff?: string }) => CheckResult;

export type OpenConflictItem = CheckResult & { resolution?: Resolution };

export interface ValidatorDeps {
  /** Override derived context (testing convenience; production callers use Forge context). */
  ctx?: Ctx;
  /** Override current timestamp in ms for `toCtx`. */
  now?: number;
  /** Core issue-state lookup; defaults to `core.getIssueState` (must run as transitioning user). */
  getIssueState?: (ctx: Ctx, input: { issueKey: string }) => Promise<IssueStateOutput>;
  /** Accepted decisions in scope; defaults to `core.getDecisions` when needed for messages or stale rechecks. */
  getDecisions?: (ctx: Ctx, input: { scope: string }) => Promise<{ decisions: Decision[] }>;
  /** Preloaded accepted decisions (shortcut for offline unit tests). */
  decisions?: readonly Decision[];
  /** Source visibility predicate (defaults to `canReadSource` from `src/permissions`). */
  canReadSource?: (ctx: Ctx, source: DecisionSource) => Promise<boolean>;
  /** Guard policy loader or inline config (`config:guard`). */
  getGuardConfig?: (ctx: Ctx, issueKey: string) => Promise<Partial<GuardConfig> | undefined>;
  config?: Partial<GuardConfig>;
  /** Optional freshness re-check hooks (spec 0004 / 0005). */
  storedFreshnessKey?: FreshnessKey | null;
  getStoredFreshnessKey?: (ctx: Ctx, issueKey: string) => Promise<FreshnessKey | null>;
  computeFreshnessKey?: (ctx: Ctx, issueKey: string, decisions: readonly Decision[]) => Promise<FreshnessKey>;
  /** Fresh work-item text for inline deterministic rule checks when stale. */
  issueText?: string;
  getIssueText?: (ctx: Ctx, issueKey: string) => Promise<string | undefined>;
  /** Deterministic rule checkers per kind (never calls an LLM). */
  ruleCheckers?: Partial<Record<DecisionKind, RuleChecker>>;
  /** Async queue hook for stale free-text judge rechecks (defaults to Forge `guard-queue`). */
  queueJudge?: (job: GuardJob) => Promise<unknown>;
}

/** Compares two FreshnessKeys for exact equality across text, scope keys, and decision revisions. */
export function freshnessKeysEqual(a: FreshnessKey, b: FreshnessKey): boolean {
  if (a.textHash !== b.textHash) return false;
  const scopesA = [...a.scopeKeys].sort();
  const scopesB = [...b.scopeKeys].sort();
  if (scopesA.length !== scopesB.length) return false;
  for (let i = 0; i < scopesA.length; i += 1) {
    if (scopesA[i] !== scopesB[i]) return false;
  }
  const revA = Object.entries(a.decisionRevisions);
  const revB = Object.entries(b.decisionRevisions);
  if (revA.length !== revB.length) return false;
  return revA.every(([id, rev]) => b.decisionRevisions[id] === rev);
}

function resolveConfig(override?: Partial<GuardConfig>): GuardConfig {
  return {
    mode: override?.mode === "strict" ? "strict" : DEFAULT_GUARD_CONFIG.mode,
    failure: override?.failure === "closed" ? "closed" : DEFAULT_GUARD_CONFIG.failure,
    openResolution: override?.openResolution ?? DEFAULT_GUARD_CONFIG.openResolution,
    threshold:
      typeof override?.threshold === "number" && Number.isFinite(override.threshold)
        ? override.threshold
        : DEFAULT_GUARD_CONFIG.threshold,
  };
}

async function loadConfig(ctx: Ctx, issueKey: string, deps?: ValidatorDeps): Promise<GuardConfig> {
  if (deps?.config && !deps.getGuardConfig) return resolveConfig(deps.config);
  const loaded = deps?.getGuardConfig ? await deps.getGuardConfig(ctx, issueKey) : undefined;
  return resolveConfig({ ...loaded, ...deps?.config });
}

async function defaultQueueJudge(job: GuardJob): Promise<void> {
  await new Queue({ key: GUARD_QUEUE }).push({ body: job });
}

function isOpenConflict(item: OpenConflictItem): boolean {
  if (item.verdict !== "conflict") return false;
  return item.resolution === undefined || item.resolution === "open";
}

function hasPendingModelCheck(issueState: IssueStateOutput, queuedJudge: boolean): boolean {
  if (queuedJudge) return true;
  if (issueState.state === "checking") return true;
  if (issueState.coverage.unchecked.length > 0) return true;
  if (issueState.coverage.checked < issueState.coverage.applicable) return true;
  return issueState.openConflicts.some((r) => r.verdict === "inconclusive" && r.reason === "not_checked");
}

function formatConflictMessage(visible: Decision[], restrictedCount: number): string {
  const countLabel = `${restrictedCount} ${restrictedCount === 1 ? "restricted decision" : "restricted decisions"}`;
  if (visible.length === 0) {
    return `Blocked by ${countLabel}. Ask the decision owner, or open the Precedent panel for who can resolve it.`;
  }

  const first = visible[0]!;
  const extraVisible = visible.length - 1;
  const parts: string[] = [];
  if (extraVisible > 0) {
    parts.push(`${extraVisible} other ${extraVisible === 1 ? "decision" : "decisions"}`);
  }
  if (restrictedCount > 0) {
    parts.push(countLabel);
  }
  const suffix = parts.length > 0 ? ` and ${parts.join(" and ")}` : "";
  return `Blocked by ${first.id} (${first.statement})${suffix}. Open the Precedent panel to follow, supersede or dismiss.`;
}

async function loadAcceptedDecisions(
  ctx: Ctx,
  issueKey: string,
  deps?: ValidatorDeps,
): Promise<readonly Decision[]> {
  if (deps?.decisions) return deps.decisions;
  if (deps?.getDecisions) {
    const out = await deps.getDecisions(ctx, { scope: issueKey });
    return out.decisions;
  }
  const out = await core.getDecisions(ctx, { scope: issueKey, status: "accepted" });
  return out.decisions;
}

/**
 * jira:workflowValidator `precedent-no-open-conflicts` (spec 0005).
 * Never runs an LLM synchronously, respects `config:guard`, keeps `Follow` open until recheck passes,
 * and never leaks restricted decision text in viewer error messages.
 */
export async function validateTransition(
  input: ValidatorInput,
  context?: ForgeInvocationContext,
  deps?: ValidatorDeps,
): Promise<ValidatorResult> {
  const ctx = deps?.ctx ?? toCtx(context, "validator", deps?.now);
  const issueKey = input?.issue?.key?.trim() ?? "";

  let config = resolveConfig(deps?.config);
  try {
    config = await loadConfig(ctx, issueKey, deps);
    if (!issueKey) {
      return config.failure === "closed"
        ? { result: false, errorMessage: FAIL_CLOSED_MESSAGE }
        : { result: true };
    }

    const fetchState = deps?.getIssueState ?? core.getIssueState;
    const issueState = await fetchState(ctx, { issueKey });

    const existingConflicts = issueState.openConflicts.filter(isOpenConflict);
    let activeConflicts = [...existingConflicts];

    const needsDecisionLookup =
      issueState.stale ||
      existingConflicts.length > 0 ||
      Boolean(
        deps?.computeFreshnessKey && (deps?.getStoredFreshnessKey || deps?.storedFreshnessKey !== undefined),
      );

    const decisions = needsDecisionLookup ? await loadAcceptedDecisions(ctx, issueKey, deps) : [];

    // Recompute freshness when hooks are provided; fall back to `issueState.stale`.
    let isStale = issueState.stale;
    if (
      !isStale &&
      deps?.computeFreshnessKey &&
      (deps?.getStoredFreshnessKey || deps?.storedFreshnessKey !== undefined)
    ) {
      const stored = deps.getStoredFreshnessKey
        ? await deps.getStoredFreshnessKey(ctx, issueKey)
        : (deps.storedFreshnessKey ?? null);
      if (!stored) {
        isStale = true;
      } else {
        const current = await deps.computeFreshnessKey(ctx, issueKey, decisions);
        isStale = !freshnessKeysEqual(current, stored);
      }
    }

    let queuedFreeText = false;
    if (isStale) {
      // Run available deterministic rule checkers inline; never call an LLM here.
      const text =
        deps?.issueText ?? (deps?.getIssueText ? await deps.getIssueText(ctx, issueKey) : undefined);
      if (text !== undefined && deps?.ruleCheckers) {
        const evaluatedIds = new Set<string>();
        const inlineConflicts: CheckResult[] = [];
        for (const decision of decisions) {
          if (decision.kind === "free_text") continue;
          const checker = deps.ruleCheckers[decision.kind];
          if (!checker) continue;
          evaluatedIds.add(decision.id);
          const checked = checker(decision.rule, { text });
          if (checked.verdict === "conflict") {
            inlineConflicts.push({ ...checked, decisionId: checked.decisionId || decision.id });
          }
        }
        // Keep unresolved conflicts for decisions not re-verified as `ok` inline, plus newly found rule conflicts.
        const surviving = activeConflicts.filter((c) => !evaluatedIds.has(c.decisionId));
        const seenIds = new Set(surviving.map((c) => c.decisionId));
        for (const c of inlineConflicts) {
          if (!seenIds.has(c.decisionId)) {
            surviving.push(c);
            seenIds.add(c.decisionId);
          }
        }
        activeConflicts = surviving;
      }

      // Queue free-text rechecks asynchronously (spec 0004/0005).
      const hasFreeTextDecisions = decisions.some((d) => d.kind === "free_text") || decisions.length === 0;
      if (hasFreeTextDecisions) {
        const enqueue = deps?.queueJudge ?? defaultQueueJudge;
        await enqueue({
          issueKey,
          eventType: "validator:stale",
          changedFields: ["freshness"],
          queuedAt: ctx.now * 1000,
        });
        queuedFreeText = true;
      }
    }

    if (activeConflicts.length > 0 || (issueState.state === "conflicts" && issueState.hiddenCount > 0)) {
      const checkAccess = deps?.canReadSource ?? defaultCanReadSource;
      const byId = new Map(decisions.map((d) => [d.id, d]));

      const visible: Decision[] = [];
      let restrictedCount = 0;

      for (const conflict of activeConflicts) {
        const decision = byId.get(conflict.decisionId);
        if (!decision) {
          restrictedCount += 1;
          continue;
        }
        const readable = await checkAccess(ctx, decision.source);
        if (readable) {
          visible.push(decision);
        } else {
          restrictedCount += 1;
        }
      }

      if (visible.length === 0 && restrictedCount === 0 && issueState.hiddenCount > 0) {
        restrictedCount = issueState.hiddenCount;
      }

      return {
        result: false,
        errorMessage: formatConflictMessage(visible, restrictedCount),
      };
    }

    if (hasPendingModelCheck(issueState, queuedFreeText) && config.mode === "strict") {
      return { result: false, errorMessage: STRICT_CHECKING_MESSAGE };
    }

    return { result: true };
  } catch (err) {
    if (err instanceof NotImplementedError) throw err;
    if (config.failure === "closed") {
      return { result: false, errorMessage: FAIL_CLOSED_MESSAGE };
    }
    return { result: true };
  }
}
