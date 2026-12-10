import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Ctx, Decision } from "../core/contract";
import {
  DEFAULT_PERMISSION_TTL_SECONDS,
  canReadSource,
  clearPermissionCache,
  createPermissionCache,
  filterVisible,
  type JiraClient,
} from "./index";

const BASE_TIME = 1_796_000_000;

const ctxFor = (accountId: string | null, over: Partial<Ctx> = {}): Ctx => ({
  accountId,
  origin: "panel",
  asUser: accountId !== null,
  now: BASE_TIME,
  ...over,
});

function makeDecision(id: string, issueKey?: string, extra: Partial<Decision> = {}): Decision {
  return {
    id,
    statement: `Rule for ${id}`,
    kind: "free_text",
    rule: { kind: "free_text" },
    status: "accepted",
    ownerAccountId: "acc-owner",
    scopeKeys: ["project:NWP"],
    revision: 1,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    source: issueKey ? { type: "issue", issueKey } : { type: "manual" },
    confidence: 1,
    ...extra,
  };
}

function mockResponse(status: number) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : status === 403 ? "Forbidden" : "Not Found",
    headers: {} as never,
    json: async () => ({}),
    text: async () => "",
    arrayBuffer: async () => new ArrayBuffer(0),
  };
}

function createMockJira(statusesByAccount: Record<string, Record<string, number>>) {
  const calls: { accountId: string | null; url: string }[] = [];
  const jira = (ctx: Ctx): JiraClient => ({
    requestJira: async (url) => {
      calls.push({ accountId: ctx.accountId, url: url.value });
      const table = (ctx.accountId ? statusesByAccount[ctx.accountId] : undefined) ?? {};
      const status = table[url.value] ?? 404;
      return mockResponse(status);
    },
  });
  return { jira, calls };
}

beforeEach(() => {
  clearPermissionCache();
});

