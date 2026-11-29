import { beforeEach, describe, expect, test, vi } from "vitest";

const pushes: { key: string; body: unknown }[] = [];

vi.mock("@forge/events", () => ({
  Queue: class {
    constructor(private readonly params: { key: string }) {}
    async push(event: { body: unknown }) {
      pushes.push({ key: this.params.key, body: event.body });
      return { jobId: "job-1" };
    }
  },
}));

const { onIssueEvent, onCommentEvent, guardConsumer, GUARD_QUEUE, CAPTURE_QUEUE } =
  await import("./triggers");

beforeEach(() => {
  pushes.length = 0;
});

describe("issue trigger", () => {
  test("queues a guard job with the fields the update touched", async () => {
    await onIssueEvent({
      eventType: "avi:jira:updated:issue",
      issue: { key: "PREC-1" },
      changelog: { items: [{ field: "description" }, { field: "Component" }] },
    });
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({
      key: GUARD_QUEUE,
      body: {
        issueKey: "PREC-1",
        eventType: "avi:jira:updated:issue",
        changedFields: ["description", "Component"],
      },
    });
  });

  test("ignores events the app caused itself", async () => {
    await onIssueEvent({ selfGenerated: true, issue: { key: "PREC-1" } });
    expect(pushes).toHaveLength(0);
  });

  test("ignores events without an issue key", async () => {
    await onIssueEvent({ eventType: "avi:jira:created:issue" });
    expect(pushes).toHaveLength(0);
  });
});

describe("comment trigger", () => {
  test("queues a capture job with the comment id", async () => {
    await onCommentEvent({ issue: { key: "PREC-1" }, comment: { id: "10001" } });
    expect(pushes[0]).toMatchObject({ key: CAPTURE_QUEUE, body: { issueKey: "PREC-1", commentId: "10001" } });
  });

  test("ignores comments the app posted", async () => {
    await onCommentEvent({ selfGenerated: true, issue: { key: "PREC-1" }, comment: { id: "1" } });
    expect(pushes).toHaveLength(0);
  });
});

test("the guard consumer logs the job and how long it waited, without throwing", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await guardConsumer({
    queueName: GUARD_QUEUE,
    jobId: "job-1",
    eventId: "evt-1",
    body: {
      issueKey: "PREC-1",
      eventType: "avi:jira:updated:issue",
      changedFields: [],
      queuedAt: Date.now() - 50,
    },
  });
  const line = JSON.parse(String(log.mock.calls[0]?.[0]));
  expect(line).toMatchObject({ spike: "guard-consumer", issueKey: "PREC-1" });
  expect(line.waitedMs).toBeGreaterThanOrEqual(50);
  log.mockRestore();
});
