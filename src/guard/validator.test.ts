import { describe, expect, test, vi } from "vitest";
import type { Ctx, Decision, FreshnessKey, IssueStateOutput } from "../core/contract";
import { NotImplementedError } from "../shared/errors";
import type { GuardJob } from "../triggers";
import {
  FAIL_CLOSED_MESSAGE,
  STRICT_CHECKING_MESSAGE,
  freshnessKeysEqual,
  validateTransition,
  type GuardConfig,
  type OpenConflictItem,
  type RuleChecker,
} from "./validator";

const BASE_TIME = 1_796_000_000;

const clearState = (over: Partial<IssueStateOutput> = {}): IssueStateOutput => ({
  state: "clear",
  openConflicts: [],
  coverage: { applicable: 1, checked: 1, unchecked: [] },
  stale: false,
  hiddenCount: 0,
  ...over,
});

function makeDecision(id: string, statement: string, over: Partial<Decision> = {}): Decision {
  return {
    id,
    statement,
    kind: "free_text",
    rule: { kind: "free_text" },
    status: "accepted",
    ownerAccountId: "acc-owner",
    scopeKeys: ["project:NWP"],
    revision: 1,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    source: { type: "issue", issueKey: "NWP-1" },
    confidence: 1,
    ...over,
  };
}