describe("canReadSource", () => {
  test("allows access when acting user can open Jira issue or comment source", async () => {
    const { jira, calls } = createMockJira({
      "acc-alice": {
        "/rest/api/3/issue/NWP-1?fields=id": 200,
        "/rest/api/3/issue/NWP-2/comment/101": 200,
      },
    });

    await expect(
      canReadSource(ctxFor("acc-alice"), { type: "issue", issueKey: "NWP-1" }, { jira }),
    ).resolves.toBe(true);
    await expect(
      canReadSource(ctxFor("acc-alice"), { type: "comment", issueKey: "NWP-2", commentId: "101" }, { jira }),
    ).resolves.toBe(true);
    expect(calls).toHaveLength(2);
  });

  test("denies access on 403 and 404 responses (never more visible than source)", async () => {
    const { jira } = createMockJira({
      "acc-restricted": {
        "/rest/api/3/issue/NWP-9?fields=id": 403,
        "/rest/api/3/issue/NWP-404?fields=id": 404,
      },
    });

    await expect(
      canReadSource(ctxFor("acc-restricted"), { type: "issue", issueKey: "NWP-9" }, { jira }),
    ).resolves.toBe(false);
    await expect(
      canReadSource(ctxFor("acc-restricted"), { type: "issue", issueKey: "NWP-404" }, { jira }),
    ).resolves.toBe(false);
  });

  test("fails closed when asUser is false or accountId is missing without calling Jira", async () => {
    const requestJira = vi.fn(async () => mockResponse(200));
    const jira: JiraClient = { requestJira };

    await expect(
      canReadSource(
        { accountId: null, origin: "trigger", asUser: false, now: BASE_TIME },
        { type: "issue", issueKey: "NWP-1" },
        { jira },
      ),
    ).resolves.toBe(false);
    await expect(
      canReadSource(
        { accountId: "acc-alice", origin: "trigger", asUser: false, now: BASE_TIME },
        { type: "manual" },
        { jira },
      ),
    ).resolves.toBe(false);
    await expect(
      canReadSource(
        { accountId: "   ", origin: "mcp", asUser: true, now: BASE_TIME },
        { type: "issue", issueKey: "NWP-1" },
        { jira },
      ),
    ).resolves.toBe(false);
    expect(requestJira).not.toHaveBeenCalled();
  });

  test("caches decisions per user and source until TTL expiry and supports bypassCache", async () => {
    const cache = createPermissionCache();
    const { jira, calls } = createMockJira({
      "acc-alice": { "/rest/api/3/issue/NWP-1?fields=id": 200 },
      "acc-bob": { "/rest/api/3/issue/NWP-1?fields=id": 403 },
    });

    const source = { type: "issue" as const, issueKey: "NWP-1" };

    // First read for Alice hits Jira; second within TTL uses cache.
    expect(await canReadSource(ctxFor("acc-alice"), source, { jira, cache })).toBe(true);
    expect(
      await canReadSource(
        ctxFor("acc-alice", { now: BASE_TIME + DEFAULT_PERMISSION_TTL_SECONDS - 1 }),
        source,
        { jira, cache },
      ),
    ).toBe(true);
    expect(calls).toHaveLength(1);

    // Bob's cache is isolated from Alice's and records Bob's 403 independently.
    expect(await canReadSource(ctxFor("acc-bob"), source, { jira, cache })).toBe(false);
    expect(calls).toHaveLength(2);

    // At or past TTL expiry, Jira is queried again.
    expect(
      await canReadSource(ctxFor("acc-alice", { now: BASE_TIME + DEFAULT_PERMISSION_TTL_SECONDS }), source, {
        jira,
        cache,
      }),
    ).toBe(true);
    expect(calls).toHaveLength(3);

    // Resolution actions always re-check when bypassCache is set.
    expect(
      await canReadSource(
        ctxFor("acc-alice", { now: BASE_TIME + DEFAULT_PERMISSION_TTL_SECONDS + 1 }),
        source,
        { jira, cache, bypassCache: true },
      ),
    ).toBe(true);
    expect(calls).toHaveLength(4);
  });

  test("fails closed on transient HTTP/network errors without poisoning the cache", async () => {
    const cache = createPermissionCache();
    const requestJira = vi
      .fn<JiraClient["requestJira"]>()
      .mockResolvedValueOnce(mockResponse(500))
      .mockRejectedValueOnce(new Error("network timeout"))
      .mockResolvedValueOnce(mockResponse(200));
    const jira: JiraClient = { requestJira };

    expect(
      await canReadSource(ctxFor("acc-alice"), { type: "issue", issueKey: "NWP-1" }, { jira, cache }),
    ).toBe(false);
    expect(
      await canReadSource(ctxFor("acc-alice"), { type: "issue", issueKey: "NWP-1" }, { jira, cache }),
    ).toBe(false);
    expect(
      await canReadSource(ctxFor("acc-alice"), { type: "issue", issueKey: "NWP-1" }, { jira, cache }),
    ).toBe(true);
    expect(requestJira).toHaveBeenCalledTimes(3);
  });
});

describe("filterVisible", () => {
  test("keeps only readable decisions, preserves order, deduplicates source lookups, and counts hiddenCount", async () => {
    const { jira, calls } = createMockJira({
      "acc-restricted": {
        "/rest/api/3/issue/NWP-1?fields=id": 200,
        "/rest/api/3/issue/NWP-3?fields=id": 200,
        "/rest/api/3/issue/NWP-9?fields=id": 403,
        "/rest/api/3/issue/NWP-10?fields=id": 404,
      },
    });

    const decisions = [
      makeDecision("DEC-1", "NWP-1"),
      makeDecision("DEC-5", "NWP-9"),
      makeDecision("DEC-3", "NWP-3", { source: { type: "comment", issueKey: "NWP-3" } }),
      makeDecision("DEC-6", "NWP-9"),
      makeDecision("DEC-7", "NWP-10"),
    ];

    const out = await filterVisible(ctxFor("acc-restricted"), decisions, { jira });
    expect(out.visible.map((d) => d.id)).toEqual(["DEC-1", "DEC-3"]);
    expect(out.hiddenCount).toBe(3);
    // NWP-9 was referenced twice but queried only once.
    expect(calls).toHaveLength(4);
  });

  test("hides every decision with accurate hiddenCount when trigger context lacks asUser", async () => {
    const requestJira = vi.fn(async () => mockResponse(200));
    const decisions = [makeDecision("DEC-1", "NWP-1"), makeDecision("DEC-2")];

    const out = await filterVisible(
      { accountId: null, origin: "trigger", asUser: false, now: BASE_TIME },
      decisions,
      { jira: { requestJira } },
    );
    expect(out).toEqual({ visible: [], hiddenCount: 2 });
    expect(requestJira).not.toHaveBeenCalled();
  });
});
