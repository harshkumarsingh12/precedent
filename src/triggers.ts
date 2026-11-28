import { Queue, type AsyncEvent } from "@forge/events";

/**
 * Jira triggers push jobs to async queues and return at once, so model calls never run inside a trigger's time
 * limit (spec 0004, 0003). Consumers do the work.
 *
 * M1 spike (#15): the consumers only log what they received and how long the job waited in the queue, to prove
 * the trigger → queue → consumer path on a real site and to measure it. The guard and capture logic replaces the
 * consumer bodies in M2; the payload shapes below are the contract between triggers and consumers.
 */

export const GUARD_QUEUE = "guard-queue";
export const CAPTURE_QUEUE = "capture-queue";

/** The parts of a Jira issue event we read (avi:jira:created|updated:issue). */
export interface IssueEvent {
  eventType?: string;
  selfGenerated?: boolean;
  issue?: { id?: string; key?: string };
  changelog?: { items?: { field?: string }[] };
}

/** The parts of avi:jira:commented:issue we read. */
export interface CommentEvent {
  eventType?: string;
  selfGenerated?: boolean;
  issue?: { id?: string; key?: string };
  comment?: { id?: string };
}

export interface GuardJob extends Record<string, unknown> {
  issueKey: string;
  eventType: string;
  /** Fields the update touched; the guard uses them to decide whether the freshness key changed (spec 0004). */
  changedFields: string[];
  queuedAt: number;
}

export interface CaptureJob extends Record<string, unknown> {
  issueKey: string;
  commentId: string;
  queuedAt: number;
}

export async function onIssueEvent(event: IssueEvent): Promise<void> {
  // Events caused by the app itself (for example the sample workspace) must not start a guard run loop.
  if (event.selfGenerated) return;
  const issueKey = event.issue?.key;
  if (!issueKey) return;

  const job: GuardJob = {
    issueKey,
    eventType: event.eventType ?? "unknown",
    changedFields: (event.changelog?.items ?? []).map((i) => i.field ?? "").filter(Boolean),
    queuedAt: Date.now(),
  };
  await new Queue({ key: GUARD_QUEUE }).push({ body: job });
}

export async function onCommentEvent(event: CommentEvent): Promise<void> {
  if (event.selfGenerated) return;
  const issueKey = event.issue?.key;
  const commentId = event.comment?.id;
  if (!issueKey || !commentId) return;

  // The rule-based pre-filter (spec 0003) runs here before queueing once it is built; the spike queues every comment.
  const job: CaptureJob = { issueKey, commentId, queuedAt: Date.now() };
  await new Queue({ key: CAPTURE_QUEUE }).push({ body: job });
}

export async function guardConsumer(event: AsyncEvent<GuardJob>): Promise<void> {
  const { issueKey, eventType, changedFields, queuedAt } = event.body;
  console.log(
    JSON.stringify({
      spike: "guard-consumer",
      issueKey,
      eventType,
      changedFields,
      waitedMs: Date.now() - queuedAt,
      retry: event.retryContext?.retryCount ?? 0,
    }),
  );
}

export async function captureConsumer(event: AsyncEvent<CaptureJob>): Promise<void> {
  const { issueKey, commentId, queuedAt } = event.body;
  console.log(
    JSON.stringify({
      spike: "capture-consumer",
      issueKey,
      commentId,
      waitedMs: Date.now() - queuedAt,
      retry: event.retryContext?.retryCount ?? 0,
    }),
  );
}
