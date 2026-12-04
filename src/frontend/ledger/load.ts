import { isMockLedgerState, MOCK_LEDGER, type LedgerData } from "../mock";
import { NotImplementedError } from "../../shared/errors";
import { toRepoScope } from "../shared/copy";
import { applyPublishUpdate } from "./model";

export type Invoker = <T = unknown>(functionKey: string, payload?: Record<string, unknown>) => Promise<T>;

export type PublishResult = { ok: true; data?: LedgerData } | { ok: false; message: string };

function isUnbuiltResolverError(err: unknown): boolean {
  if (err instanceof NotImplementedError) return true;
  if (!(err instanceof Error)) return false;
  return /not defined|not implemented|resolver.*missing/i.test(err.message);
}

/**
 * Loads the decision ledger via the backend resolver, falling back to `MOCK_LEDGER` while the M2/M3
 * ledger resolver is unbuilt. Unexpected errors propagate so the ledger renders its error state.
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
    if (isUnbuiltResolverError(err)) {
      return MOCK_LEDGER[isMockLedgerState(mockState) ? mockState : "ready"];
    }
    throw err;
  }
}

/**
 * Requests publication approval or removal on a repository. Falls back cleanly to updating local mock
 * state when the backend resolver has not been wired yet.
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
    if (isUnbuiltResolverError(err)) {
      return { ok: true, data: applyPublishUpdate(currentData, action) };
    }
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not update repository publication.",
    };
  }
}
