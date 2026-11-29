import React from "react";
import ForgeReconciler, { Lozenge } from "@forge/react";
import { usePanel } from "../shared/usePanel";
import { badgeText, panelView, type PanelView } from "../panel/model";

// Issue context badge: Clear / N conflicts / N to confirm / Checking / Not fully checked (spec 0008).
// The words carry the meaning; the colour only repeats it.

const APPEARANCE: Record<PanelView["state"], "success" | "removed" | "inprogress" | "moved" | "default"> = {
  loading: "default",
  error: "default",
  checking: "inprogress",
  empty: "default",
  clear: "success",
  conflicts: "removed",
  inconclusive: "moved",
};

const App = () => {
  const view = panelView(usePanel().input);
  const toConfirm = badgeText(view).endsWith("to confirm");
  return <Lozenge appearance={toConfirm ? "new" : APPEARANCE[view.state]}>{badgeText(view)}</Lozenge>;
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
