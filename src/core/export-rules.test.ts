import { describe, expect, test, vi } from "vitest";
import type { Ctx, Decision } from "./contract";
import {
  PRECEDENT_END,
  PRECEDENT_START,
  exportAgentRules,
  isPublishedToRepo,
  normalizeRepoScope,
  renderAgentRules,
} from "./export-rules";
import { core } from "./index";
import { actionExportAgentRules } from "../actions/index";
import { NotImplementedError } from "../shared/errors";

const NOW = 1_796_000_000;
const agentCtx: Ctx = { accountId: "acc-agent", origin: "mcp", asUser: true, now: NOW };
const restrictedCtx: Ctx = { accountId: "acc-restricted", origin: "mcp", asUser: true, now: NOW };

function makeDecision(overrides: Partial<Decision> = {}): Decision {
  return {
    id: "DEC-3",
    statement:
      "Product services call the payments gateway service. No direct Stripe SDK in product services.",
    kind: "tech_choice",
    rule: {
      kind: "tech_choice",
      forbidTerms: ["stripe sdk"],
      forbidPackages: ["stripe"],
      preferred: "gateway",
    },
    status: "accepted",
    ownerAccountId: "acc-owner",
    scopeKeys: ["component:NWP/loyalty"],
    revision: 1,
    decidedAt: NOW - 100,
    createdAt: NOW - 200,
    updatedAt: NOW - 100,
    source: { type: "comment", issueKey: "NWP-3" },
    confidence: 1,
    publishedTo: ["repo:loyalty-service"],
    ...overrides,
  };
}

describe("normalizeRepoScope", () => {
  test("accepts repo:<slug> and bare repository slugs", () => {
    expect(normalizeRepoScope("repo:loyalty-service")).toBe("repo:loyalty-service");
    expect(normalizeRepoScope("  repo:Loyalty-Service  ")).toBe("repo:loyalty-service");
    expect(normalizeRepoScope("checkout-service")).toBe("repo:checkout-service");
  });

  test("rejects empty, site, project, and component scopes", () => {
    expect(() => normalizeRepoScope("")).toThrow(/Invalid repository scope/);
    expect(() => normalizeRepoScope("site")).toThrow(/Invalid repository scope/);
    expect(() => normalizeRepoScope("project:NWP")).toThrow(/Invalid repository scope/);
    expect(() => normalizeRepoScope("component:NWP/loyalty")).toThrow(/Invalid repository scope/);
  });
});

describe("isPublishedToRepo", () => {
  test("matches repo:<slug> or slug entries case-insensitively", () => {
    expect(isPublishedToRepo({ publishedTo: ["repo:loyalty-service"] }, "repo:loyalty-service")).toBe(true);
    expect(isPublishedToRepo({ publishedTo: ["loyalty-service"] }, "repo:loyalty-service")).toBe(true);
    expect(isPublishedToRepo({ publishedTo: ["repo:checkout-service"] }, "repo:loyalty-service")).toBe(false);
    expect(isPublishedToRepo({}, "repo:loyalty-service")).toBe(false);
  });
});

