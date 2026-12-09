import { expect, test, vi } from "vitest";
import { actionExportAgentRules, actionGetDecisions, scopeOf } from "./index";

test("a missing scope falls back to the Jira project the action was invoked from", () => {
  expect(scopeOf({ context: { jira: { projectKey: "PREC" } } })).toBe("PREC");
  expect(scopeOf({ scope: "  repo:loyalty-service ", context: { jira: { projectKey: "PREC" } } })).toBe(
    "repo:loyalty-service",
  );
  expect(scopeOf({ scope: 42 })).toBe("");
});

test("spike: get-decisions answers with the sample decisions while the core is unbuilt", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const out = await actionGetDecisions({ scope: "NWP" }, { principal: { accountId: "acc-1" } });
  expect(out.decisions.map((d) => d.id)).toEqual(["DEC-1", "DEC-2", "DEC-3", "DEC-4"]);
  expect(out.note).toMatch(/Sample decisions/);

  const line = JSON.parse(String(log.mock.calls[0]?.[0]));
  expect(line).toMatchObject({ spike: "action", action: "get-decisions", hasUser: true });
  expect(JSON.stringify(line)).not.toContain("acc-1"); // never log account ids
  log.mockRestore();
});

test("export-agent-rules rejects missing scope instead of falling back to the Jira project", async () => {
  await expect(
    actionExportAgentRules(
      { context: { jira: { projectKey: "NWP" } } },
      { principal: { accountId: "acc-1" } },
    ),
  ).rejects.toThrow(/Invalid repository scope/);
  await expect(actionExportAgentRules({}, { principal: { accountId: "acc-1" } })).rejects.toThrow(
    /Invalid repository scope/,
  );
  await expect(
    actionExportAgentRules({ scope: "project:NWP" }, { principal: { accountId: "acc-1" } }),
  ).rejects.toThrow(/Invalid repository scope/);
});
