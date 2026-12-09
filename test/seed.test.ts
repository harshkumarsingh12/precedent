import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ConfirmDecisionInput, RecordDecisionInput } from "../src/core/contract";
import { NWP_WORK_ITEMS, type ScopeMapping } from "../src/seed/data";
import type { CaptureJob } from "../src/triggers";
import { ledger } from "./ledger";

interface MockProject {
  id: string;
  key: string;
  name: string;
  projectTemplateKey?: string;
}

interface MockComponent {
  id: string;
  name: string;
  project: string;
}

interface MockIssue {
  key: string;
  fields: Record<string, unknown>;
}

interface MockComment {
  id: string;
  issueKey: string;
  body: unknown;
}

const state = {
  project: null as MockProject | null,
  components: [] as MockComponent[],
  issues: [] as MockIssue[],
  comments: [] as MockComment[],
  capturePushes: [] as { key: string; body: CaptureJob }[],
  securityLevels: [{ id: "sec-1", name: "Restricted to Risk Ops" }] as { id: string; name: string }[],
  securityStatus: 200,
  nextProjectPostError: null as { status: number; message: string } | null,
  nextIssueSeq: 1,
  nextCommentSeq: 100,
  nextComponentSeq: 10,
};

function resetMockState() {
  state.project = null;
  state.components = [];
  state.issues = [];
  state.comments = [];
  state.capturePushes = [];
  state.securityLevels = [{ id: "sec-1", name: "Restricted to Risk Ops" }];
  state.securityStatus = 200;
  state.nextProjectPostError = null;
  state.nextIssueSeq = 1;
  state.nextCommentSeq = 100;
  state.nextComponentSeq = 10;
}

function jsonResponse(status: number, body?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 404 ? "Not Found" : "OK",
    headers: {} as never,
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body ?? "")),
    arrayBuffer: async () => new ArrayBuffer(0),
  };
}

const mockRequestJira = vi.fn(async (url: { value: string }, init?: { method?: string; body?: string }) => {
  const method = (init?.method ?? "GET").toUpperCase();
  const path = url.value;
  const payload = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;

  if (method === "GET" && path === "/rest/api/3/project/NWP") {
    return state.project
      ? jsonResponse(200, state.project)
      : jsonResponse(404, { errorMessages: ["Not found"] });
  }
  if (method === "DELETE" && path === "/rest/api/3/project/NWP?enableUndo=false") {
    if (!state.project) return jsonResponse(404, { errorMessages: ["Not found"] });
    state.project = null;
    state.components = [];
    state.issues = [];
    state.comments = [];
    return jsonResponse(204);
  }
  if (method === "POST" && path === "/rest/api/3/project") {
    if (state.nextProjectPostError) {
      return jsonResponse(state.nextProjectPostError.status, state.nextProjectPostError.message);
    }
    state.project = {
      id: "10001",
      key: String(payload?.key),
      name: String(payload?.name),
      projectTemplateKey: String(payload?.projectTemplateKey ?? ""),
    };
    return jsonResponse(201, state.project);
  }
  if (method === "GET" && path === "/rest/api/3/project/NWP/components") {
    return jsonResponse(200, state.components);
  }
  if (method === "POST" && path === "/rest/api/3/component") {
    const comp: MockComponent = {
      id: String(state.nextComponentSeq++),
      name: String(payload?.name),
      project: String(payload?.project),
    };
    state.components.push(comp);
    return jsonResponse(201, comp);
  }
  if (method === "GET" && path.startsWith("/rest/api/3/issuetype/project")) {
    return jsonResponse(200, [
      { id: "10002", name: "Task", subtask: false },
      { id: "10003", name: "Sub-task", subtask: true },
    ]);
  }
  if (method === "GET" && path === "/rest/api/3/project/NWP/securitylevel") {
    if (state.securityStatus !== 200) return jsonResponse(state.securityStatus, "Forbidden");
    return jsonResponse(200, { levels: state.securityLevels });
  }
  if (method === "POST" && path === "/rest/api/3/issue") {
    const key = `NWP-${state.nextIssueSeq++}`;
    const issue: MockIssue = {
      key,
      fields: (payload?.fields ?? {}) as Record<string, unknown>,
    };
    state.issues.push(issue);
    return jsonResponse(201, { id: String(1000 + state.nextIssueSeq), key });
  }
  const commentMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/comment$/.exec(path);
  if (method === "POST" && commentMatch) {
    const comment: MockComment = {
      id: String(state.nextCommentSeq++),
      issueKey: commentMatch[1]!,
      body: payload?.body,
    };
    state.comments.push(comment);
    return jsonResponse(201, { id: comment.id });
  }

  return jsonResponse(404, `Unhandled ${method} ${path}`);
});

