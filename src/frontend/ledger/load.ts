import type { CoreService, Ctx } from "../../core/contract";
import { NotImplementedError } from "../../shared/errors";
import { isMockLedgerState, MOCK_LEDGER, type LedgerData } from "../mock";
import { toRepoScope } from "../shared/copy";
import { applyPublishUpdate } from "./model";

export type Invoker = <T = unknown>(functionKey: string, payload?: Record<string, unknown>) => Promise<T>;

export type PublishResult = { ok: true; data?: LedgerData } | { ok: false; message: string };

const NOT_AVAILABLE_MESSAGE = "This action is not available yet. It arrives with the core service.";

/**
 * Backend half of the decision ledger (called from `src/resolver.ts`). Until `core.getDecisions` is built,
 * `NotImplementedError` falls back to `MOCK_LEDGER` using `PRECEDENT_MOCK_STATE` (default `empty`). Any other error
 * propagates so the ledger shows its error state.
 */
export async function resolveLedger(
  core: Pick<CoreService, "getDecisions">,
  ctx: Ctx,
  mockState: string | undefined = process.env.PRECEDENT_MOCK_STATE,
): Promise<LedgerData> {
  try {
    const { decisions, hiddenCount } = await core.getDecisions(ctx, {
      scope: "site",
      includeHistory: false,
    });
    return {
      decisions,
      hiddenCount,
      repositories: [],
      approvableRepos: [],
    };
  } catch (err) {
    if (err instanceof NotImplementedError) {
      return MOCK_LEDGER[isMockLedgerState(mockState) ? mockState : "empty"];
    }
    throw err;
  }
}

/**
 * Loads the decision ledger via the backend resolver, defaulting to `empty` when `NotImplementedError` is caught
 * directly (e.g. unit tests) and `PRECEDENT_MOCK_STATE` is unset. Any other error propagates to the error state.
 */
export async function loadLedger(
  invokeFn: Invoker,
  mockState: string | undefined = typeof process !== "undefined"
    ? process.env.PRECEDENT_MOCK_STATE
    : undefined,
): Promise<LedgerData> {
  try {
    return await invokeFn<LedgerData>("getLedger", {});
  } catch (err) {
    if (err instanceof NotImplementedError) {
      return MOCK_LEDGER[isMockLedgerState(mockState) ? mockState : "empty"];
    }
    throw err;
  }
}

/**
 * Requests publication approval or removal on a repository. Returns `"not available yet"` when the backend is
 * unbuilt instead of faking local success.
 */
export async function updateRepositoryPublication(
  invokeFn: Invoker,
  currentData: LedgerData,
  action: { type: "publish" | "unpublish"; decisionId: string; repoSlug: string },
): Promise<PublishResult> {
  try {
    const result = await invokeFn<{ ok: boolean; message?: string; data?: LedgerData }>(
      "publishDecisionToRepo",
      {
        action: action.type,
        decisionId: action.decisionId,
        scope: toRepoScope(action.repoSlug),
      },
    );
    if (!result.ok) {
      return { ok: false, message: result.message ?? "Could not update repository publication." };
    }
    return { ok: true, data: result.data ?? applyPublishUpdate(currentData, action) };
  } catch (err) {
    if (err instanceof NotImplementedError) {
      return { ok: false, message: NOT_AVAILABLE_MESSAGE };
    }
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not update repository publication.",
    };
  }
}
