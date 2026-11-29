import Resolver from "@forge/resolver";
import { core } from "./core/index";
import { toCtx } from "./shared/context";
import { loadPanel, runAction } from "./frontend/panel/load";

/** Backend for the UI Kit screens (panel, badge, ledger, setup). Every call goes through core. */
const resolver = new Resolver();

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

resolver.define("getIssueState", ({ payload, context }) =>
  core.getIssueState(toCtx(context, "panel"), { issueKey: String(payload.issueKey) }),
);

resolver.define("getDecisions", ({ payload, context }) =>
  core.getDecisions(toCtx(context, "panel"), { scope: String(payload.scope) }),
);

/** Everything the issue panel and badge render (spec 0008). */
resolver.define("getPanel", ({ payload, context }) =>
  loadPanel(core, toCtx(context, "panel"), str(payload.issueKey)),
);

/** Follow keeps the check open until a recheck (finding 4); dismiss needs a note. */
resolver.define("resolveCheck", ({ payload, context }) =>
  runAction(() =>
    core.resolveCheck(toCtx(context, "panel"), {
      targetRef: str(payload.issueKey),
      decisionId: str(payload.decisionId),
      action: payload.action === "dismiss" ? "dismiss" : "follow",
      note: str(payload.note) || undefined,
    }),
  ),
);

/** Same scope as the old decision in the MVP (finding 5); core enforces it and the approver check (finding 2). */
resolver.define("supersedeDecision", ({ payload, context }) =>
  runAction(() =>
    core.supersedeDecision(toCtx(context, "panel"), {
      id: str(payload.id),
      newStatement: str(payload.newStatement),
      reason: str(payload.reason),
      scopeKeys: Array.isArray(payload.scopeKeys) ? payload.scopeKeys.map(String) : [],
    }),
  ),
);

resolver.define("confirmDecision", ({ payload, context }) =>
  runAction(() => core.confirmDecision(toCtx(context, "panel"), { id: str(payload.id) })),
);

export const handler = resolver.getDefinitions();
