import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@forge/bridge";
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  EmptyState,
  Form,
  Heading,
  Inline,
  Label,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  RequiredAsterisk,
  SectionMessage,
  SectionMessageAction,
  Select,
  Spinner,
  Stack,
  Text,
  Textfield,
  User,
  xcss,
} from "@forge/react";
import type { DecisionKind, DecisionStatus } from "../../core/contract";
import type { LedgerDecision } from "../mock";
import { KIND_LABEL, STATUS_LABEL, plural, repoSlug } from "../shared/copy";
import { loadLedger, updateRepositoryPublication } from "./load";
import {
  DEFAULT_FILTERS,
  canPublishDecisionToRepo,
  decisionPublications,
  ledgerView,
  publicationStateForRepo,
  type LedgerFilters,
  type LedgerInput,
  type LedgerRowView,
} from "./model";

// Decision ledger global page (spec 0006, 0008). Styled with Atlassian Design System tokens.

const pageShell = xcss({
  padding: "space.300",
});

const summaryCard = xcss({
  backgroundColor: "elevation.surface.raised",
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "radius.medium",
  padding: "space.150",
  minWidth: "150px",
});

const filterBar = xcss({
  backgroundColor: "elevation.surface.sunken",
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "radius.medium",
  padding: "space.150",
});

const detailSurface = xcss({
  backgroundColor: "elevation.surface.sunken",
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "radius.small",
  padding: "space.150",
});

const tableSurface = xcss({
  backgroundColor: "elevation.surface.raised",
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "radius.medium",
  padding: "space.150",
});

type SelectOption = { label: string; value: string };

const STATUS_OPTIONS: SelectOption[] = [
  { label: "All statuses", value: "all" },
  ...(["accepted", "proposed", "superseded", "expired", "rejected"] as DecisionStatus[]).map((status) => ({
    label: STATUS_LABEL[status],
    value: status,
  })),
];

const KIND_OPTIONS: SelectOption[] = [
  { label: "All categories", value: "all" },
  ...(["tech_choice", "data_policy", "api_convention", "process_rule", "free_text"] as DecisionKind[]).map(
    (kind) => ({
      label: KIND_LABEL[kind],
      value: kind,
    }),
  ),
];

function SummaryTile({
  label,
  value,
  badge,
}: {
  label: string;
  value: number;
  badge?: { text: string; appearance: "success" | "moved" | "removed" | "default" };
}) {
  return (
    <Box xcss={summaryCard}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Inline space="space.100" alignBlock="center">
          <Heading size="medium">{String(value)}</Heading>
          {badge ? <Lozenge appearance={badge.appearance}>{badge.text}</Lozenge> : null}
        </Inline>
      </Stack>
    </Box>
  );
}