vi.mock("@forge/api", () => ({
  default: {
    asUser: () => ({
      requestJira: mockRequestJira,
    }),
  },
  route: (strings: TemplateStringsArray, ...values: unknown[]) => ({
    value: strings.reduce((acc, s, i) => acc + s + (i < values.length ? String(values[i]) : ""), ""),
  }),
}));

vi.mock("@forge/events", () => ({
  Queue: class {
    constructor(private readonly params: { key: string }) {}
    async push(event: { body: CaptureJob }) {
      state.capturePushes.push({ key: this.params.key, body: event.body });
      return { jobId: `job-${state.capturePushes.length}` };
    }
  },
}));

const { resetSampleWorkspace, seedSampleWorkspace } = await import("../src/seed/index");

beforeEach(() => {
  resetMockState();
  mockRequestJira.mockClear();
});

// Spec 0010: sample workspace.
ledger(
  "M3",
  "hoursgotviral-dev",
  "the sample workspace seeds NWP with four proposed decisions, and a rerun duplicates nothing",
  async () => {
    const first = await seedSampleWorkspace({ ctx: { accountId: "acc-admin-1" } });
    const second = await seedSampleWorkspace({ ctx: { accountId: "acc-admin-1" } });
    expect(first).toMatchObject({ projectKey: "NWP", created: true, proposedDecisions: 4 });
    expect(second.created).toBe(false);
  },
);