describe("validateTransition", () => {
  test("passes acting-user validator context to getIssueState and allows clear work items", async () => {
    const seenCtx: Ctx[] = [];
    const out = await validateTransition(
      { issue: { key: "NWP-1" } },
      { principal: { accountId: "acc-alice" } },
      {
        now: BASE_TIME * 1000,
        getIssueState: async (ctx) => {
          seenCtx.push(ctx);
          return clearState();
        },
      },
    );

    expect(out).toEqual({ result: true });
    expect(seenCtx).toEqual([{ accountId: "acc-alice", origin: "validator", asUser: true, now: BASE_TIME }]);
  });

  test("blocks with the decision id and statement when viewer can read its source", async () => {
    const dec3 = makeDecision("DEC-3", "no customer emails in logs");
    const out = await validateTransition(
      { issue: { key: "NWP-2" } },
      { principal: { accountId: "acc-alice" } },
      {
        decisions: [dec3],
        canReadSource: async () => true,
        getIssueState: async () =>
          clearState({
            state: "conflicts",
            openConflicts: [{ decisionId: "DEC-3", verdict: "conflict", method: "rule", evidence: "email" }],
          }),
      },
    );

    expect(out).toEqual({
      result: false,
      errorMessage:
        "Blocked by DEC-3 (no customer emails in logs). Open the Precedent panel to follow, supersede or dismiss.",
    });
  });

  test("never leaks restricted decision text or IDs in the block message (finding 3)", async () => {
    const secret = makeDecision("DEC-5", "rotate partner HSM keys every 14 days", {
      source: { type: "issue", issueKey: "NWP-9" },
    });

    const deniedBySourceCheck = await validateTransition(
      { issue: { key: "NWP-2" } },
      { principal: { accountId: "acc-restricted" } },
      {
        decisions: [secret],
        canReadSource: async () => false,
        getIssueState: async () =>
          clearState({
            state: "conflicts",
            openConflicts: [{ decisionId: "DEC-5", verdict: "conflict", method: "model", confidence: 0.9 }],
          }),
      },
    );

    expect(deniedBySourceCheck).toEqual({
      result: false,
      errorMessage:
        "Blocked by 1 restricted decision. Ask the decision owner, or open the Precedent panel for who can resolve it.",
    });
    expect(deniedBySourceCheck.errorMessage).not.toContain("DEC-5");
    expect(deniedBySourceCheck.errorMessage).not.toContain("HSM");

    const redactedByCore = await validateTransition(
      { issue: { key: "NWP-2" } },
      { principal: { accountId: "acc-restricted" } },
      {
        decisions: [],
        getIssueState: async () => clearState({ state: "conflicts", openConflicts: [], hiddenCount: 2 }),
      },
    );

    expect(redactedByCore).toEqual({
      result: false,
      errorMessage:
        "Blocked by 2 restricted decisions. Ask the decision owner, or open the Precedent panel for who can resolve it.",
    });
  });

  test("keeps blocking when conflict remains open after Follow until a clearing recheck passes (finding 4)", async () => {
    const dec2 = makeDecision("DEC-2", "use /v2 prefix for endpoints");
    const openAfterFollow: OpenConflictItem = {
      decisionId: "DEC-2",
      verdict: "conflict",
      method: "rule",
      evidence: "/api/refunds",
      resolution: "open",
    };

    const stillBlocked = await validateTransition(
      { issue: { key: "NWP-2" } },
      { accountId: "acc-owner" },
      {
        config: { openResolution: true },
        decisions: [dec2],
        canReadSource: async () => true,
        getIssueState: async () => clearState({ state: "conflicts", openConflicts: [openAfterFollow] }),
      },
    );
    expect(stillBlocked.result).toBe(false);

    const followedItem: OpenConflictItem = { ...openAfterFollow, resolution: "followed" };
    const afterClearingRecheck = await validateTransition(
      { issue: { key: "NWP-2" } },
      { accountId: "acc-owner" },
      {
        decisions: [dec2],
        canReadSource: async () => true,
        getIssueState: async () => clearState({ state: "clear", openConflicts: [followedItem] }),
      },
    );
    expect(afterClearingRecheck).toEqual({ result: true });
  });

  test("allows pending model checks in lenient mode and blocks in strict mode", async () => {
    const checkingState = () =>
      clearState({
        state: "checking",
        coverage: { applicable: 2, checked: 1, unchecked: ["DEC-4"] },
      });

    const lenientOut = await validateTransition(
      { issue: { key: "NWP-3" } },
      { accountId: "acc-alice" },
      {
        getGuardConfig: async () => ({ mode: "lenient" }) satisfies Partial<GuardConfig>,
        getIssueState: async () => checkingState(),
      },
    );
    expect(lenientOut).toEqual({ result: true });

    const strictOut = await validateTransition(
      { issue: { key: "NWP-3" } },
      { accountId: "acc-alice" },
      {
        getGuardConfig: async () => ({ mode: "strict" }),
        getIssueState: async () => checkingState(),
      },
    );
    expect(strictOut).toEqual({ result: false, errorMessage: STRICT_CHECKING_MESSAGE });
  });

  test("respects fail-open (default) vs fail-closed on storage failures without swallowing NotImplementedError", async () => {
    const failOpenOut = await validateTransition(
      { issue: { key: "NWP-4" } },
      { accountId: "acc-alice" },
      {
        getIssueState: async () => {
          throw new Error("storage unavailable");
        },
      },
    );
    expect(failOpenOut).toEqual({ result: true });

    const failClosedOut = await validateTransition(
      { issue: { key: "NWP-4" } },
      { accountId: "acc-alice" },
      {
        config: { failure: "closed" },
        getIssueState: async () => {
          throw new Error("storage unavailable");
        },
      },
    );
    expect(failClosedOut).toEqual({ result: false, errorMessage: FAIL_CLOSED_MESSAGE });

    await expect(
      validateTransition(
        { issue: { key: "NWP-4" } },
        { accountId: "acc-alice" },
        {
          config: { failure: "open" },
          getIssueState: async () => {
            throw new NotImplementedError(
              "getIssueState",
              "harshkumarsingh12",
              "docs/specs/0002-core-service.md",
            );
          },
        },
      ),
    ).rejects.toThrow(NotImplementedError);
  });

  test("handles stale freshness keys with inline deterministic checkers and queues free-text judge jobs", async () => {
    const queued: GuardJob[] = [];
    const techRule = makeDecision("DEC-3", "avoid adding stripe SDK", {
      kind: "tech_choice",
      rule: { kind: "tech_choice", forbidTerms: ["stripe"], forbidPackages: ["stripe"] },
    });
    const freeRule = makeDecision("DEC-4", "log correlation IDs on all payment errors", {
      kind: "free_text",
      rule: { kind: "free_text" },
    });

    const techChecker = vi.fn<RuleChecker>((_rule, target) =>
      target.text?.includes("stripe")
        ? { decisionId: "DEC-3", verdict: "conflict", method: "rule", evidence: "stripe" }
        : { decisionId: "DEC-3", verdict: "ok", method: "rule" },
    );

    const oldKey: FreshnessKey = {
      textHash: "hash-v1",
      scopeKeys: ["project:NWP"],
      decisionRevisions: { "DEC-3": 1, "DEC-4": 1 },
    };
    const newKey: FreshnessKey = {
      textHash: "hash-v2",
      scopeKeys: ["project:NWP"],
      decisionRevisions: { "DEC-3": 1, "DEC-4": 1 },
    };
    expect(freshnessKeysEqual(oldKey, newKey)).toBe(false);

    // Fresh text introduces a deterministic violation -> blocks immediately even when stored state looked clear.
    const blockedInline = await validateTransition(
      { issue: { key: "NWP-5" } },
      { accountId: "acc-alice" },
      {
        now: BASE_TIME * 1000,
        decisions: [techRule, freeRule],
        canReadSource: async () => true,
        storedFreshnessKey: oldKey,
        computeFreshnessKey: async () => newKey,
        issueText: "Add stripe checkout library",
        ruleCheckers: { tech_choice: techChecker },
        queueJudge: async (job) => queued.push(job),
        getIssueState: async () => clearState({ state: "clear", stale: false }),
      },
    );

    expect(blockedInline.result).toBe(false);
    expect(blockedInline.errorMessage).toContain("DEC-3 (avoid adding stripe SDK)");
    expect(techChecker).toHaveBeenCalledTimes(1);
    expect(queued).toEqual([
      {
        issueKey: "NWP-5",
        eventType: "validator:stale",
        changedFields: ["freshness"],
        queuedAt: BASE_TIME * 1000,
      },
    ]);

    // Fixed deterministic text + strict mode waits for queued free-text judge check.
    queued.length = 0;
    const strictPending = await validateTransition(
      { issue: { key: "NWP-5" } },
      { accountId: "acc-alice" },
      {
        config: { mode: "strict" },
        decisions: [techRule, freeRule],
        canReadSource: async () => true,
        issueText: "Use the in-house gateway instead",
        ruleCheckers: { tech_choice: techChecker },
        queueJudge: async (job) => queued.push(job),
        getIssueState: async () =>
          clearState({
            state: "conflicts",
            stale: true,
            openConflicts: [{ decisionId: "DEC-3", verdict: "conflict", method: "rule", evidence: "stripe" }],
          }),
      },
    );

    expect(strictPending).toEqual({ result: false, errorMessage: STRICT_CHECKING_MESSAGE });
    expect(queued).toHaveLength(1);
  });
});
