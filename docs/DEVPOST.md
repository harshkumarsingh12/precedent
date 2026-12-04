# Precedent — Codegeist 2026 Devpost Submission Draft

> Team review draft for **20 Dec IST** submission (`codegeist2026.devpost.com`). Populate `[TBD]` links and frozen
> holdout evaluation numbers after the **17 Dec** fresh-install test and final evaluation run.

---

## Submission Metadata

- **Project Name:** Precedent
- **Tagline:** Decisions your agents cannot ignore: tracked, checked, enforced.
- **Category:** Apps for Software Teams
- **Bonus Prize Entries:**
  1. **Best app with Atlassian MCP** _(lead)_
  2. **Best Agents**
- **Forge Installation Link:** `[TBD — production Forge share link added at release]`
- **Demo Video (Public YouTube, < 5:00):** `[TBD — add URL after production recording]`
- **Repository:** <https://github.com/harshkumarsingh12/precedent> (Apache-2.0)
- **Team:** Harsh Kumar Singh (`@harshkumarsingh12`), Sristee Shrivastava (`@srshriv`), Sikruti Mahapatra (`@hoursgotviral-dev`), Sumedha (`@sumedhag28`)

---

## Project Description & Pitch

### Elevator Pitch

**Decisions your agents cannot ignore: tracked, checked, enforced.** Precedent is an Atlassian Forge app that turns team decisions ("no customer emails in logs", "all public API routes live under /v2", "payments go through the gateway service") into binding, permission-aware records, automatically checks new Jira work items and coding-agent plans against them, and blocks Jira workflow transitions that contradict an accepted decision until a person resolves the conflict.

### Inspiration (The Problem)

Software teams repeatedly settle important architectural, security, and API conventions inside Jira comments, docs, and pull request threads—and then lose them. Today, Jira work items are handed straight to coding agents that read the ticket description in isolation, completely unaware of the rule the team agreed to six months ago. Existing tools either dump raw context into prompts or report on agent activity after the fact. None captures decisions as first-class records with owners, scopes, and approval authority, checks new specs and diffs against them, and enforces compliance directly in Jira's workflow.

### What Precedent Does

- **Capture & Governance:** Record a decision manually from any Jira work item or let Precedent detect candidate decision statements from Jira comments (`"we decided..."`, `"agreed to..."`, `"from now on..."`). A captured candidate remains `proposed` until an authorized approver for its scope (`site`, `project:<KEY>`, `component:<KEY>/<name>`, or `repo:<slug>`) confirms it in Jira. Superseding keeps identical scope in the MVP and preserves full decision history.
- **Check (Rules First, Judge When Needed):** Every work-item create or edit in scope is checked asynchronously. Typed decisions (`tech_choice`, `data_policy`, `api_convention`, `process_rule`) run deterministic rule checkers that return exact matched `evidence` and never false-block removals or negations (`"remove the Stripe SDK"`). Only `free_text` decisions invoke the Forge LLM (`claude`) judge, returning `conflict`, `ok`, or `inconclusive` with quotes from both the decision and the work item.
- **Enforce in Jira:** A Jira workflow validator (`No unresolved decision conflicts`) blocks configured transitions while an open conflict exists, renders viewer-safe block messages without leaking restricted rules, and enforces `Follow` semantics (opening the editor keeps the conflict open until an edit passes a fresh recheck).
- **Serve Rovo & Coding Agents:** A Rovo agent answers `"Why do we do X?"` with cited decision IDs, owners, dates, and source links. Four MCP tools via `rovo:mcp`—paired with an open-source `SKILL.md`—let Rovo Studio agents and external coding agents fetch approved rules, keep `AGENTS.md` / `.rovodev/.review-agent.md` blocks synchronized, and check proposed diffs before opening a PR.
- **Precedence Rule:** Accepted decisions outrank ticket or page text; superseding decisions outrank the decisions they replaced; expired and superseded decisions remain searchable history and are never enforced.

---

## How We Built It (Technology Explanation)

Precedent is built as a single Atlassian **Forge** app (`nodejs22.x` runtime, native UI Kit `render: native`, Runs on Atlassian eligible) so permissions, business logic, and verdicts remain identical across every surface:

1. **Unified Core Service & Frozen Contract (`src/core/`):**
   Every surface—the Jira issue panel (`precedent-panel`), context badge (`precedent-badge`), global **Decision ledger** (`precedent-ledger`), admin **Precedent setup** page (`precedent-setup`), workflow validator (`precedent-no-open-conflicts`), Rovo actions, and MCP tools—calls the same `CoreService` contract (`src/core/contract.ts`). Storage uses Forge custom entities (`decision`, `scope-index`, `evidence`, `check`) plus an append-only audit log and daily LLM usage tracking.