function PublishModal({
  decision,
  repositories,
  approvableRepos,
  onClose,
  onSubmit,
}: {
  decision: LedgerDecision;
  repositories: readonly string[];
  approvableRepos: readonly string[];
  onClose: () => void;
  onSubmit: (action: {
    type: "publish" | "unpublish";
    decisionId: string;
    repoSlug: string;
  }) => Promise<void>;
}) {
  const repoOptions: SelectOption[] = Array.from(
    new Set([...repositories.map(repoSlug), ...(decision.publishedTo ?? []).map(repoSlug)].filter(Boolean)),
  ).map((slug) => ({
    label: slug,
    value: slug,
  }));

  const [selectedRepo, setSelectedRepo] = useState<string>(repoOptions[0]?.value ?? "");
  const [customRepo, setCustomRepo] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const targetSlug = repoSlug(selectedRepo || customRepo);
  const currentState = targetSlug ? publicationStateForRepo(decision, targetSlug) : "not_published";
  const auth = canPublishDecisionToRepo(decision, targetSlug, approvableRepos);
  const publications = decisionPublications(decision, repositories, approvableRepos);

  const run = async (type: "publish" | "unpublish") => {
    if (!targetSlug) return;
    setBusy(true);
    try {
      await onSubmit({ type, decisionId: decision.id, repoSlug: targetSlug });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose}>
      <Form onSubmit={() => run("publish")}>
        <ModalHeader>
          <ModalTitle>Publish {decision.id} to repository</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.150">
            <Box xcss={detailSurface}>
              <Stack space="space.075">
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Lozenge appearance={decision.status === "accepted" ? "success" : "new"}>
                    {STATUS_LABEL[decision.status]}
                  </Lozenge>
                  <Text weight="semibold">{decision.id}</Text>
                </Inline>
                <Text>{decision.statement}</Text>
                <Text size="small" color="color.text.subtle">
                  {KIND_LABEL[decision.kind]}
                </Text>
              </Stack>
            </Box>

            {publications.length > 0 ? (
              <Stack space="space.075">
                <Text size="small" weight="semibold">
                  Current repository status
                </Text>
                <Inline space="space.075" shouldWrap>
                  {publications.map((p) => (
                    <Lozenge key={p.repoSlug} appearance={p.appearance}>
                      {p.label}
                    </Lozenge>
                  ))}
                </Inline>
              </Stack>
            ) : null}

            <Stack space="space.075">
              <Label labelFor="publish-repo">
                Target repository <RequiredAsterisk />
              </Label>
              {repoOptions.length > 0 ? (
                <Select
                  inputId="publish-repo"
                  options={repoOptions}
                  value={repoOptions.find((o) => o.value === selectedRepo) ?? repoOptions[0]}
                  onChange={(opt) => setSelectedRepo((opt as SelectOption | null)?.value ?? "")}
                />
              ) : (
                <Textfield
                  id="publish-repo"
                  placeholder="loyalty-service"
                  value={customRepo}
                  onChange={(e) => setCustomRepo(String(e.target.value ?? ""))}
                />
              )}
            </Stack>

            {auth.allowed ? (
              <SectionMessage appearance="information">
                <Text>
                  Publishing approves {decision.id} for exported coding-agent rules in {targetSlug}. Readers
                  without access to its Jira source still cannot see this rule.
                </Text>
              </SectionMessage>
            ) : (
              <SectionMessage appearance="warning">
                <Text>{auth.reason}</Text>
              </SectionMessage>
            )}
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" isDisabled={busy} onClick={onClose}>
            Cancel
          </Button>
          {currentState !== "not_published" && auth.allowed ? (
            <Button appearance="subtle" isDisabled={busy} onClick={() => run("unpublish")}>
              Unpublish
            </Button>
          ) : null}
          <Button
            appearance="primary"
            type="submit"
            isDisabled={busy || !auth.allowed || currentState === "published"}
          >
            {currentState === "out_of_date"
              ? `Republish to ${targetSlug}`
              : currentState === "published"
                ? `Published to ${targetSlug}`
                : `Publish to ${targetSlug || "repository"}`}
          </Button>
        </ModalFooter>
      </Form>
    </Modal>
  );
}

const TABLE_HEAD = {
  cells: [
    { key: "decision", content: "Decision", isSortable: true },
    { key: "category", content: "Category" },
    { key: "scope", content: "Scope" },
    { key: "owner", content: "Owner" },
    { key: "status", content: "Status" },
    { key: "export", content: "Repository export" },
    { key: "actions", content: "Actions" },
  ],
};

function buildTableRows(rows: readonly LedgerRowView[], onSelectPublish: (decision: LedgerDecision) => void) {
  return rows.map((row) => ({
    key: row.decision.id,
    cells: [
      {
        key: `${row.decision.id}-title`,
        content: (
          <Stack space="space.050">
            <Text weight="semibold">{row.decision.id}</Text>
            <Text>{row.decision.statement}</Text>
          </Stack>
        ),
      },
      {
        key: `${row.decision.id}-kind`,
        content: <Text size="small">{row.kindLabel}</Text>,
      },
      {
        key: `${row.decision.id}-scope`,
        content: (
          <Stack space="space.025">
            {row.scopeLabels.map((label) => (
              <Text key={label} size="small">
                {label}
              </Text>
            ))}
          </Stack>
        ),
      },
      {
        key: `${row.decision.id}-owner`,
        content: (
          <Stack space="space.025">
            {row.decision.ownerAccountId ? (
              <User accountId={row.decision.ownerAccountId} />
            ) : (
              <Text size="small">{row.ownerLabel}</Text>
            )}
            <Text size="small" color="color.text.subtle">
              {row.decidedLabel}
            </Text>
          </Stack>
        ),
      },
      {
        key: `${row.decision.id}-status`,
        content: (
          <Stack space="space.050">
            <Lozenge appearance={row.statusAppearance}>{row.statusLabel}</Lozenge>
            {row.openConflicts > 0 ? (
              <Lozenge appearance="removed">{plural(row.openConflicts, "open conflict")}</Lozenge>
            ) : null}
          </Stack>
        ),
      },
      {
        key: `${row.decision.id}-export`,
        content: (
          <Stack space="space.050">
            <Lozenge appearance={row.publicationSummary.appearance}>{row.publicationSummary.label}</Lozenge>
            {row.publications
              .filter((p) => p.state !== "not_published")
              .map((p) => (
                <Lozenge key={p.repoSlug} appearance={p.appearance}>
                  {p.label}
                </Lozenge>
              ))}
          </Stack>
        ),
      },
      {
        key: `${row.decision.id}-actions`,
        content: (
          <ButtonGroup label={`Actions for ${row.decision.id}`}>
            <Button
              appearance={
                row.publicationSummary.appearance === "moved" ||
                (row.canPublishAny && row.publicationSummary.appearance === "default")
                  ? "primary"
                  : "subtle"
              }
              isDisabled={!row.canPublishAny}
              onClick={() => onSelectPublish(row.decision)}
            >
              {row.publicationSummary.appearance === "moved"
                ? "Republish"
                : row.publications.some((p) => p.state === "published")
                  ? "Manage export"
                  : "Publish to repository"}
            </Button>
          </ButtonGroup>
        ),
      },
    ],
  }));
}

