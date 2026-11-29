import type { CoreService, Ctx } from "../../core/contract";
import { NotImplementedError } from "../../shared/errors";
import { MOCK_PANEL, isMockState } from "../mock";
import type { PanelData } from "./model";

/**
 * Backend half of the issue panel: assembles `PanelData` from the core service. Runs in the resolver, not in the
 * browser.
 *
 * Until the core service exists (M2), core throws NotImplementedError and the panel shows the mock state named by
 * the PRECEDENT_MOCK_STATE Forge variable (default `empty`, which matches what the panel showed before). Any other
 * error propagates so the panel shows its error state.
 */
export async function loadPanel(
  core: Pick<CoreService, "getIssueState" | "getDecisions">,
  ctx: Ctx,
  issueKey: string,
  mockState: string | undefined = process.env.PRECEDENT_MOCK_STATE,
): Promise<PanelData> {
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(issueKey)) throw new Error("A work item key is required.");
  try {
    const [issue, accepted, proposed] = await Promise.all([
      core.getIssueState(ctx, { issueKey }),
      core.getDecisions(ctx, { scope: issueKey, status: "accepted" }),
      core.getDecisions(ctx, { scope: issueKey, status: "proposed" }),
    ]);
    // following, canConfirm and approvers are not in the contract yet (spec 0008, open questions).
    return {
      issue,
      decisions: accepted.decisions,
      proposals: proposed.decisions,
      following: [],
      canConfirm: false,
      approvers: [],
    };
  } catch (err) {
    if (err instanceof NotImplementedError) return MOCK_PANEL[isMockState(mockState) ? mockState : "empty"];
    throw err;
  }
}

export type ActionResult = { ok: true } | { ok: false; message: string };

/** Runs a panel action; a core function that is not built yet becomes a plain message instead of a crash. */
export async function runAction(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    if (err instanceof NotImplementedError) {
      return { ok: false, message: "This action is not available yet. It arrives with the core service." };
    }
    throw err;
  }
}