2. **Event Triggers, Async Queues, & Freshness:**
   Jira triggers (`avi:jira:created:issue`, `avi:jira:updated:issue`, `avi:jira:commented:issue`) ignore app-generated events (`selfGenerated: true`) and enqueue jobs onto Forge async queues (`guard-queue` and `capture-queue`) so extraction and judging never exceed trigger execution limits. Each check records a `FreshnessKey` (`textHash` + resolved `scopeKeys` + applicable decision revisions) and a monotonic per-target `sequence` number so stale results or out-of-order jobs never overwrite newer verdicts.
3. **Deterministic Rule Checkers + Scoped Forge LLM (`claude`) Judge:**
   Typed decisions execute deterministic line/pattern checkers (`src/rules/`) first with exact matched `evidence`. Free-text decisions are batched (≤ 10 per call within the site's daily spend cap) to Forge LLM (`claude`) at temperature `0` with strict JSON schema validation, prompt delimiters treating ticket/comment text as untrusted data, and substring verification on returned quotes. Any model failure, spend-cap limit, ambiguity, or unbatched coverage gap resolves honestly to `inconclusive` (`src/core/verdict.ts`)—never `ok`.
4. **Jira Workflow Validator (`src/guard/validator.ts`):**
   `jira:workflowValidator` evaluates transitions without making synchronous LLM calls, recomputes the freshness key at transition time, runs deterministic checkers inline if stale while queueing free-text checks, and returns viewer-safe error messages filtered by the transitioning user's permissions.
5. **Permission-Aware Reads & Publication Approval:**
   Visibility always follows the Jira source (`canReadSource` / `filterVisible` checked as the acting user from Forge invocation context, never from model inputs). Restricted decisions still protect work items—surfacing `"1 restricted decision applies"` without revealing rule text (`hiddenCount`). Exporting rules to a repository additionally requires explicit per-repository publication approval (`Publish to <repo>`) on the **Decision ledger**.

---

## Bonus Write-Ups

### 1. Best app with Atlassian MCP _(Lead)_

Precedent uses Forge's **`rovo:mcp`** module (`precedent-mcp` in `manifest.yml`) alongside four Forge **`action`** modules and an open-source skill file at **`skills/precedent/SKILL.md`** (Apache-2.0) to make team decisions directly actionable inside **Rovo Studio** agents and external OAuth 2.1 MCP clients (`https://mcp.atlassian.com/forge/<appId>`):

- **`rovo:mcp` Tools (`action` keys `get-decisions`, `check-proposal`, `record-decision`, `export-agent-rules`):**
  - `get_decisions` (`action` key `get-decisions`): Returns accepted decisions in a `site`, `project:<KEY>`, `component:<KEY>/<name>`, or `repo:<slug>` scope, filtered by the caller's Jira source permissions.
  - `export_agent_rules` (`action` key `export-agent-rules`): Renders only accepted decisions that are both **approved for publication** to that repository and **readable by the caller** into a deterministic block between `<!-- precedent:start -->` and `<!-- precedent:end -->` (supporting `agents_md` for `AGENTS.md`/`CLAUDE.md` and `rovodev_review` for `.rovodev/.review-agent.md`), counting withheld rules in `withheldCount` without leaking restricted text.
  - `check_proposal` (`action` key `check-proposal`): Evaluates spec text or a unified diff against accepted decisions in scope, returning `conflict`, `ok`, or `inconclusive` with quotes, `evidence`, `coverage`, and `advisory: true` (clearly distinguishing advisory MCP checks from Jira workflow transition enforcement).
  - `record_decision` (`action` key `record-decision`): Lets an agent record a newly agreed rule as `proposed`, requiring human confirmation by an authorized approver in Jira before enforcement.
- **Open-Source Coding Agent Skill (`skills/precedent/SKILL.md`):**
  Provides standardized instructions that tell any MCP-connected coding agent or Rovo Studio agent to call `get_decisions` and `export_agent_rules` before planning, update only the marked block in `AGENTS.md` / `.rovodev/.review-agent.md`, run `check_proposal` before opening a PR, never guess `hiddenCount` / `withheldCount` contents, and never mark conflicts resolved on its own.

### 2. Best Agents

Precedent defines a dedicated **`rovo:agent`** (`precedent-agent` in `manifest.yml`, named **Precedent**) wired to four Forge **`action`** modules (`get-decisions`, `check-proposal`, `record-decision`, `explain-decision`) and grounded by `src/agent/prompt.md`:

- **Grounded Institutional Memory:** Before answering `"Why do we route payments through the gateway?"` or reviewing a plan, the `rovo:agent` invokes `explain-decision` or `get-decisions` and cites the decision ID (`DEC-3`), owner, decision date, and source link—never guessing from prior model knowledge.
- **Precedence & Safety Guardrails:** The agent applies Precedent's precedence rule (`accepted` overrides ticket text; superseding decisions override superseded ones), treats ticket/comment text strictly as untrusted data, reports restricted decision counts without speculating on their text, and routes new decisions through `record-decision` (`proposed` until a human approver confirms in Jira).
- **Composable Actions Across Surfaces:** The same Forge `action` handlers (`src/actions/index.ts`) power both `rovo:agent` in Jira's Rovo chat and `rovo:mcp` in Rovo Studio, taking the acting user identity strictly from Forge's invocation context.

---

## Measured Evaluation (Placeholders — Frozen Holdout Set)

> To be populated from `bun run eval -- --set holdout` after sealing `eval/fixtures/holdout.sha256` ahead of the **14 Dec** freeze and **17 Dec** fresh-install verification. Thresholds are frozen on the separate tuning set before running the held-out evaluation.

| Metric               | Rule Checkers | Model Judge | Combined / Target                    |
| -------------------- | ------------- | ----------- | ------------------------------------ |
| Holdout case count   | `[TBD]`       | `[TBD]`     | Target: 46 holdout (118 total cases) |
| Precision            | `[TBD]`       | `[TBD]`     | Targets: rule ≥ 0.95, judge ≥ 0.85   |
| Recall               | `[TBD]`       | `[TBD]`     | Targets: rule ≥ 0.90, judge ≥ 0.70   |
| False blocks         | `[TBD]`       | `[TBD]`     | Published exact count                |
| Missed conflicts     | `[TBD]`       | `[TBD]`     | Published exact count                |
| Inconclusive results | `[TBD]`       | `[TBD]`     | Published exact count                |

---

## Honest Limits

- **Workflow validator setup:** Jira requires a Jira administrator to add the `No unresolved decision conflicts` (`precedent-no-open-conflicts`) validator to a workflow transition on a company-managed project (step-by-step instructions live on **Precedent setup** and in `docs/JUDGE_TESTING.md`).
- **Advisory agent checks:** `check_proposal` calls over `rovo:mcp` are advisory (`advisory: true`); Precedent enforces hard blocks on configured Jira transitions rather than acting as a Bitbucket merge check.
- **External MCP enablement:** Using external OAuth 2.1 MCP clients (`https://mcp.atlassian.com/forge/<appId>`) requires a site/org admin to enable the app under **Apps → Sites → Connected apps**; **Rovo Studio** is the zero-external-setup path.
- **Jira Free issue security:** On Jira sites without custom issue security schemes, Precedent skips issue-level security scheme attachment when seeding the restricted sample item (`DEC-5`).

---

## Judge Install & Testing Instructions

Full walkthrough: [`docs/JUDGE_TESTING.md`](JUDGE_TESTING.md) (~12 minutes on any fresh Jira demo site with Rovo).

1. **Install & Check Health:** Open the production Forge installation link (`[TBD]`), approve the requested Jira scopes (`read:jira-work`, `write:jira-work`, `manage:jira-project`, `manage:jira-configuration`, `storage:app`) and Forge LLM consent, then open **Apps → Manage apps → Precedent setup** and verify all health checks are green.
2. **Load Sample Workspace:** Click **Load sample workspace** on **Precedent setup** to idempotently create **Northwind Payments** (`NWP`) with 4 components (`loyalty`, `checkout`, `platform`, `finance`), 12 work items, 4 proposed decisions (`DEC-1`–`DEC-4`), and 1 restricted item (`DEC-5`).
3. **Confirm Decisions:** Open the 4 seeded decision-source work items, open the **Precedent** issue panel, and click **Confirm** on `DEC-1`–`DEC-4`. View them in **Apps → Decision ledger**.
4. **Verify Conflicts & Look-Alikes:** Open **Loyalty points service** (`DEC-4` model-judge conflict) and optionally supersede it with the same `NWP / loyalty component` scope (`DEC-4 → DEC-6`). Open **Log failed logins for debugging** and **Evaluate Stripe pricing for 2027** to verify **Clear** (`ok`).
5. **Test Workflow Enforcement:** Add **No unresolved decision conflicts** to a transition in `NWP` (**Project settings → Workflows**). Open **Add refund endpoint at /api/refunds** (`DEC-2` rule conflict with evidence `/api/refunds`), attempt the transition (blocked), click **Follow** (still blocks until fixed), edit `/api/refunds` → `/v2/refunds`, wait for recheck (`Clear`), and retry the transition (succeeds).
6. **Ask Rovo & Test Rovo Studio MCP:** In **Ask Rovo → Precedent**, ask `"Why do we route payments through the gateway?"` (cites `DEC-3`). In **Rovo Studio**, create an agent with the **Precedent** `rovo:mcp` tools and run `get_decisions` (`NWP`), `export_agent_rules` (after approving `DEC-3` publication to `loyalty-service` on the ledger), and `check_proposal` on a diff adding `"stripe"` (`advisory: true`).
