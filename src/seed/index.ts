import api, { route, type APIResponse, type Route } from "@forge/api";
import { Queue } from "@forge/events";
import type { ConfirmDecisionInput, Ctx, RecordDecisionInput } from "../core/contract";
import { core } from "../core/index";
import { NotImplementedError } from "../shared/errors";
import { CAPTURE_QUEUE, type CaptureJob } from "../triggers";
import {
  NWP_COMPONENTS,
  NWP_PROJECT_KEY,
  NWP_PROJECT_NAME,
  NWP_PROJECT_TEMPLATE,
  NWP_SCOPE_MAPPINGS,
  NWP_WORK_ITEMS,
  toRecordDecisionInput,
  type ScopeMapping,
} from "./data";

export type { ScopeMapping } from "./data";

export interface SeedResult {
  projectKey: string;
  created: boolean;
  proposedDecisions: number;
  acceptedDecisions?: number;
  queuedCaptureJobs?: number;
  workItemsCreated?: number;
  restrictedIssueKey?: string;
  skippedRestricted?: boolean;
  warning?: string;
}

export interface ResetResult {
  projectKey: string;
  reset: boolean;
}

export interface JiraClient {
  requestJira: (
    url: Route,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ) => Promise<APIResponse>;
}

export interface SeedOptions {
  jira?: JiraClient;
  ctx?: Pick<Ctx, "accountId"> & Partial<Pick<Ctx, "origin" | "asUser" | "now">>;
  leadAccountId?: string;
  enqueueCapture?: (job: CaptureJob) => Promise<unknown>;
  recordDecision?: (ctx: Ctx, input: RecordDecisionInput) => Promise<unknown>;
  confirmDecision?: (ctx: Ctx, input: ConfirmDecisionInput) => Promise<unknown>;
  setScopeMappings?: (ctx: Ctx, mappings: readonly ScopeMapping[]) => Promise<void>;
  now?: number;
}

export interface ResetOptions {
  jira?: JiraClient;
  onReset?: () => Promise<void>;
}

const JSON_HEADERS = {
  Accept: "application/json",
  "Content-Type": "application/json",
};

function toAdf(text: string) {
  return {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text }],
      },
    ],
  };
}

async function readErrorBody(res: APIResponse): Promise<string> {
  try {
    return await res.text();
  } catch {
    return res.statusText;
  }
}

