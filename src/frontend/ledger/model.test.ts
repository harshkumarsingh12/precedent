import { describe, expect, test } from "vitest";
import { owner } from "../../../test/fixtures";
import { MOCK_LEDGER, type LedgerData, type MockLedgerState } from "../mock";
import { NotImplementedError } from "../../shared/errors";
import { repoSlug, STATUS_LABEL, toRepoScope } from "../shared/copy";
import { loadLedger, resolveLedger, updateRepositoryPublication } from "./load";
import {
  DEFAULT_FILTERS,
  applyPublishUpdate,
  canPublishDecisionToRepo,
  decisionPublications,
  ledgerView,
  publicationStateForRepo,
  type LedgerView,
} from "./model";

const view = (s: MockLedgerState, filters = DEFAULT_FILTERS) =>
  ledgerView({ status: "ready", data: MOCK_LEDGER[s] }, filters);

const ready = (v: LedgerView) => {
  if (v.state !== "ready" && v.state !== "inconclusive") {
    throw new Error(`expected a ready/inconclusive view, got ${v.state}`);
  }
  return v;
};

describe("decision ledger view states", () => {
  test("loading state", () => {
    expect(ledgerView({ status: "loading" })).toEqual({ state: "loading" });
  });

  test("error state renders a plain message, never an empty page", () => {
    expect(ledgerView({ status: "error", error: new Error("down") })).toEqual({
      state: "error",
      message: "Precedent could not load the decision ledger.",
    });
  });

  test("checking state", () => {
    const v = view("checking");
    expect(v).toEqual({
      state: "checking",
      headline: "Checking decision ledger and repository publications.",
    });
  });

  test("empty state shows spec 0008 onboarding prompt", () => {
    const v = view("empty");
    expect(v).toEqual({
      state: "empty",
      headline: "No decisions yet. Record one from any work item, or load the sample workspace.",
      notices: [],
    });
  });

  test("restricted-only state hides all rule details and surfaces count only", () => {
    const v = view("restricted-only");
    expect(v.state).toBe("restricted");
    if (v.state !== "restricted") throw new Error("unexpected state");
    expect(v.headline).toBe("1 restricted decision recorded.");
    expect(v.notices).toEqual([
      { appearance: "information", text: "1 restricted decision applies. Ask its owner." },
    ]);
  });

  test("restricted count alongside visible decisions leaks no hidden text", () => {
    const v = ready(view("restricted"));
    expect(v.notices).toContainEqual({
      appearance: "information",
      text: "1 restricted decision applies. Ask its owner.",
    });
    expect(JSON.stringify(v)).not.toContain("DEC-5");
  });

  test("inconclusive state preserves rows while surfacing warning notices with refresh action", () => {
    const v = ready(view("inconclusive"));
    expect(v.state).toBe("inconclusive");
    expect(v.notices).toContainEqual({
      appearance: "warning",
      text: "Some ledger checks could not be verified: the checking model was unavailable.",
      action: "refresh",
    });
    expect(v.notices).toContainEqual({
      appearance: "warning",
      text: "2 decisions could not be checked yet.",
      action: "refresh",
    });
    expect(v.notices).toContainEqual({
      appearance: "warning",
      text: "Some decisions changed since the last repository verification.",
      action: "refresh",
    });
  });
});

