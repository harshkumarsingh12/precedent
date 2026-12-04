import type { DecisionKind, DecisionStatus, InconclusiveReason } from "../../core/contract";
import type { LedgerData, LedgerDecision } from "../mock";
import {
  KIND_LABEL,
  REASON_LABEL,
  STATUS_APPEARANCE,
  STATUS_LABEL,
  formatDate,
  plural,
  repoSlug,
  scopeLabel,
  toRepoScope,
} from "../shared/copy";

export type LedgerInput =
  { status: "loading" } | { status: "error"; error: unknown } | { status: "ready"; data: LedgerData };

export interface LedgerFilters {
  status: DecisionStatus | "all";
  kind: DecisionKind | "all";
  publication: "all" | "published" | "unpublished" | "out_of_date" | string;
  search: string;
}

export const DEFAULT_FILTERS: LedgerFilters = {
  status: "all",
  kind: "all",
  publication: "all",
  search: "",
};

export type PublicationState = "published" | "out_of_date" | "not_published";

export interface RepoPublication {
  repoSlug: string;
  repoScope: string;
  state: PublicationState;
  label: string;
  appearance: "success" | "moved" | "default";
  canApprove: boolean;
}

export interface LedgerRowView {
  decision: LedgerDecision;
  kindLabel: string;
  statusLabel: string;
  statusAppearance: "new" | "success" | "moved" | "default" | "removed";
  scopeLabels: string[];
  decidedLabel: string;
  ownerLabel: string;
  openConflicts: number;
  publications: RepoPublication[];
  publicationSummary: {
    label: string;
    appearance: "success" | "moved" | "default" | "inprogress";
  };
  canPublishAny: boolean;
  publishDisabledReason?: string;
}

export interface LedgerNotice {
  appearance: "information" | "warning" | "error";
  text: string;
  action?: "refresh";
}

export interface LedgerSummary {
  total: number;
  accepted: number;
  published: number;
  outOfDate: number;
  openConflicts: number;
}

export type LedgerView =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "checking"; headline: string }
  | { state: "empty"; headline: string; notices: LedgerNotice[] }
  | { state: "restricted"; headline: string; notices: LedgerNotice[] }
  | {
      state: "ready" | "inconclusive";
      headline: string;
      rows: LedgerRowView[];
      allRowsCount: number;
      repositories: string[];
      approvableRepos: string[];
      notices: LedgerNotice[];
      summary: LedgerSummary;
    };

const ERROR_MESSAGE = "Precedent could not load the decision ledger.";
const EMPTY_MESSAGE = "No decisions yet. Record one from any work item, or load the sample workspace.";

/** Determines whether a decision's publication to `repoSlugOrScope` is current, out of date, or absent. */
export function publicationStateForRepo(
  decision: Pick<LedgerDecision, "publishedTo" | "publishedRevisions" | "revision">,
  repoSlugOrScope: string,
): PublicationState {
  const slug = repoSlug(repoSlugOrScope);
  const scope = toRepoScope(slug);
  const published = (decision.publishedTo ?? []).some((entry) => repoSlug(entry) === slug);
  if (!published) return "not_published";

  const publishedRev = decision.publishedRevisions?.[scope] ?? decision.publishedRevisions?.[slug];
  if (publishedRev !== undefined && publishedRev < decision.revision) return "out_of_date";
  return "published";
}

/** Evaluates repository publication badges and approval eligibility for one decision. */
export function decisionPublications(
  decision: LedgerDecision,
  repositories: readonly string[],
  approvableRepos: readonly string[],
): RepoPublication[] {
  const approvable = new Set(approvableRepos.map(repoSlug));
  const slugs = Array.from(
    new Set([...repositories.map(repoSlug), ...(decision.publishedTo ?? []).map(repoSlug)].filter(Boolean)),
  );

  return slugs.map((slug) => {
    const state = publicationStateForRepo(decision, slug);
    const label =
      state === "out_of_date"
        ? `${slug} (out of date)`
        : state === "published"
          ? `${slug} (published)`
          : `${slug} (not published)`;
    const appearance = state === "out_of_date" ? "moved" : state === "published" ? "success" : "default";
    return {
      repoSlug: slug,
      repoScope: toRepoScope(slug),
      state,
      label,
      appearance,
      canApprove: decision.status === "accepted" && approvable.has(slug),
    };
  });
}