async function jiraJson<T>(
  jira: JiraClient,
  url: Route,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const res = await jira.requestJira(url, {
    method: init?.method ?? "GET",
    headers: JSON_HEADERS,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) {
    const details = await readErrorBody(res);
    throw new Error(`Jira API ${init?.method ?? "GET"} ${url.value} failed (${res.status}): ${details}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function findProject(jira: JiraClient, key: string): Promise<{ id: string; key: string } | null> {
  const res = await jira.requestJira(route`/rest/api/3/project/${key}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const details = await readErrorBody(res);
    throw new Error(`Jira API GET /rest/api/3/project/${key} failed (${res.status}): ${details}`);
  }
  return (await res.json()) as { id: string; key: string };
}

function resolveLeadAccountId(options: SeedOptions): string {
  const accountId = options.ctx?.accountId ?? options.leadAccountId;
  if (!accountId) {
    throw new Error("Missing invoking accountId in context for sample project lead.");
  }
  return accountId;
}

async function ensureComponents(jira: JiraClient, projectKey: string): Promise<Map<string, string>> {
  const existing = await jiraJson<{ id: string; name: string }[]>(
    jira,
    route`/rest/api/3/project/${projectKey}/components`,
  );
  const byName = new Map(existing.map((c) => [c.name.toLowerCase(), c.id]));

  for (const component of NWP_COMPONENTS) {
    if (byName.has(component.name.toLowerCase())) continue;
    const created = await jiraJson<{ id: string; name: string }>(jira, route`/rest/api/3/component`, {
      method: "POST",
      body: {
        name: component.name,
        description: component.description,
        project: projectKey,
        assigneeType: "PROJECT_DEFAULT",
      },
    });
    byName.set(created.name.toLowerCase(), created.id);
  }
  return byName;
}

async function resolveTaskIssueTypeId(jira: JiraClient, projectId: string): Promise<string | undefined> {
  const types = await jiraJson<{ id: string; name: string; subtask?: boolean }[]>(
    jira,
    route`/rest/api/3/issuetype/project?projectId=${projectId}`,
  );
  const task = types.find((t) => !t.subtask && t.name.toLowerCase() === "task");
  return (task ?? types.find((t) => !t.subtask))?.id;
}

async function resolveRestrictedSecurityLevelId(
  jira: JiraClient,
  projectKey: string,
): Promise<string | undefined> {
  const res = await jira.requestJira(route`/rest/api/3/project/${projectKey}/securitylevel`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return undefined;
  const data = (await res.json()) as { levels?: { id: string; name: string }[] };
  const levels = data.levels ?? [];
  if (levels.length === 0) return undefined;
  const preferred = levels.find((l) => /restrict|internal|risk|private/i.test(l.name));
  return (preferred ?? levels[0])?.id;
}

function extractDecisionId(result: unknown): string | undefined {
  if (!result || typeof result !== "object") return undefined;
  const decision = (result as { decision?: unknown }).decision;
  if (!decision || typeof decision !== "object") return undefined;
  const id = (decision as { id?: unknown }).id;
  return typeof id === "string" && id.trim() ? id : undefined;
}

async function recordCapturedDecision(
  recorder: (ctx: Ctx, input: RecordDecisionInput) => Promise<unknown>,
  ctx: Ctx,
  input: RecordDecisionInput,
): Promise<{ recorded: boolean; decisionId?: string }> {
  try {
    const out = await recorder(ctx, input);
    return { recorded: true, decisionId: extractDecisionId(out) };
  } catch (err) {
    // Until M2 core storage is wired, capture-queue holds the comment job for async extraction.
    if (err instanceof NotImplementedError) return { recorded: false };
    throw err;
  }
}

async function confirmSeededDecision(
  confirmer: (ctx: Ctx, input: ConfirmDecisionInput) => Promise<unknown>,
  ctx: Ctx,
  input: ConfirmDecisionInput,
): Promise<boolean> {
  try {
    await confirmer(ctx, input);
    return true;
  } catch (err) {
    if (err instanceof NotImplementedError) return false;
    throw err;
  }
}

/**
 * One-click Northwind Payments (`NWP`) sample workspace (spec 0010).
 * Idempotent: a second run detects `NWP` and creates/queues nothing.
 *
 * Triggers suppress `selfGenerated: true` app comments (`src/triggers.ts`), so seeding queues DEC-1–DEC-4 comments
 * once onto `capture-queue` (without duplicate direct `recordDecision` calls) and records + confirms DEC-5 when
 * issue security levels exist.
 */
export async function seedSampleWorkspace(options: SeedOptions = {}): Promise<SeedResult> {
  const jira = options.jira ?? api.asUser();
  const existing = await findProject(jira, NWP_PROJECT_KEY);
  if (existing) {
    return {
      projectKey: NWP_PROJECT_KEY,
      created: false,
      proposedDecisions: 0,
      queuedCaptureJobs: 0,
    };
  }

  const nowMs = options.now ?? Date.now();
  const leadAccountId = resolveLeadAccountId(options);
  const project = await jiraJson<{ id: string; key: string }>(jira, route`/rest/api/3/project`, {
    method: "POST",
    body: {
      key: NWP_PROJECT_KEY,
      name: NWP_PROJECT_NAME,
      projectTypeKey: "software",
      projectTemplateKey: NWP_PROJECT_TEMPLATE,
      description:
        "Precedent sample workspace: realistic payments architecture decisions, conflicts, look-alikes, and restricted visibility.",
      leadAccountId,
      assigneeType: "UNASSIGNED",
    },
  });

  const componentIds = await ensureComponents(jira, NWP_PROJECT_KEY);
  const issueTypeId = await resolveTaskIssueTypeId(jira, project.id);
  const restrictedSecurityId = await resolveRestrictedSecurityLevelId(jira, NWP_PROJECT_KEY);

  const ctx: Ctx = {
    accountId: leadAccountId,
    origin: options.ctx?.origin ?? "panel",
    asUser: options.ctx?.asUser ?? true,
    now: options.ctx?.now ?? Math.floor(nowMs / 1000),
  };
  await options.setScopeMappings?.(ctx, NWP_SCOPE_MAPPINGS);

  const captureQueue = new Queue<CaptureJob>({ key: CAPTURE_QUEUE });
  const enqueueCapture = options.enqueueCapture ?? ((job: CaptureJob) => captureQueue.push({ body: job }));
  const recorder = options.recordDecision ?? ((c, input) => core.recordDecision(c, input));
  const confirmer = options.confirmDecision ?? ((c, input) => core.confirmDecision(c, input));

  let workItemsCreated = 0;
  // DEC-1..DEC-4 capture runs asynchronously via capture-queue (not pre-counted synchronously).
  const proposedDecisions = 0;
  let acceptedDecisions = 0;
  let queuedCaptureJobs = 0;
  let restrictedIssueKey: string | undefined;
  let skippedRestricted = false;

  for (const item of NWP_WORK_ITEMS) {
    if (item.restricted && !restrictedSecurityId) {
      // Never create an unrestricted fallback item or decision on sites without Jira issue security levels.
      skippedRestricted = true;
      continue;
    }

    const components = item.components
      .map((name) => componentIds.get(name))
      .filter((id): id is string => Boolean(id))
      .map((id) => ({ id }));

    const fields: Record<string, unknown> = {
      project: { key: NWP_PROJECT_KEY },
      summary: item.summary,
      description: toAdf(item.description),
      issuetype: issueTypeId ? { id: issueTypeId } : { name: "Task" },
      components,
    };
    if (item.restricted && restrictedSecurityId) {
      fields.security = { id: restrictedSecurityId };
    }

    const createdIssue = await jiraJson<{ key: string }>(jira, route`/rest/api/3/issue`, {
      method: "POST",
      body: { fields },
    });
    workItemsCreated += 1;
    if (item.restricted) restrictedIssueKey = createdIssue.key;

    if (item.decision) {
      const createdComment = await jiraJson<{ id: string }>(
        jira,
        route`/rest/api/3/issue/${createdIssue.key}/comment`,
        {
          method: "POST",
          body: { body: toAdf(item.decision.comment) },
        },
      );
      if (!item.decision.restricted) {
        // Route DEC-1..DEC-4 exclusively through capture-queue so each comment creates one proposal.
        await enqueueCapture({
          issueKey: createdIssue.key,
          commentId: createdComment.id,
          queuedAt: nowMs,
        });
        queuedCaptureJobs += 1;
      } else {
        // Restricted DEC-5 is recorded and confirmed directly rather than queued through public capture.
        const { recorded, decisionId } = await recordCapturedDecision(
          recorder,
          ctx,
          toRecordDecisionInput(item.decision, createdIssue.key, createdComment.id),
        );
        if (recorded && item.decision.confirmOnSeed) {
          const confirmed = await confirmSeededDecision(confirmer, ctx, {
            id: decisionId ?? item.decision.idHint,
          });
          if (confirmed) acceptedDecisions += 1;
        }
      }
    }
  }

  return {
    projectKey: NWP_PROJECT_KEY,
    created: true,
    proposedDecisions,
    acceptedDecisions,
    queuedCaptureJobs,
    workItemsCreated,
    restrictedIssueKey,
    skippedRestricted,
    ...(skippedRestricted
      ? {
          warning:
            "Skipped restricted sample item and DEC-5 because no Jira issue security level is configured on this site.",
        }
      : {}),
  };
}

/**
 * Idempotently deletes the seeded Northwind Payments (`NWP`) project and invokes optional cleanup so a fresh
 * sample workspace can be seeded again (spec 0010).
 */
export async function resetSampleWorkspace(options: ResetOptions = {}): Promise<ResetResult> {
  const jira = options.jira ?? api.asUser();
  const existing = await findProject(jira, NWP_PROJECT_KEY);
  if (!existing) {
    return { projectKey: NWP_PROJECT_KEY, reset: false };
  }

  const res = await jira.requestJira(route`/rest/api/3/project/${NWP_PROJECT_KEY}?enableUndo=false`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const details = await readErrorBody(res);
    throw new Error(
      `Jira API DELETE /rest/api/3/project/${NWP_PROJECT_KEY}?enableUndo=false failed (${res.status}): ${details}`,
    );
  }
  await options.onReset?.();

  return { projectKey: NWP_PROJECT_KEY, reset: true };
}