const App = () => {
  const [input, setInput] = useState<LedgerInput>({ status: "loading" });
  const [filters, setFilters] = useState<LedgerFilters>(DEFAULT_FILTERS);
  const [publishTargetId, setPublishTargetId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    appearance: "success" | "information" | "error";
    text: string;
  } | null>(null);

  const reload = useCallback(() => {
    setInput({ status: "loading" });
    loadLedger(invoke)
      .then((data) => setInput({ status: "ready", data }))
      .catch((error: unknown) => setInput({ status: "error", error }));
  }, []);

  useEffect(reload, [reload]);

  const view = ledgerView(input, filters);

  const onPublishAction = async (action: {
    type: "publish" | "unpublish";
    decisionId: string;
    repoSlug: string;
  }) => {
    if (input.status !== "ready") return;
    setBanner(null);
    const result = await updateRepositoryPublication(invoke, input.data, action);
    if (result.ok && result.data) {
      setInput({ status: "ready", data: result.data });
      setBanner({
        appearance: "success",
        text:
          action.type === "publish"
            ? `${action.decisionId} published to ${action.repoSlug}.`
            : `${action.decisionId} removed from ${action.repoSlug} export.`,
      });
      setPublishTargetId(null);
    } else if (!result.ok) {
      setBanner({
        appearance: /not available yet/i.test(result.message) ? "information" : "error",
        text: result.message,
      });
      setPublishTargetId(null);
    }
  };

  if (view.state === "loading") {
    return (
      <Box xcss={pageShell}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" label="Loading decision ledger" />
          <Text>Loading decision ledger…</Text>
        </Inline>
      </Box>
    );
  }

  if (view.state === "error") {
    return (
      <Box xcss={pageShell}>
        <SectionMessage
          appearance="error"
          title="Could not load decision ledger"
          actions={[
            <SectionMessageAction key="retry" onClick={reload}>
              Retry
            </SectionMessageAction>,
          ]}
        >
          <Text>{view.message}</Text>
        </SectionMessage>
      </Box>
    );
  }

  if (view.state === "checking") {
    return (
      <Box xcss={pageShell}>
        <Box xcss={summaryCard}>
          <Inline space="space.150" alignBlock="center">
            <Spinner size="small" label="Checking" />
            <Text>{view.headline}</Text>
          </Inline>
        </Box>
      </Box>
    );
  }

  if (view.state === "empty") {
    return (
      <Box xcss={pageShell}>
        <EmptyState
          header="No decisions yet"
          description={view.headline}
          primaryAction={
            <Button appearance="primary" onClick={reload}>
              Refresh
            </Button>
          }
        />
      </Box>
    );
  }

  if (view.state === "restricted") {
    return (
      <Box xcss={pageShell}>
        <Stack space="space.200">
          <Heading size="large">Decision ledger</Heading>
          {view.notices.map((notice) => (
            <SectionMessage key={notice.text} appearance={notice.appearance}>
              <Text>{notice.text}</Text>
            </SectionMessage>
          ))}
        </Stack>
      </Box>
    );
  }

  const publicationOptions: SelectOption[] = [
    { label: "All exports", value: "all" },
    { label: "Published", value: "published" },
    { label: "Not published", value: "unpublished" },
    { label: "Out of date", value: "out_of_date" },
    ...view.repositories.map((slug) => ({ label: `Published to ${slug}`, value: slug })),
  ];

  const activeTarget = publishTargetId
    ? view.rows.find((r) => r.decision.id === publishTargetId)?.decision
    : undefined;

  const hasFilters =
    filters.status !== "all" ||
    filters.kind !== "all" ||
    filters.publication !== "all" ||
    filters.search.trim().length > 0;

  return (
    <Box xcss={pageShell}>
      <Stack space="space.200">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Stack space="space.050">
            <Heading size="large">Decision ledger</Heading>
            <Text size="small" color="color.text.subtle">
              Track accepted decisions, open conflicts, and repository publication approvals.
            </Text>
          </Stack>
          <Button appearance="subtle" iconBefore="refresh" onClick={reload}>
            Refresh
          </Button>
        </Inline>

        {banner ? (
          <SectionMessage appearance={banner.appearance}>
            <Text>{banner.text}</Text>
          </SectionMessage>
        ) : null}

        {view.notices.map((notice) => (
          <SectionMessage
            key={notice.text}
            appearance={notice.appearance}
            actions={
              notice.action === "refresh"
                ? [
                    <SectionMessageAction key="refresh" onClick={reload}>
                      Refresh
                    </SectionMessageAction>,
                  ]
                : []
            }
          >
            <Text>{notice.text}</Text>
          </SectionMessage>
        ))}

        <Inline space="space.150" shouldWrap>
          <SummaryTile label="Decisions" value={view.summary.total} />
          <SummaryTile
            label="Accepted"
            value={view.summary.accepted}
            badge={{ text: "Enforced", appearance: "success" }}
          />
          <SummaryTile
            label="Published to repos"
            value={view.summary.published}
            badge={
              view.summary.outOfDate > 0
                ? { text: `${view.summary.outOfDate} out of date`, appearance: "moved" }
                : undefined
            }
          />
          <SummaryTile
            label="Open conflicts"
            value={view.summary.openConflicts}
            badge={
              view.summary.openConflicts > 0
                ? { text: "Needs attention", appearance: "removed" }
                : { text: "Clear", appearance: "success" }
            }
          />
        </Inline>

        <Box xcss={filterBar}>
          <Inline space="space.150" alignBlock="end" shouldWrap>
            <Stack space="space.050">
              <Label labelFor="ledger-search">Search</Label>
              <Textfield
                id="ledger-search"
                placeholder="Search decisions..."
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: String(e.target.value ?? "") }))}
              />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="ledger-status">Status</Label>
              <Select
                inputId="ledger-status"
                options={STATUS_OPTIONS}
                value={STATUS_OPTIONS.find((o) => o.value === filters.status) ?? STATUS_OPTIONS[0]}
                onChange={(opt) =>
                  setFilters((f) => ({
                    ...f,
                    status: ((opt as SelectOption | null)?.value ?? "all") as LedgerFilters["status"],
                  }))
                }
              />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="ledger-kind">Category</Label>
              <Select
                inputId="ledger-kind"
                options={KIND_OPTIONS}
                value={KIND_OPTIONS.find((o) => o.value === filters.kind) ?? KIND_OPTIONS[0]}
                onChange={(opt) =>
                  setFilters((f) => ({
                    ...f,
                    kind: ((opt as SelectOption | null)?.value ?? "all") as LedgerFilters["kind"],
                  }))
                }
              />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="ledger-publication">Repository export</Label>
              <Select
                inputId="ledger-publication"
                options={publicationOptions}
                value={
                  publicationOptions.find((o) => o.value === filters.publication) ?? publicationOptions[0]
                }
                onChange={(opt) =>
                  setFilters((f) => ({
                    ...f,
                    publication: (opt as SelectOption | null)?.value ?? "all",
                  }))
                }
              />
            </Stack>
            {hasFilters ? (
              <Button appearance="subtle" onClick={() => setFilters(DEFAULT_FILTERS)}>
                Reset filters
              </Button>
            ) : null}
          </Inline>
        </Box>

        <Box xcss={tableSurface}>
          <DynamicTable
            caption={`${plural(view.rows.length, "decision")} shown (${view.allRowsCount} total)`}
            head={TABLE_HEAD}
            rows={buildTableRows(view.rows, (d) => setPublishTargetId(d.id))}
            rowsPerPage={10}
            emptyView={
              <EmptyState
                header="No matching decisions"
                description="No decisions match the current filters."
                primaryAction={
                  <Button appearance="subtle" onClick={() => setFilters(DEFAULT_FILTERS)}>
                    Reset filters
                  </Button>
                }
              />
            }
          />
        </Box>

        <ModalTransition>
          {activeTarget ? (
            <PublishModal
              decision={activeTarget}
              repositories={view.repositories}
              approvableRepos={view.approvableRepos}
              onClose={() => setPublishTargetId(null)}
              onSubmit={onPublishAction}
            />
          ) : null}
        </ModalTransition>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
