import { expect, test } from "vitest";
import { owner } from "../../../test/fixtures";
import { NotImplementedError } from "../../shared/errors";
import { MOCK_DECISIONS, MOCK_PANEL } from "../mock";
import { loadPanel, runAction } from "./load";

const unbuilt = {
  getIssueState: async () => {
    throw new NotImplementedError("getIssueState", "harshkumarsingh12", "docs/specs/0002-core-service.md");
  },
  getDecisions: async () => {
    throw new NotImplementedError("getDecisions", "harshkumarsingh12", "docs/specs/0002-core-service.md");
  },
};

test("assembles the panel from the core: accepted decisions and proposals for the work item", async () => {
  const calls: unknown[] = [];
  const core = {
    getIssueState: async () => MOCK_PANEL.clear.issue,
    getDecisions: async (_ctx: unknown, input: { scope: string; status?: string }) => {
      calls.push(input);
      return { decisions: input.status === "proposed" ? [] : MOCK_DECISIONS, hiddenCount: 0 };
    },
  };
  const data = await loadPanel(core, owner, "PREC-1");
  expect(data.decisions).toBe(MOCK_DECISIONS);
  expect(data.proposals).toEqual([]);
  expect(data.canConfirm).toBe(false); // not in the contract yet; never guessed in the UI
  expect(calls).toEqual([
    { scope: "PREC-1", status: "accepted" },
    { scope: "PREC-1", status: "proposed" },
  ]);
});

test("while the core is unbuilt, the panel shows the mock state named by the Forge variable", async () => {
  expect(await loadPanel(unbuilt, owner, "PREC-1", "conflicts")).toBe(MOCK_PANEL.conflicts);
  expect(await loadPanel(unbuilt, owner, "PREC-1", undefined)).toBe(MOCK_PANEL.empty);
  expect(await loadPanel(unbuilt, owner, "PREC-1", "nonsense")).toBe(MOCK_PANEL.empty);
});

test("other errors reach the panel, which shows its error state", async () => {
  const broken = {
    getIssueState: async () => Promise.reject(new Error("storage down")),
    getDecisions: async () => ({ decisions: [], hiddenCount: 0 }),
  };
  await expect(loadPanel(broken, owner, "PREC-1")).rejects.toThrow("storage down");
  await expect(loadPanel(unbuilt, owner, "not a key")).rejects.toThrow("work item key");
});

test("an action the core cannot do yet becomes a plain message", async () => {
  expect(await runAction(async () => ({}))).toEqual({ ok: true });
  expect(await runAction(unbuilt.getDecisions)).toEqual({
    ok: false,
    message: "This action is not available yet. It arrives with the core service.",
  });
  await expect(runAction(() => Promise.reject(new Error("x")))).rejects.toThrow("x");
});
