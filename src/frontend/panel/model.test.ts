import { describe, expect, test } from "vitest";
import { MOCK_PANEL, type MockState } from "../mock";
import { badgeText, panelView, type PanelView } from "./model";
import { KIND_LABEL, methodLabel, scopeLabel } from "../shared/copy";

const view = (s: MockState) => panelView({ status: "ready", data: MOCK_PANEL[s] });
const ready = (v: PanelView) => {
  if (!("cards" in v)) throw new Error(`expected a ready view, got ${v.state}`);
  return v;
};

// Spec 0008, acceptance criterion 1: every state in the panel table renders from a mock core.
describe("issue panel states", () => {
  test("no decisions in scope", () => {
    const v = ready(view("empty"));
    expect(v.state).toBe("empty");
    expect(v.headline).toBe("No decisions apply to this work item yet.");
    expect(badgeText(v)).toBe("No decisions");
  });

  test("clear", () => {
    const v = ready(view("clear"));
    expect(v).toMatchObject({ state: "clear", headline: "3 decisions apply. No conflicts.", cards: [] });
    expect(v.others).toHaveLength(3);
    expect(badgeText(v)).toBe("Clear");
  });

  test("conflicts: one card each, rule evidence first, then other decisions in scope", () => {
    const v = ready(view("conflicts"));
    expect(v.state).toBe("conflicts");
    expect(v.cards.map((c) => c.decision.id)).toEqual(["DEC-3", "DEC-1"]);
    expect(v.others.map((d) => d.id)).toEqual(["DEC-2"]);
    expect(badgeText(v)).toBe("2 conflicts");
  });

  test("model conflicts are ordered by confidence", () => {
    const data = MOCK_PANEL.conflicts;
    const low = { ...data.issue.openConflicts[1]!, decisionId: "DEC-2", confidence: 0.6 };
    const v = ready(
      panelView({
        status: "ready",
        data: { ...data, issue: { ...data.issue, openConflicts: [low, ...data.issue.openConflicts] } },
      }),
    );
    expect(v.cards.map((c) => c.decision.id)).toEqual(["DEC-3", "DEC-1", "DEC-2"]);
  });

  // Criterion 3 / finding 4: Follow is not a resolution; the card stays until a recheck clears it.
  test("following keeps the card, marked as waiting for a recheck", () => {
    const v = ready(view("following"));
    expect(v.state).toBe("conflicts");
    expect(v.cards).toHaveLength(1);
    expect(v.cards[0]!.following).toBe(true);
  });

  // Criterion 2 / finding 2: Confirm only for approvers; everyone else sees who can confirm.
  test("proposals waiting, viewed by a non-approver", () => {
    const v = ready(view("proposals"));
    expect(v.proposals.map((d) => d.id)).toEqual(["DEC-5"]);
    expect(v.canConfirm).toBe(false);
    expect(v.confirmHint).toBe("Only Priya (payments lead) can confirm decisions here.");
    expect(badgeText(v)).toBe("1 to confirm");
  });

  test("proposals waiting, viewed by an approver", () => {
    const v = ready(view("proposals-approver"));
    expect(v.canConfirm).toBe(true);
    expect(v.confirmHint).toBeUndefined();
  });

  test("checking", () => {
    const v = view("checking");
    expect(v).toEqual({ state: "checking", headline: "Checking against 3 decisions" });
    expect(badgeText(v)).toBe("Checking");
  });

  // Findings 6 and 7: inconclusive is never shown as clear, and coverage gaps are counted.
  test("inconclusive and coverage gaps", () => {
    const v = ready(view("inconclusive"));
    expect(v.state).toBe("inconclusive");
    expect(v.notices.map((n) => n.text)).toEqual([
      "Could not check DEC-2: the checking model was unavailable.",
      "2 of 11 decisions not checked yet.",
    ]);
    expect(v.notices.every((n) => n.action === "check-again")).toBe(true);
    expect(badgeText(v)).toBe("Not fully checked");
  });

  test("restricted decisions are counted, never shown", () => {
    const v = ready(view("restricted"));
    expect(v.notices).toContainEqual({
      appearance: "information",
      text: "1 restricted decision applies. Ask its owner.",
    });
  });

  test("a stale result asks for a recheck instead of claiming clear", () => {
    const data = MOCK_PANEL.clear;
    const v = panelView({ status: "ready", data: { ...data, issue: { ...data.issue, stale: true } } });
    expect(v.state).toBe("inconclusive");
  });

  test("error: a plain message, never an empty panel", () => {
    const v = panelView({ status: "error", error: new Error("boom") });
    expect(v).toEqual({
      state: "error",
      message: "Precedent could not load the decisions for this work item.",
    });
    expect(badgeText(v)).toBe("Unavailable");
  });
});

// Criterion 4: no screen shows internal field names.
test("no internal names reach the screen", () => {
  const internal =
    /\b(tech_choice|data_policy|api_convention|process_rule|free_text|model_unavailable|not_checked|hiddenCount|decisionId|scopeKeys|component:|project:)\b/;
  for (const s of Object.keys(MOCK_PANEL) as MockState[]) {
    const v = view(s);
    const text = JSON.stringify({
      headline: "headline" in v ? v.headline : "",
      notices: "notices" in v ? v.notices.map((n) => n.text) : [],
      hint: "confirmHint" in v ? v.confirmHint : "",
      badge: badgeText(v),
    });
    expect(text, s).not.toMatch(internal);
  }
});

test("labels for kinds, scopes and methods", () => {
  expect(KIND_LABEL.data_policy).toBe("Data policy");
  expect(scopeLabel("component:NWP/loyalty")).toBe("NWP / loyalty component");
  expect(scopeLabel("project:NWP")).toBe("NWP project");
  expect(scopeLabel("site")).toBe("Whole site");
  expect(methodLabel({ method: "rule" })).toBe("checked by rule");
  expect(methodLabel({ method: "model", confidence: 0.857 })).toBe("checked by model, 86% confidence");
});
