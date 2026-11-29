import { useCallback, useEffect, useState } from "react";
import { invoke } from "@forge/bridge";
import { useProductContext } from "@forge/react";
import type { PanelData, PanelInput } from "../panel/model";

/** Loads the panel data for the work item the screen is on. Shared by the issue panel and the badge. */
export function usePanel(): { input: PanelInput; issueKey?: string; reload: () => void } {
  const context = useProductContext();
  const issueKey = (context?.extension as { issue?: { key?: string } } | undefined)?.issue?.key;
  const [input, setInput] = useState<PanelInput>({ status: "loading" });

  const reload = useCallback(() => {
    if (!issueKey) return;
    setInput({ status: "loading" });
    invoke<PanelData>("getPanel", { issueKey })
      // Without the metadata argument, invoke resolves to the body itself.
      .then((data) => setInput({ status: "ready", data: data as PanelData }))
      .catch((error: unknown) => setInput({ status: "error", error }));
  }, [issueKey]);

  useEffect(reload, [reload]);
  return { input, issueKey, reload };
}