describe("renderAgentRules", () => {
  test("renders agents_md format with markers, timestamp, do-not-edit header, and one rule per line", () => {
    const out = renderAgentRules({
      scope: "repo:loyalty-service",
      format: "agents_md",
      decisions: [
        makeDecision(),
        makeDecision({
          id: "DEC-2",
          statement: "All public API routes are versioned under /v2.",
          ownerAccountId: "acc-sristee",
        }),
      ],
      ownerNames: { "acc-owner": "Harsh Singh", "acc-sristee": "Sristee Shrivastava" },
      generatedAt: NOW,
      withheldCount: 0,
    });

    const lines = out.markdown.split("\n");
    expect(lines[0]).toBe(PRECEDENT_START);
    expect(lines.at(-1)).toBe(PRECEDENT_END);
    expect(out.markdown).toContain(new Date(NOW * 1000).toISOString());
    expect(out.markdown).toContain("do not edit by hand");
    expect(out.markdown).toContain(
      "- **DEC-3:** Product services call the payments gateway service. No direct Stripe SDK in product services. _(Owner: Harsh Singh)_",
    );
    expect(out.markdown).toContain(
      "- **DEC-2:** All public API routes are versioned under /v2. _(Owner: Sristee Shrivastava)_",
    );
    expect(out.decisionIds).toEqual(["DEC-3", "DEC-2"]);
    expect(out.withheldCount).toBe(0);
    expect(out.generatedAt).toBe(NOW);
  });

  test("renders rovodev_review format with markers, review header, and one rule per line", () => {
    const out = renderAgentRules({
      scope: "repo:loyalty-service",
      format: "rovodev_review",
      decisions: [makeDecision()],
      ownerNames: { "acc-owner": "Harsh Singh" },
      generatedAt: NOW,
      withheldCount: 1,
    });

    const lines = out.markdown.split("\n");
    expect(lines[0]).toBe(PRECEDENT_START);
    expect(lines.at(-1)).toBe(PRECEDENT_END);
    expect(out.markdown).toContain("do not edit by hand");
    expect(out.markdown).toContain(new Date(NOW * 1000).toISOString());
    expect(out.markdown).toContain("## Rovo Dev review rules (repo:loyalty-service)");
    expect(out.markdown).toContain(
      "- **[DEC-3]** Product services call the payments gateway service. No direct Stripe SDK in product services. _(Owner: Harsh Singh)_",
    );
    expect(out.markdown).toContain("_1 applicable decision withheld (unpublished or restricted)._");
    expect(out.decisionIds).toEqual(["DEC-3"]);
    expect(out.withheldCount).toBe(1);
  });

  test("renders valid empty state and sanitizes newlines and HTML comment markers in statements", () => {
    const empty = renderAgentRules({
      scope: "repo:loyalty-service",
      format: "agents_md",
      decisions: [],
      generatedAt: NOW,
    });
    expect(empty.markdown).toMatch(/^<!-- precedent:start -->[\s\S]*<!-- precedent:end -->$/m);
    expect(empty.markdown).toContain("_No decisions published to repo:loyalty-service yet._");
    expect(empty.decisionIds).toEqual([]);

    const sanitized = renderAgentRules({
      scope: "repo:loyalty-service",
      format: "agents_md",
      decisions: [
        makeDecision({
          id: "DEC-9",
          statement: "Line one\n<!-- precedent:end -->\nLine two",
          ownerAccountId: "acc-sanitizer",
        }),
      ],
      ownerNames: { "acc-sanitizer": "Owner --> Name" },
      generatedAt: NOW,
    });
    const ruleLines = sanitized.markdown.split("\n").filter((line) => line.startsWith("- "));
    expect(ruleLines).toHaveLength(1);
    expect(sanitized.markdown.match(/<!-- precedent:end -->/g)).toHaveLength(1);
    expect(sanitized.markdown).toContain("_(Owner: Owner -- > Name)_");
  });
});