describe("publish to repository workflow and badges", () => {
  test("computes published, out-of-date, and not-published status badges", () => {
    const [dec1, dec2, dec3, dec4] = MOCK_LEDGER.ready.decisions;

    expect(publicationStateForRepo(dec1!, "loyalty-service")).toBe("published");
    expect(publicationStateForRepo(dec2!, "loyalty-service")).toBe("not_published");
    expect(publicationStateForRepo(dec3!, "repo:loyalty-service")).toBe("out_of_date");

    const v = ready(view("ready"));
    expect(v.rows[0]!.publicationSummary).toEqual({ label: "Published (2)", appearance: "success" });
    expect(v.rows[1]!.publicationSummary).toEqual({ label: "Not published", appearance: "default" });
    expect(v.rows[2]!.publicationSummary).toEqual({ label: "Rules out of date", appearance: "moved" });
    expect(v.rows[3]!.publicationSummary).toEqual({ label: "Requires approval", appearance: "inprogress" });
    expect(dec4!.status).toBe("proposed");
  });

  test("enforces approver authority and accepted status before publishing", () => {
    const [, dec2, , dec4] = MOCK_LEDGER.ready.decisions;
    expect(canPublishDecisionToRepo(dec2!, "loyalty-service", ["loyalty-service"])).toEqual({
      allowed: true,
    });
    expect(canPublishDecisionToRepo(dec2!, "loyalty-service", [])).toEqual({
      allowed: false,
      reason: "Only an approver for loyalty-service can publish decisions here.",
    });
    expect(canPublishDecisionToRepo(dec4!, "loyalty-service", ["loyalty-service"])).toEqual({
      allowed: false,
      reason: "Only accepted decisions can be published to a repository.",
    });
    expect(canPublishDecisionToRepo(dec2!, "", ["loyalty-service"])).toEqual({
      allowed: false,
      reason: "Enter a valid repository name.",
    });

    const nonApproverView = ready(view("non-approver"));
    expect(nonApproverView.rows[1]!.canPublishAny).toBe(false);
    expect(nonApproverView.rows[1]!.publishDisabledReason).toBe(
      "Only a repository approver can publish decisions.",
    );
  });

  test("applyPublishUpdate updates publishedTo and revision cleanly for publish, republish, and unpublish", () => {
    const published = applyPublishUpdate(MOCK_LEDGER.ready, {
      type: "publish",
      decisionId: "DEC-2",
      repoSlug: "checkout-service",
    });
    const dec2After = published.decisions.find((d) => d.id === "DEC-2")!;
    expect(dec2After.publishedTo).toEqual(["repo:checkout-service"]);
    expect(publicationStateForRepo(dec2After, "checkout-service")).toBe("published");

    const republished = applyPublishUpdate(published, {
      type: "publish",
      decisionId: "DEC-3",
      repoSlug: "loyalty-service",
    });
    const dec3After = republished.decisions.find((d) => d.id === "DEC-3")!;
    expect(publicationStateForRepo(dec3After, "loyalty-service")).toBe("published");

    const unpublished = applyPublishUpdate(republished, {
      type: "unpublish",
      decisionId: "DEC-2",
      repoSlug: "checkout-service",
    });
    const dec2Removed = unpublished.decisions.find((d) => d.id === "DEC-2")!;
    expect(dec2Removed.publishedTo).toEqual([]);
    expect(publicationStateForRepo(dec2Removed, "checkout-service")).toBe("not_published");
  });

  test("filters by status, kind, publication state, and search text", () => {
    const outOfDateOnly = ready(view("ready", { ...DEFAULT_FILTERS, publication: "out_of_date" }));
    expect(outOfDateOnly.rows.map((r) => r.decision.id)).toEqual(["DEC-3"]);

    const unpublishedOnly = ready(view("ready", { ...DEFAULT_FILTERS, publication: "unpublished" }));
    expect(unpublishedOnly.rows.map((r) => r.decision.id)).toEqual(["DEC-2", "DEC-4"]);

    const repoFiltered = ready(view("ready", { ...DEFAULT_FILTERS, publication: "checkout-service" }));
    expect(repoFiltered.rows.map((r) => r.decision.id)).toEqual(["DEC-1"]);

    const searchFiltered = ready(view("ready", { ...DEFAULT_FILTERS, search: "Stripe" }));
    expect(searchFiltered.rows.map((r) => r.decision.id)).toEqual(["DEC-3"]);
  });

  test("decisionPublications includes published repos outside configured list", () => {
    const dec = { ...MOCK_LEDGER.ready.decisions[0]!, publishedTo: ["repo:billing-api"] };
    const pubs = decisionPublications(dec, ["loyalty-service"], ["billing-api"]);
    expect(pubs.map((p) => p.repoSlug)).toEqual(["loyalty-service", "billing-api"]);
    expect(pubs[1]).toMatchObject({ state: "published", canApprove: true });
  });
});

