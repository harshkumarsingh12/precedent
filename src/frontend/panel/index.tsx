import React, { useState } from "react";
import { invoke } from "@forge/bridge";
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  List,
  ListItem,
  Lozenge,
  SectionMessage,
  SectionMessageAction,
  Spinner,
  Stack,
  Text,
} from "@forge/react";
import { ConflictCard, type CardAction } from "../components/ConflictCard";
import { usePanel } from "../shared/usePanel";
import { KIND_LABEL, decisionTitle, scopeLabel } from "../shared/copy";
import { panelView, type Notice } from "./model";
import type { ActionResult } from "./load";
import type { Decision } from "../../core/contract";

// Issue panel: conflict cards, decisions in scope, proposals to confirm (spec 0008). Every state is built.

function Notices({ notices, onRecheck }: { notices: Notice[]; onRecheck: () => void }) {
  return (
    <>
      {notices.map((n) => (
        <SectionMessage
          key={n.text}
          appearance={n.appearance}
          actions={
            n.action
              ? [
                  <SectionMessageAction key="a" onClick={onRecheck}>
                    Check again
                  </SectionMessageAction>,
                ]
              : []
          }
        >
          <Text>{n.text}</Text>
        </SectionMessage>
      ))}
    </>
  );
}

function Proposal({
  decision,
  canConfirm,
  onConfirm,
}: {
  decision: Decision;
  canConfirm: boolean;
  onConfirm: (id: string) => void;
}) {
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance="new">To confirm</Lozenge>
        <Text weight="semibold">{decision.statement}</Text>
      </Inline>
      <Text size="small">
        {KIND_LABEL[decision.kind]} · {decision.scopeKeys.map(scopeLabel).join(", ")} ·{" "}
        {Math.round(decision.confidence * 100)}% confidence it is a decision
      </Text>
      {canConfirm ? (
        <Inline space="space.100">
          <Button appearance="primary" onClick={() => onConfirm(decision.id)}>
            Confirm
          </Button>
        </Inline>
      ) : null}
    </Stack>
  );
}

const App = () => {
  const { input, issueKey, reload } = usePanel();
  const [message, setMessage] = useState<string | null>(null);
  const view = panelView(input);

  const run = async (fn: string, payload: Record<string, unknown>) => {
    setMessage(null);
    try {
      const r = (await invoke(fn, { issueKey, ...payload })) as ActionResult;
      if (r.ok) reload();
      else setMessage(r.message);
    } catch {
      setMessage("That did not work. Try again.");
    }
  };

  const onAction = (a: CardAction) =>
    a.type === "supersede"
      ? run("supersedeDecision", {
          id: a.decisionId,
          newStatement: a.newStatement,
          reason: a.reason,
          scopeKeys: a.scopeKeys,
        })
      : run("resolveCheck", {
          decisionId: a.decisionId,
          action: a.type,
          note: a.type === "dismiss" ? a.note : undefined,
        });

  if (view.state === "loading") return <Spinner label="Loading decisions" />;
  if (view.state === "error") {
    return (
      <SectionMessage
        appearance="error"
        actions={[
          <SectionMessageAction key="r" onClick={reload}>
            Retry
          </SectionMessageAction>,
        ]}
      >
        <Text>{view.message}</Text>
      </SectionMessage>
    );
  }
  if (view.state === "checking") {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Checking" />
        <Text>{view.headline}</Text>
      </Inline>
    );
  }

  return (
    <Stack space="space.150">
      <Heading size="xsmall">{view.headline}</Heading>
      {message ? (
        <SectionMessage appearance="information">
          <Text>{message}</Text>
        </SectionMessage>
      ) : null}
      <Notices notices={view.notices} onRecheck={reload} />

      {view.cards.map((c) => (
        <ConflictCard key={c.decision.id} view={c} onAction={onAction} />
      ))}

      {view.proposals.length > 0 ? (
        <Stack space="space.100">
          <Heading size="xxsmall">
            {view.proposals.length === 1
              ? "1 decision to confirm"
              : `${view.proposals.length} decisions to confirm`}
          </Heading>
          {view.proposals.map((d) => (
            <Proposal
              key={d.id}
              decision={d}
              canConfirm={view.canConfirm}
              onConfirm={(id) => run("confirmDecision", { id })}
            />
          ))}
          {view.confirmHint ? <Text size="small">{view.confirmHint}</Text> : null}
        </Stack>
      ) : null}

      {view.others.length > 0 ? (
        <Stack space="space.050">
          <Heading size="xxsmall">
            {view.cards.length > 0 ? "Other decisions in scope" : "Decisions in scope"}
          </Heading>
          <List type="unordered">
            {view.others.map((d) => (
              <ListItem key={d.id}>
                <Text>{decisionTitle(d)}</Text>
              </ListItem>
            ))}
          </List>
        </Stack>
      ) : null}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