function summarizePublication(
  decision: LedgerDecision,
  publications: readonly RepoPublication[],
): LedgerRowView["publicationSummary"] {
  if (decision.status !== "accepted") {
    return { label: "Requires approval", appearance: "inprogress" };
  }
  const active = publications.filter((p) => p.state !== "not_published");
  if (active.some((p) => p.state === "out_of_date")) {
    return { label: "Rules out of date", appearance: "moved" };
  }
  if (active.length === 1) {
    return { label: `Published to ${active[0]!.repoSlug}`, appearance: "success" };
  }
  if (active.length > 1) {
    return { label: `Published (${active.length})`, appearance: "success" };
  }
  return { label: "Not published", appearance: "default" };
}

function buildRow(
  decision: LedgerDecision,
  repositories: readonly string[],
  approvableRepos: readonly string[],
): LedgerRowView {
  const publications = decisionPublications(decision, repositories, approvableRepos);
  const canPublishAny = decision.status === "accepted" && approvableRepos.length > 0;
  let publishDisabledReason: string | undefined;
  if (decision.status !== "accepted") {
    publishDisabledReason = "Confirm this decision before publishing it to a repository.";
  } else if (approvableRepos.length === 0) {
    publishDisabledReason = "Only a repository approver can publish decisions.";
  }

  return {
    decision,
    kindLabel: KIND_LABEL[decision.kind],
    statusLabel: STATUS_LABEL[decision.status],
    statusAppearance: STATUS_APPEARANCE[decision.status],
    scopeLabels: decision.scopeKeys.map(scopeLabel),
    decidedLabel: decision.decidedAt ? formatDate(decision.decidedAt) : "Pending confirmation",
    ownerLabel: decision.ownerName ?? (decision.ownerAccountId ? "Team member" : "Unassigned"),
    openConflicts: decision.openConflicts ?? 0,
    publications,
    publicationSummary: summarizePublication(decision, publications),
    canPublishAny,
    publishDisabledReason,
  };
}

function matchesFilters(row: LedgerRowView, filters: LedgerFilters): boolean {
  if (filters.status !== "all" && row.decision.status !== filters.status) return false;
  if (filters.kind !== "all" && row.decision.kind !== filters.kind) return false;

  if (filters.publication !== "all") {
    const active = row.publications.filter((p) => p.state !== "not_published");
    if (filters.publication === "published" && active.length === 0) return false;
    if (filters.publication === "unpublished" && active.length > 0) return false;
    if (filters.publication === "out_of_date" && !active.some((p) => p.state === "out_of_date")) {
      return false;
    }
    if (
      filters.publication !== "published" &&
      filters.publication !== "unpublished" &&
      filters.publication !== "out_of_date"
    ) {
      const target = repoSlug(filters.publication);
      if (!active.some((p) => p.repoSlug === target)) return false;
    }
  }

  const query = filters.search.trim().toLowerCase();
  if (query) {
    const haystack = [
      row.decision.id,
      row.decision.statement,
      row.kindLabel,
      row.statusLabel,
      ...row.scopeLabels,
      row.ownerLabel,
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(query)) return false;
  }

  return true;
}

function buildNotices(data: LedgerData, rows: readonly LedgerRowView[]): LedgerNotice[] {
  const notices: LedgerNotice[] = [];

  if (data.inconclusiveReason) {
    const reason = REASON_LABEL[data.inconclusiveReason as InconclusiveReason] ?? "a check could not finish";
    notices.push({
      appearance: "warning",
      text: `Some ledger checks could not be verified: ${reason}.`,
      action: "refresh",
    });
  }
  if ((data.uncheckedCount ?? 0) > 0) {
    const count = data.uncheckedCount ?? 0;
    notices.push({
      appearance: "warning",
      text: `${plural(count, "decision")} could not be checked yet.`,
      action: "refresh",
    });
  }
  if (data.stale) {
    notices.push({
      appearance: "warning",
      text: "Some decisions changed since the last repository verification.",
      action: "refresh",
    });
  }

  const outOfDateCount = rows.filter((r) => r.publications.some((p) => p.state === "out_of_date")).length;
  if (outOfDateCount > 0) {
    notices.push({
      appearance: "warning",
      text: `${plural(outOfDateCount, "published decision")} changed since export and should be republished.`,
    });
  }

  if (data.hiddenCount > 0) {
    notices.push({
      appearance: "information",
      text: `${plural(data.hiddenCount, "restricted decision")} ${data.hiddenCount === 1 ? "applies" : "apply"}. Ask its owner.`,
    });
  }

  return notices;
}

