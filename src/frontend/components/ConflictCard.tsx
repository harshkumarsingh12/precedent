import React, { useState } from "react";
import {
  Box,
  Button,
  ButtonGroup,
  Code,
  Form,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  RequiredAsterisk,
  Stack,
  Text,
  TextArea,
  Textfield,
  User,
  useForm,
  xcss,
} from "@forge/react";
import type { CardView } from "../panel/model";
import { KIND_LABEL, decisionTitle, formatDate, methodLabel } from "../shared/copy";

/**
 * The conflict card (spec 0008). The same component wherever a conflict appears. Colour is never the only signal:
 * every lozenge also carries its words.
 */

export type CardAction =
  | { type: "follow"; decisionId: string }
  | { type: "dismiss"; decisionId: string; note: string }
  | { type: "supersede"; decisionId: string; newStatement: string; reason: string; scopeKeys: string[] };

const card = xcss({
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "radius.small",
  padding: "space.150",
});

const quote = xcss({
  backgroundColor: "color.background.neutral",
  borderRadius: "radius.small",
  padding: "space.100",
});

function Quote({ label, text, href }: { label: string; text?: string; href?: string }) {
  if (!text) return null;
  return (
    <Box xcss={quote}>
      <Stack space="space.050">
        <Text size="small" weight="semibold">
          {href ? <Link href={href}>{label}</Link> : label}
        </Text>
        <Text>“{text}”</Text>
      </Stack>
    </Box>
  );
}

type Dialog = "dismiss" | "supersede" | null;

export function ConflictCard({
  view,
  onAction,
}: {
  view: CardView;
  onAction: (a: CardAction) => Promise<void>;
}) {
  const { decision, result, following } = view;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const { handleSubmit, register, formState } = useForm();

  const act = async (a: CardAction) => {
    setBusy(true);
    try {
      await onAction(a);
    } finally {
      setBusy(false);
      setDialog(null);
    }
  };

  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={following ? "inprogress" : "removed"}>
            {following ? "Following" : "Conflict"}
          </Lozenge>
          <Heading size="xsmall">{decisionTitle(decision)}</Heading>
        </Inline>

        <Inline space="space.050" alignBlock="center" shouldWrap>
          {decision.ownerAccountId ? <User accountId={decision.ownerAccountId} /> : null}
          <Text size="small">
            · decided {formatDate(decision.decidedAt)} · {KIND_LABEL[decision.kind]} · {methodLabel(result)}
          </Text>
        </Inline>

        <Stack space="space.075">
          <Quote
            label="The decision says"
            text={result.decisionQuote ?? decision.statement}
            href={decision.source.url}
          />
          <Quote label="This work item says" text={result.targetQuote} />
        </Stack>

        {result.evidence ? (
          <Text size="small">
            Matched passage: <Code>{result.evidence}</Code>
          </Text>
        ) : null}

        {following ? (
          <Text size="small">Waiting for your edit to be rechecked.</Text>
        ) : (
          <ButtonGroup label="Resolve this conflict">
            <Button
              appearance="primary"
              isDisabled={busy}
              onClick={() => act({ type: "follow", decisionId: decision.id })}
            >
              Follow
            </Button>
            <Button isDisabled={busy} onClick={() => setDialog("supersede")}>
              Supersede
            </Button>
            <Button appearance="subtle" isDisabled={busy} onClick={() => setDialog("dismiss")}>
              Dismiss
            </Button>
          </ButtonGroup>
        )}
      </Stack>

      <ModalTransition>
        {dialog === "dismiss" ? (
          <Modal onClose={() => setDialog(null)}>
            <Form
              onSubmit={handleSubmit((d: { note?: string }) =>
                act({ type: "dismiss", decisionId: decision.id, note: String(d.note ?? "").trim() }),
              )}
            >
              <ModalHeader>
                <ModalTitle>Dismiss this conflict</ModalTitle>
              </ModalHeader>
              <ModalBody>
                <Label labelFor="note">
                  Why does {decision.id} not apply here? <RequiredAsterisk />
                </Label>
                <TextArea
                  {...register("note", {
                    required: true,
                    validate: (v) => String(v ?? "").trim().length > 0,
                  })}
                />
                {formState.errors.note ? <Text size="small">A note is required.</Text> : null}
              </ModalBody>
              <ModalFooter>
                <Button appearance="subtle" onClick={() => setDialog(null)}>
                  Cancel
                </Button>
                <Button appearance="primary" type="submit" isDisabled={busy}>
                  Dismiss
                </Button>
              </ModalFooter>
            </Form>
          </Modal>
        ) : null}

        {dialog === "supersede" ? (
          <Modal onClose={() => setDialog(null)}>
            <Form
              onSubmit={handleSubmit((d: { newStatement?: string; reason?: string }) =>
                act({
                  type: "supersede",
                  decisionId: decision.id,
                  newStatement: String(d.newStatement ?? "").trim(),
                  reason: String(d.reason ?? "").trim(),
                  scopeKeys: decision.scopeKeys, // same scope in the MVP (finding 5)
                }),
              )}
            >
              <ModalHeader>
                <ModalTitle>Supersede {decision.id}</ModalTitle>
              </ModalHeader>
              <ModalBody>
                <Stack space="space.100">
                  <Text size="small">
                    The new decision applies to the same scope and replaces {decision.id}.
                  </Text>
                  <Label labelFor="newStatement">
                    New decision <RequiredAsterisk />
                  </Label>
                  <Textfield {...register("newStatement", { required: true })} />
                  <Label labelFor="reason">
                    Reason for the change <RequiredAsterisk />
                  </Label>
                  <TextArea {...register("reason", { required: true })} />
                  {formState.errors.newStatement || formState.errors.reason ? (
                    <Text size="small">Both fields are required.</Text>
                  ) : null}
                </Stack>
              </ModalBody>
              <ModalFooter>
                <Button appearance="subtle" onClick={() => setDialog(null)}>
                  Cancel
                </Button>
                <Button appearance="primary" type="submit" isDisabled={busy}>
                  Supersede
                </Button>
              </ModalFooter>
            </Form>
          </Modal>
        ) : null}
      </ModalTransition>
    </Box>
  );
}