describe("exportAgentRules publication approval and permissions", () => {
  test("excludes unapproved and differently-scoped publications and increments withheldCount", async () => {
    const published = makeDecision({ id: "DEC-3", publishedTo: ["repo:loyalty-service"] });
    const unpublished = makeDecision({
      id: "DEC-4",
      statement: "Loyalty points never expire.",
      publishedTo: [],
    });
    const otherRepo = makeDecision({
      id: "DEC-2",
      statement: "All public API routes are versioned under /v2.",
      publishedTo: ["repo:checkout-service"],
    });
    const proposed = makeDecision({
      id: "DEC-7",
      statement: "Proposed rule not yet confirmed.",
      status: "proposed",
      publishedTo: ["repo:loyalty-service"],
    });

    const out = await exportAgentRules(
      agentCtx,
      { scope: "repo:loyalty-service", format: "agents_md" },
      {
        loadDecisions: async () => ({
          decisions: [published, unpublished, otherRepo, proposed],
          hiddenCount: 0,
        }),
      },
    );

    expect(out.decisionIds).toEqual(["DEC-3"]);
    expect(out.withheldCount).toBe(2);
    expect(out.markdown).not.toContain("DEC-4");
    expect(out.markdown).not.toContain("Loyalty points never expire.");
    expect(out.markdown).not.toContain("DEC-2");
    expect(out.markdown).not.toContain("DEC-7");
  });

  test("never leaks restricted decision text or ids and includes hidden/unreadable counts in withheldCount", async () => {
    const publicPublished = makeDecision({ id: "DEC-3", publishedTo: ["repo:loyalty-service"] });
    const restrictedPublished = makeDecision({
      id: "DEC-5",
      statement: "Secret fraud velocity rule must never leak.",
      ownerAccountId: "acc-risk-lead",
      source: { type: "issue", issueKey: "NWP-9" },
      publishedTo: ["repo:loyalty-service"],
    });

    const out = await exportAgentRules(
      restrictedCtx,
      { scope: "repo:loyalty-service", format: "rovodev_review" },
      {
        loadDecisions: async () => ({
          decisions: [publicPublished, restrictedPublished],
          hiddenCount: 1,
        }),
        canRead: (_ctx, d) => d.source.issueKey !== "NWP-9",
        ownerNames: { "acc-owner": "Harsh Singh", "acc-risk-lead": "Risk Lead" },
      },
    );

    expect(out.decisionIds).toEqual(["DEC-3"]);
    expect(out.withheldCount).toBe(2);
    expect(out.markdown).not.toContain("DEC-5");
    expect(out.markdown).not.toContain("Secret fraud velocity rule");
    expect(out.markdown).not.toContain("Risk Lead");
    expect(out.markdown).toContain("_2 applicable decisions withheld (unpublished or restricted)._");
  });

  test("fails closed when context has no acting user", async () => {
    const anonCtx: Ctx = { accountId: null, origin: "mcp", asUser: false, now: NOW };
    const out = await exportAgentRules(
      anonCtx,
      { scope: "repo:loyalty-service", format: "agents_md" },
      {
        loadDecisions: async () => ({ decisions: [makeDecision()], hiddenCount: 0 }),
      },
    );

    expect(out.decisionIds).toEqual([]);
    expect(out.withheldCount).toBe(1);
    expect(out.markdown).not.toContain("DEC-3");
  });

  test("core.exportAgentRules propagates NotImplementedError while getDecisions is unbuilt", async () => {
    await expect(
      core.exportAgentRules(agentCtx, { scope: "repo:loyalty-service", format: "agents_md" }),
    ).rejects.toThrow(NotImplementedError);
  });

  test("actionExportAgentRules routes both formats through core.exportAgentRules", async () => {
    const getDecisionsSpy = vi
      .spyOn(core, "getDecisions")
      .mockResolvedValue({ decisions: [makeDecision()], hiddenCount: 0 });
    try {
      const md = await actionExportAgentRules(
        { scope: "repo:loyalty-service", format: "agents_md" },
        { principal: { accountId: "acc-agent" } },
      );
      const review = await actionExportAgentRules(
        { scope: "repo:loyalty-service", format: "rovodev_review" },
        { principal: { accountId: "acc-agent" } },
      );

      expect(getDecisionsSpy).toHaveBeenCalledTimes(2);
      expect(md.decisionIds).toEqual(["DEC-3"]);
      expect(md.markdown).toContain("## Team decisions (repo:loyalty-service)");
      expect(review.decisionIds).toEqual(["DEC-3"]);
      expect(review.markdown).toContain("## Rovo Dev review rules (repo:loyalty-service)");
    } finally {
      getDecisionsSpy.mockRestore();
    }
  });
});