/** Pure view-model selector for the Decision Ledger screen (spec 0006, 0008). */
export function ledgerView(input: LedgerInput, filters: LedgerFilters = DEFAULT_FILTERS): LedgerView {
  if (input.status === "loading") return { state: "loading" };
  if (input.status === "error") return { state: "error", message: ERROR_MESSAGE };

  const { data } = input;
  if (data.checking) {
    return {
      state: "checking",
      headline: "Checking decision ledger and repository publications.",
    };
  }

  if (data.decisions.length === 0 && data.hiddenCount === 0) {
    return {
      state: "empty",
      headline: EMPTY_MESSAGE,
      notices: [],
    };
  }

  const allRows = data.decisions.map((d) => buildRow(d, data.repositories, data.approvableRepos));
  const notices = buildNotices(data, allRows);

  if (data.decisions.length === 0 && data.hiddenCount > 0) {
    return {
      state: "restricted",
      headline: `${plural(data.hiddenCount, "restricted decision")} recorded.`,
      notices,
    };
  }

  const filteredRows = allRows.filter((row) => matchesFilters(row, filters));
  const summary: LedgerSummary = {
    total: allRows.length,
    accepted: allRows.filter((r) => r.decision.status === "accepted").length,
    published: allRows.filter((r) => r.publications.some((p) => p.state !== "not_published")).length,
    outOfDate: allRows.filter((r) => r.publications.some((p) => p.state === "out_of_date")).length,
    openConflicts: allRows.reduce((acc, r) => acc + r.openConflicts, 0),
  };

  const isInconclusive =
    Boolean(data.inconclusiveReason) || (data.uncheckedCount ?? 0) > 0 || Boolean(data.stale);

  return {
    state: isInconclusive ? "inconclusive" : "ready",
    headline: `${plural(summary.total, "decision")} recorded`,
    rows: filteredRows,
    allRowsCount: allRows.length,
    repositories: Array.from(new Set(data.repositories.map(repoSlug).filter(Boolean))),
    approvableRepos: Array.from(new Set(data.approvableRepos.map(repoSlug).filter(Boolean))),
    notices,
    summary,
  };
}

/** Validates whether a user may publish `decision` to `repoSlugOrScope`. */
export function canPublishDecisionToRepo(
  decision: Pick<LedgerDecision, "status">,
  repoSlugOrScope: string,
  approvableRepos: readonly string[],
): { allowed: boolean; reason?: string } {
  const slug = repoSlug(repoSlugOrScope);
  if (!slug || !/^[a-z0-9][a-z0-9._-]*$/i.test(slug)) {
    return { allowed: false, reason: "Enter a valid repository name." };
  }
  if (decision.status !== "accepted") {
    return { allowed: false, reason: "Only accepted decisions can be published to a repository." };
  }
  if (!approvableRepos.map(repoSlug).includes(slug)) {
    return { allowed: false, reason: `Only an approver for ${slug} can publish decisions here.` };
  }
  return { allowed: true };
}

/** Purely updates publication state in `LedgerData` after publishing or unpublishing a repository. */
export function applyPublishUpdate(
  data: LedgerData,
  action: { type: "publish" | "unpublish"; decisionId: string; repoSlug: string },
): LedgerData {
  const slug = repoSlug(action.repoSlug);
  const scope = toRepoScope(slug);

  return {
    ...data,
    repositories: data.repositories.some((r) => repoSlug(r) === slug)
      ? data.repositories
      : [...data.repositories, slug],
    decisions: data.decisions.map((decision) => {
      if (decision.id !== action.decisionId) return decision;
      const existing = (decision.publishedTo ?? []).filter((entry) => repoSlug(entry) !== slug);
      const nextRevisions = { ...(decision.publishedRevisions ?? {}) };

      if (action.type === "publish") {
        nextRevisions[scope] = decision.revision;
        return {
          ...decision,
          publishedTo: [...existing, scope],
          publishedRevisions: nextRevisions,
        };
      }

      delete nextRevisions[scope];
      delete nextRevisions[slug];
      return {
        ...decision,
        publishedTo: existing,
        publishedRevisions: nextRevisions,
      };
    }),
  };
}
