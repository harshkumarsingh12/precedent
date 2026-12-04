import { beforeEach, describe, expect, test, vi } from "vitest";
import type { RecordDecisionInput } from "../src/core/contract";
import type { CaptureJob } from "../src/triggers";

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

  if (method === "GET" && path === "/rest/api/3/myself") {
    return jsonResponse(200, { accountId: "acc-admin-1" });
  }
  if (method === "GET" && path === "/rest/api/3/project/NWP") {
    return state.project
      ? jsonResponse(200, state.project)
      : jsonResponse(404, { errorMessages: ["Not found"] });
  }
  if (method === "DELETE" && path === "/rest/api/3/project/NWP") {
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
describe("sample workspace seed and capture trigger", () => {
  test("the sample workspace seeds NWP with four proposed decisions, and a rerun duplicates nothing", async () => {
    const first = await seedSampleWorkspace();
    const second = await seedSampleWorkspace();

    expect(first).toMatchObject({ projectKey: "NWP", created: true, proposedDecisions: 4 });
    expect(second.created).toBe(false);
    expect(second.proposedDecisions).toBe(0);
    expect(second.queuedCaptureJobs).toBe(0);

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

  test("resetSampleWorkspace deletes NWP idempotently and allows fresh seed with capture", async () => {
    expect(await resetSampleWorkspace()).toEqual({ projectKey: "NWP", reset: false });

    await seedSampleWorkspace();
    expect(state.capturePushes).toHaveLength(4);

    const cleanup = vi.fn(async () => {});
    expect(await resetSampleWorkspace({ onReset: cleanup })).toEqual({ projectKey: "NWP", reset: true });
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(state.project).toBeNull();
    expect(await resetSampleWorkspace()).toEqual({ projectKey: "NWP", reset: false });

    const reseeded = await seedSampleWorkspace();
    expect(reseeded).toMatchObject({
      projectKey: "NWP",
      created: true,
      proposedDecisions: 4,
      queuedCaptureJobs: 4,
    });
    expect(state.capturePushes).toHaveLength(8);
  });

  test("records proposed decisions when core recorder is wired and handles missing security schemes", async () => {
    state.securityStatus = 403;
    const recorded: RecordDecisionInput[] = [];

    const res = await seedSampleWorkspace({
      leadAccountId: "acc-custom",
      recordDecision: async (_ctx, input) => {
        recorded.push(input);
      },
    });

    expect(res.proposedDecisions).toBe(4);
    expect(recorded).toHaveLength(5);
    expect(recorded.slice(0, 4).map((r) => r.source)).toEqual([
      { type: "comment", issueKey: "NWP-1", commentId: "100" },
      { type: "comment", issueKey: "NWP-2", commentId: "101" },
      { type: "comment", issueKey: "NWP-3", commentId: "102" },
      { type: "comment", issueKey: "NWP-4", commentId: "103" },
    ]);
  });

  test("propagates Jira API errors instead of queueing capture or claiming success", async () => {
    state.nextProjectPostError = { status: 403, message: "Administer Jira permission required" };
    await expect(seedSampleWorkspace()).rejects.toThrow(/403/);
    expect(state.capturePushes).toHaveLength(0);
    expect(state.project).toBeNull();
  });
});
