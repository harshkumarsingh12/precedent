import type {
  AgentRulesFormat,
  Ctx,
  Decision,
  ExportAgentRulesInput,
  ExportAgentRulesOutput,
} from "./contract";

export const PRECEDENT_START = "<!-- precedent:start -->";
export const PRECEDENT_END = "<!-- precedent:end -->";

/**
 * Decision extended with optional publication and display metadata from spec 0006 without modifying the
 * frozen `Decision` type in `src/core/contract.ts`.
 */
export interface ExportableDecision extends Decision {
  /** Repository scopes (`repo:<slug>`) approved for publication on the ledger (finding 3). */
  publishedTo?: readonly string[];
  /** Human-readable display name for `ownerAccountId`. */
  ownerName?: string;
  /** Explicit readability flag when source access has already been evaluated for the caller. */
  readable?: boolean;
}

export interface ExportAgentRulesDeps {
  loadDecisions?: (
    ctx: Ctx,
    repoScope: string,
  ) => Promise<{ decisions: readonly ExportableDecision[]; hiddenCount: number }>;
  canRead?: (ctx: Ctx, decision: ExportableDecision) => boolean | Promise<boolean>;
  ownerNames?: Readonly<Record<string, string>>;
}

export interface RenderAgentRulesParams {
  scope: string;
  format: AgentRulesFormat;
  decisions: readonly ExportableDecision[];
  generatedAt: number;
  withheldCount?: number;
  ownerNames?: Readonly<Record<string, string>>;
}

const REPO_SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]*$/i;

/** Validates and normalizes a repository scope to `repo:<slug>`. */
export function normalizeRepoScope(scope: string): string {
  const trimmed = scope.trim();
  if (!trimmed || trimmed.toLowerCase() === "site" || /^(project|component):/i.test(trimmed)) {
    throw new Error("Invalid repository scope: expected repo:<slug>.");
  }
  const slug = trimmed.toLowerCase().startsWith("repo:") ? trimmed.slice("repo:".length).trim() : trimmed;
  if (!REPO_SLUG_PATTERN.test(slug)) {
    throw new Error("Invalid repository scope: expected repo:<slug>.");
  }
  return `repo:${slug.toLowerCase()}`;
}

/** Returns true only when `decision` is approved for publication to `repoScope` (finding 3). */
export function isPublishedToRepo(
  decision: Pick<ExportableDecision, "publishedTo">,
  repoScope: string,
): boolean {
  const target = normalizeRepoScope(repoScope);
  const targetSlug = target.slice("repo:".length);
  return (decision.publishedTo ?? []).some((entry) => {
    const normalized = entry.trim().toLowerCase();
    return normalized === target || normalized === targetSlug;
  });
}

function cleanSingleLine(value: string): string {
  return value.replace(/\s+/g, " ").replace(/<!--/g, "< !--").replace(/-->/g, "-- >").trim();
}

function ownerLabel(decision: ExportableDecision, ownerNames?: Readonly<Record<string, string>>): string {
  const raw =
    decision.ownerName ??
    (decision.ownerAccountId ? ownerNames?.[decision.ownerAccountId] : undefined) ??
    decision.ownerAccountId ??
    "Unknown owner";
  return cleanSingleLine(raw);
}

function formatRuleLine(
  decision: ExportableDecision,
  format: AgentRulesFormat,
  ownerNames?: Readonly<Record<string, string>>,
): string {
  const id = cleanSingleLine(decision.id);
  const statement = cleanSingleLine(decision.statement);
  const owner = ownerLabel(decision, ownerNames);
  if (format === "rovodev_review") {
    return `- **[${id}]** ${statement} _(Owner: ${owner})_`;
  }
  return `- **${id}:** ${statement} _(Owner: ${owner})_`;
}

/** Renders already-filtered, approved, readable decisions between the Precedent markers (spec 0006). */
export function renderAgentRules(params: RenderAgentRulesParams): ExportAgentRulesOutput {
  const scope = normalizeRepoScope(params.scope);
  const format: AgentRulesFormat = params.format === "rovodev_review" ? "rovodev_review" : "agents_md";
  const generatedAt = Math.floor(params.generatedAt);
  const withheldCount = Math.max(0, params.withheldCount ?? 0);
  const isoTimestamp = new Date(generatedAt * 1000).toISOString();

  const lines: string[] = [
    PRECEDENT_START,
    `<!-- Precedent: generated ${isoTimestamp} · do not edit by hand -->`,
  ];

  if (format === "rovodev_review") {
    lines.push(`## Rovo Dev review rules (${scope})`, "");
    lines.push("Check changes against these approved team decisions and cite the decision id on conflicts:");
  } else {
    lines.push(`## Team decisions (${scope})`);
  }

  lines.push("");
  if (params.decisions.length > 0) {
    for (const decision of params.decisions) {
      lines.push(formatRuleLine(decision, format, params.ownerNames));
    }
  } else {
    lines.push(`_No decisions published to ${scope} yet._`);
  }

  if (withheldCount > 0) {
    lines.push(
      "",
      `_${withheldCount} applicable ${withheldCount === 1 ? "decision" : "decisions"} withheld (unpublished or restricted)._`,
    );
  }

  lines.push(PRECEDENT_END);

  return {
    markdown: lines.join("\n"),
    decisionIds: params.decisions.map((d) => d.id),
    withheldCount,
    generatedAt,
  };
}

/**
 * Exports accepted decisions approved for publication to `repo:<slug>` and readable by the caller (spec 0006,
 * finding 3). Unapproved or restricted decisions never leak rule text and increment `withheldCount`.
 */
export async function exportAgentRules(
  ctx: Ctx,
  input: ExportAgentRulesInput,
  deps: ExportAgentRulesDeps = {},
): Promise<ExportAgentRulesOutput> {
  const repoScope = normalizeRepoScope(input.scope);
  const { decisions, hiddenCount } = deps.loadDecisions
    ? await deps.loadDecisions(ctx, repoScope)
    : { decisions: [], hiddenCount: 0 };

  const visiblePublished: ExportableDecision[] = [];
  let withheld = Math.max(0, hiddenCount);

  for (const decision of decisions) {
    if (decision.status !== "accepted") continue;

    if (!isPublishedToRepo(decision, repoScope)) {
      withheld += 1;
      continue;
    }

    let readable: boolean;
    if (decision.readable !== undefined) {
      readable = decision.readable;
    } else if (deps.canRead) {
      readable = await deps.canRead(ctx, decision);
    } else {
      // Fail closed when no user context is present so restricted decisions cannot leak.
      readable = ctx.asUser;
    }

    if (!readable) {
      withheld += 1;
      continue;
    }

    visiblePublished.push(decision);
  }

  return renderAgentRules({
    scope: repoScope,
    format: input.format,
    decisions: visiblePublished,
    generatedAt: ctx.now,
    withheldCount: withheld,
    ownerNames: deps.ownerNames,
  });
}