describe("ledger loader and copy helpers", () => {
  test("no internal names or raw enums reach displayed labels", () => {
    const internal =
      /\b(tech_choice|data_policy|api_convention|process_rule|free_text|model_unavailable|not_checked|hiddenCount|publishedTo|ownerAccountId|decisionId|scopeKeys|component:|project:|repo:)\b/;
    for (const key of Object.keys(MOCK_LEDGER) as MockLedgerState[]) {
      const v = view(key);
      const rendered = JSON.stringify({
        headline: "headline" in v ? v.headline : "",
        notices: "notices" in v ? v.notices.map((n) => n.text) : [],
        rows:
          "rows" in v
            ? v.rows.map((r) => ({
                kind: r.kindLabel,
                status: r.statusLabel,
                scopes: r.scopeLabels,
                summary: r.publicationSummary.label,
                pubs: r.publications.map((p) => p.label),
                hint: r.publishDisabledReason ?? "",
              }))
            : [],
      });
      expect(rendered, key).not.toMatch(internal);
    }
  });

  test("repoSlug, toRepoScope, and STATUS_LABEL format values cleanly", () => {
    expect(repoSlug("repo:Loyalty-Service")).toBe("loyalty-service");
    expect(toRepoScope("loyalty-service")).toBe("repo:loyalty-service");
    expect(STATUS_LABEL.accepted).toBe("Accepted");
  });

  test("resolveLedger and loadLedger default to empty when unbuilt and propagate real errors", async () => {
    const unbuiltCore = {
      getDecisions: async () => {
        throw new NotImplementedError("getDecisions", "harshkumarsingh12", "docs/specs/0002-core-service.md");
      },
    };
    expect(await resolveLedger(unbuiltCore, owner, undefined)).toBe(MOCK_LEDGER.empty);
    expect(await resolveLedger(unbuiltCore, owner, "nonsense")).toBe(MOCK_LEDGER.empty);
    expect(await resolveLedger(unbuiltCore, owner, "restricted")).toBe(MOCK_LEDGER.restricted);

    const brokenCore = {
      getDecisions: async () => Promise.reject(new Error("storage down")),
    };
    await expect(resolveLedger(brokenCore, owner)).rejects.toThrow("storage down");

    const unbuiltInvoke = async () => {
      throw new NotImplementedError("getLedger", "harshkumarsingh12", "docs/specs/0008-ui.md");
    };
    const defaultData: LedgerData = await loadLedger(unbuiltInvoke, undefined);
    expect(defaultData).toBe(MOCK_LEDGER.empty);
    expect(await loadLedger(unbuiltInvoke, "restricted")).toBe(MOCK_LEDGER.restricted);

    const missingResolver = async () =>
      Promise.reject(new Error("Resolver has no definition for 'getLedger'."));
    await expect(loadLedger(missingResolver)).rejects.toThrow("Resolver has no definition");

    const broken = async () => Promise.reject(new Error("storage unavailable"));
    await expect(loadLedger(broken)).rejects.toThrow("storage unavailable");
  });

  test("updateRepositoryPublication reports not available yet when unbuilt and succeeds only on backend ok", async () => {
    const unbuilt = async () => {
      throw new NotImplementedError(
        "publishDecisionToRepo",
        "hoursgotviral-dev",
        "docs/specs/0006-agents-and-mcp.md",
      );
    };
    const unavailable = await updateRepositoryPublication(unbuilt, MOCK_LEDGER.ready, {
      type: "publish",
      decisionId: "DEC-2",
      repoSlug: "loyalty-service",
    });
    expect(unavailable).toEqual({
      ok: false,
      message: "This action is not available yet. It arrives with the core service.",
    });

    const backendUnavailable = async <T = unknown>() =>
      ({
        ok: false,
        message: "This action is not available yet. It arrives with the core service.",
      }) as T;
    expect(
      await updateRepositoryPublication(backendUnavailable, MOCK_LEDGER.ready, {
        type: "publish",
        decisionId: "DEC-2",
        repoSlug: "loyalty-service",
      }),
    ).toEqual({
      ok: false,
      message: "This action is not available yet. It arrives with the core service.",
    });

    const backendOk = async <T = unknown>() => ({ ok: true }) as T;
    const ok = await updateRepositoryPublication(backendOk, MOCK_LEDGER.ready, {
      type: "publish",
      decisionId: "DEC-2",
      repoSlug: "loyalty-service",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      const dec2 = ok.data?.decisions.find((d) => d.id === "DEC-2");
      expect(dec2?.publishedTo).toContain("repo:loyalty-service");
    }

    const broken = async () => Promise.reject(new Error("permission denied"));
    const fail = await updateRepositoryPublication(broken, MOCK_LEDGER.ready, {
      type: "publish",
      decisionId: "DEC-2",
      repoSlug: "loyalty-service",
    });
    expect(fail).toEqual({ ok: false, message: "permission denied" });
  });
});