describe("sample workspace seed and capture trigger", () => {
  test("seeds Jira NWP idempotently, queues 4 capture jobs, and counts only recorded decisions", async () => {
    const first = await seedSampleWorkspace({ ctx: { accountId: "acc-admin-1" } });
    const second = await seedSampleWorkspace({ ctx: { accountId: "acc-admin-1" } });

    expect(first).toMatchObject({
      projectKey: "NWP",
      created: true,
      proposedDecisions: 0,
      acceptedDecisions: 0,
      queuedCaptureJobs: 4,
      workItemsCreated: 12,
      restrictedIssueKey: "NWP-9",
      skippedRestricted: false,
    });
    expect(second).toEqual({
      projectKey: "NWP",
      created: false,
      proposedDecisions: 0,
      queuedCaptureJobs: 0,
    });

    expect(mockRequestJira).not.toHaveBeenCalledWith(
      expect.objectContaining({ value: "/rest/api/3/myself" }),
      expect.anything(),
    );
    expect(state.project?.projectTemplateKey).toBe("com.pyxis.greenhopper.jira:gh-simplified-kanban-classic");
    expect(state.components.map((c) => c.name)).toEqual(["loyalty", "checkout", "platform", "finance"]);
    expect(state.issues).toHaveLength(12);
    expect(state.comments).toHaveLength(5);

    // Exactly the 4 decision comments (DEC-1..DEC-4) are queued on capture-queue, once.
    expect(state.capturePushes).toHaveLength(4);
    expect(state.capturePushes.every((p) => p.key === "capture-queue")).toBe(true);
    expect(state.capturePushes.map((p) => p.body.issueKey)).toEqual(["NWP-1", "NWP-2", "NWP-3", "NWP-4"]);
    expect(state.capturePushes.map((p) => p.body.commentId)).toEqual(["100", "101", "102", "103"]);

    const restricted = state.issues.find((i) => i.key === "NWP-9");
    expect(restricted?.fields.security).toEqual({ id: "sec-1" });
  });

  test("resetSampleWorkspace permanently deletes NWP with enableUndo=false and allows fresh seed with capture", async () => {
    expect(await resetSampleWorkspace()).toEqual({ projectKey: "NWP", reset: false });

    await seedSampleWorkspace({ ctx: { accountId: "acc-admin-1" } });
    expect(state.project?.key).toBe("NWP");
    expect(state.issues).toHaveLength(12);
    expect(state.capturePushes).toHaveLength(4);

    const cleanup = vi.fn(async () => {});
    expect(await resetSampleWorkspace({ onReset: cleanup })).toEqual({ projectKey: "NWP", reset: true });
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(state.project).toBeNull();
    expect(state.issues).toHaveLength(0);
    expect(mockRequestJira).toHaveBeenCalledWith(
      expect.objectContaining({ value: "/rest/api/3/project/NWP?enableUndo=false" }),
      expect.objectContaining({ method: "DELETE" }),
    );

    expect(await resetSampleWorkspace()).toEqual({ projectKey: "NWP", reset: false });

    const reseeded = await seedSampleWorkspace({ ctx: { accountId: "acc-admin-1" } });
    expect(reseeded).toMatchObject({
      projectKey: "NWP",
      created: true,
      queuedCaptureJobs: 4,
      workItemsCreated: 12,
    });
    expect(state.issues).toHaveLength(12);
    expect(state.capturePushes).toHaveLength(8);
  });

  test("routes DEC-1..DEC-4 only through capture-queue, records+confirms DEC-5 directly, and forwards config:scopes", async () => {
    const recorded: RecordDecisionInput[] = [];
    const confirmed: ConfirmDecisionInput[] = [];
    const scopeMappings: ScopeMapping[] = [];

    const res = await seedSampleWorkspace({
      ctx: { accountId: "acc-custom" },
      recordDecision: async (_ctx, input) => {
        recorded.push(input);
        return { decision: { id: "DEC-5" } };
      },
      confirmDecision: async (_ctx, input) => {
        confirmed.push(input);
      },
      setScopeMappings: async (_ctx, mappings) => {
        scopeMappings.push(...mappings);
      },
    });

    expect(res).toMatchObject({
      projectKey: "NWP",
      created: true,
      proposedDecisions: 0,
      acceptedDecisions: 1,
      queuedCaptureJobs: 4,
      workItemsCreated: 12,
      restrictedIssueKey: "NWP-9",
      skippedRestricted: false,
    });
    // DEC-1..DEC-4 go exclusively via capture-queue; only restricted DEC-5 calls recordDecision directly.
    expect(state.capturePushes.map((p) => p.body.issueKey)).toEqual(["NWP-1", "NWP-2", "NWP-3", "NWP-4"]);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      scope: "project:NWP",
      source: { type: "comment", issueKey: "NWP-9", commentId: "104" },
    });
    expect(confirmed).toEqual([{ id: "DEC-5" }]);
    expect(scopeMappings).toEqual([
      { scopeKey: "component:NWP/loyalty", repoScope: "repo:loyalty-service" },
      { scopeKey: "component:NWP/checkout", repoScope: "repo:checkout-service" },
    ]);
    expect(NWP_WORK_ITEMS.flatMap((w) => (w.decision ? [w.decision.scope] : []))).toEqual([
      "site",
      "project:NWP",
      ["component:NWP/loyalty", "component:NWP/checkout"],
      "component:NWP/loyalty",
      "project:NWP",
    ]);
  });

  test("skips restricted item and DEC-5 without leaking on sites lacking issue security schemes", async () => {
    state.securityStatus = 403;
    const recorded: RecordDecisionInput[] = [];
    const confirmed: ConfirmDecisionInput[] = [];

    const res = await seedSampleWorkspace({
      leadAccountId: "acc-free-admin",
      recordDecision: async (_ctx, input) => {
        recorded.push(input);
        return { decision: { id: "DEC-5" } };
      },
      confirmDecision: async (_ctx, input) => {
        confirmed.push(input);
      },
    });

    expect(res.proposedDecisions).toBe(0);
    expect(res.acceptedDecisions).toBe(0);
    expect(res.queuedCaptureJobs).toBe(4);
    expect(res.workItemsCreated).toBe(11);
    expect(res.restrictedIssueKey).toBeUndefined();
    expect(res.skippedRestricted).toBe(true);
    expect(res.warning).toMatch(/security level/i);
    expect(state.issues).toHaveLength(11);
    expect(state.comments).toHaveLength(4);
    expect(state.capturePushes).toHaveLength(4);
    expect(recorded).toHaveLength(0);
    expect(confirmed).toHaveLength(0);
  });

  test("fails when invoking accountId is missing and propagates Jira API errors without queueing capture", async () => {
    await expect(seedSampleWorkspace()).rejects.toThrow(/accountId/i);
    expect(state.capturePushes).toHaveLength(0);
    expect(state.project).toBeNull();

    state.nextProjectPostError = { status: 403, message: "Administer Jira permission required" };
    await expect(seedSampleWorkspace({ ctx: { accountId: "acc-admin-1" } })).rejects.toThrow(/403/);
    expect(state.capturePushes).toHaveLength(0);
    expect(state.project).toBeNull();
  });
});
