import api, { route, type APIResponse, type Route } from "@forge/api";
import type { Ctx, Decision, DecisionSource } from "../core/contract";

/** Default cache lifetime (3 minutes, spec 0007: "per user and source for a few minutes"). */
export const DEFAULT_PERMISSION_TTL_SECONDS = 180;

export interface JiraClient {
  requestJira: (
    url: Route,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ) => Promise<APIResponse>;
}

interface CacheEntry {
  allowed: boolean;
  expiresAt: number;
}

/** Opaque per-user/source permission cache (epoch-second TTL matching `Ctx.now`). */
export type PermissionCache = Map<string, CacheEntry>;

export interface PermissionCheckOptions {
  /** Acting-user Jira client (defaults to `api.asUser()` in Forge runtime). */
  jira?: JiraClient | ((ctx: Ctx) => JiraClient);
  /** Optional Confluence page visibility checker (out of scope until S1/S2). */
  canReadPage?: (ctx: Ctx, pageId: string) => Promise<boolean>;
  /** Override cache instance (defaults to the shared module cache). */
  cache?: PermissionCache;
  /** Cache TTL in seconds (default 180). */
  ttlSeconds?: number;
  /** Skip cache lookup and always re-check source access (e.g. resolution actions). */
  bypassCache?: boolean;
}

const DEFAULT_CACHE: PermissionCache = new Map();

/** Creates an isolated permission cache instance. */
export function createPermissionCache(): PermissionCache {
  return new Map();
}

/** Clears cached visibility entries (primarily for tests). */
export function clearPermissionCache(cache: PermissionCache = DEFAULT_CACHE): void {
  cache.clear();
}

function hasUserContext(ctx: Ctx): ctx is Ctx & { accountId: string } {
  return ctx.asUser && typeof ctx.accountId === "string" && ctx.accountId.trim().length > 0;
}

function resolveJira(ctx: Ctx, options?: PermissionCheckOptions): JiraClient {
  if (!options?.jira) return api.asUser();
  return typeof options.jira === "function" ? options.jira(ctx) : options.jira;
}

type NormalizedSource =
  | { kind: "comment"; issueKey: string; commentId: string; key: string }
  | { kind: "issue"; issueKey: string; key: string }
  | { kind: "page"; pageId: string; key: string }
  | { kind: "unscoped"; key: string }
  | { kind: "invalid" };

function normalizeSource(source: DecisionSource): NormalizedSource {
  const issueKey = source.issueKey?.trim().toUpperCase();
  const commentId = source.commentId?.trim();
  const pageId = source.pageId?.trim();

  if (source.type === "comment" && issueKey && commentId) {
    return { kind: "comment", issueKey, commentId, key: `comment:${issueKey}/${commentId}` };
  }
  if (issueKey) {
    return { kind: "issue", issueKey, key: `issue:${issueKey}` };
  }
  if (pageId) {
    return { kind: "page", pageId, key: `page:${pageId}` };
  }
  // Manually or agent-recorded decisions without a Jira/Confluence source carry no restricted item to gate.
  if (source.type === "manual" || source.type === "agent") {
    return { kind: "unscoped", key: `unscoped:${source.type}` };
  }
  return { kind: "invalid" };
}

async function probeJiraSource(
  jira: JiraClient,
  target: Extract<NormalizedSource, { kind: "issue" | "comment" }>,
): Promise<{ allowed: boolean; cacheable: boolean }> {
  const url =
    target.kind === "comment"
      ? route`/rest/api/3/issue/${target.issueKey}/comment/${target.commentId}`
      : route`/rest/api/3/issue/${target.issueKey}?fields=id`;

  try {
    const res = await jira.requestJira(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (res.ok) return { allowed: true, cacheable: true };
    if (res.status === 403 || res.status === 404) return { allowed: false, cacheable: true };
    // Fail closed on unexpected HTTP errors without caching a transient failure.
    return { allowed: false, cacheable: false };
  } catch {
    return { allowed: false, cacheable: false };
  }
}

/**
 * Checks whether the acting user in `ctx` can open `source` (spec 0007).
 * Fails closed when no user context is available (`asUser: false`), when Jira returns 403/404, or on errors.
 */
export async function canReadSource(
  ctx: Ctx,
  source: DecisionSource,
  options?: PermissionCheckOptions,
): Promise<boolean> {
  if (!hasUserContext(ctx)) return false;

  const target = normalizeSource(source);
  if (target.kind === "invalid") return false;
  if (target.kind === "unscoped") return true;

  const cache = options?.cache ?? DEFAULT_CACHE;
  const ttl = options?.ttlSeconds ?? DEFAULT_PERMISSION_TTL_SECONDS;
  const cacheKey = `${ctx.accountId}\0${target.key}`;

  if (!options?.bypassCache && ttl > 0) {
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt > ctx.now) {
      return cached.allowed;
    }
    if (cached) cache.delete(cacheKey);
  }

  let allowed = false;
  let cacheable = true;

  if (target.kind === "page") {
    if (!options?.canReadPage) return false;
    try {
      allowed = await options.canReadPage(ctx, target.pageId);
    } catch {
      return false;
    }
  } else {
    const jira = resolveJira(ctx, options);
    const probe = await probeJiraSource(jira, target);
    allowed = probe.allowed;
    cacheable = probe.cacheable;
  }

  if (cacheable && ttl > 0) {
    cache.set(cacheKey, { allowed, expiresAt: ctx.now + ttl });
  }
  return allowed;
}

/**
 * Filters `decisions` to those whose source the acting user in `ctx` can read (spec 0007).
 * Deduplicates checks per unique user/source within a batch and never exposes hidden decision objects.
 */
export async function filterVisible(
  ctx: Ctx,
  decisions: readonly Decision[],
  options?: PermissionCheckOptions,
): Promise<{ visible: Decision[]; hiddenCount: number }> {
  if (decisions.length === 0) return { visible: [], hiddenCount: 0 };
  if (!hasUserContext(ctx)) return { visible: [], hiddenCount: decisions.length };

  const inFlight = new Map<string, Promise<boolean>>();
  const checks = await Promise.all(
    decisions.map((decision) => {
      const target = normalizeSource(decision.source);
      if (target.kind === "invalid") return Promise.resolve(false);
      const batchKey = `${ctx.accountId}\0${target.key}`;
      let pending = inFlight.get(batchKey);
      if (!pending) {
        pending = canReadSource(ctx, decision.source, options);
        inFlight.set(batchKey, pending);
      }
      return pending;
    }),
  );

  const visible: Decision[] = [];
  let hiddenCount = 0;
  for (let i = 0; i < decisions.length; i += 1) {
    if (checks[i]) {
      visible.push(decisions[i]!);
    } else {
      hiddenCount += 1;
    }
  }

  return { visible, hiddenCount };
}

