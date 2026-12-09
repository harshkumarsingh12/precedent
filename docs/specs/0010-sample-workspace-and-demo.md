# 0010: Sample workspace, demo and submission

|               |                                                      |
| ------------- | ---------------------------------------------------- |
| **Status**    | Accepted                                             |
| **Owner**     | @hoursgotviral-dev                                   |
| **Reviewers** | everyone (@harshkumarsingh12, @srshriv, @sumedhag28) |
| **Milestone** | M5                                                   |
| **Issues**    | #13, #20, #34, #40, #41                              |

## Context

Judges install on their own sites, which start empty (objection 5). Winners set themselves up. The demo must use
decisions with real stakes (objection 8) and show only what a judge can reproduce (finding 9). Technical
specification §11.6, §16, §21; [PROJECT.md](../PROJECT.md) §2, §6.

## Design

### Sample workspace (one idempotent button)

1. Create company-managed Jira software project **Northwind Payments** (`NWP`) with components `loyalty`,
   `checkout`, `platform`, and `finance`, using the invoking admin's `ctx.accountId` as project lead, and configure
   default `config:scopes` mappings (`component:NWP/loyalty` → `repo:loyalty-service`, `component:NWP/checkout` →
   `repo:checkout-service`) via the `setScopeMappings` seed callback.
2. Create up to 12 work items and seeded comments:
   - 4 source work items with decision comments (`DEC-1`–`DEC-4`);
   - 2 conflicting specs (1 model-judged conflict with `DEC-4`, 1 rule-checked conflict with `DEC-2`);
   - 2 look-alikes (1 safe logging ticket, 1 out-of-scope finance ticket);
   - 1 restricted work item holding `DEC-5` (seeded as `accepted` via `core.confirmDecision` when a Jira issue security
     level is configured; skipped cleanly with `skippedRestricted: true` and `warning` on sites without issue security
     such as Jira Free so `DEC-5` never leaks unrestricted);
   - 3 clean backlog work items matching existing decisions (`ok`).
3. Run capture on the 4 decision comments (`DEC-1`–`DEC-4`) so four proposed decisions wait for confirmation
   (`proposedDecisions: 4` once capture completes; `DEC-3` recorded with `["component:NWP/loyalty", "component:NWP/checkout"]`).
   Leave `DEC-5` unpublished to `repo:loyalty-service` (finding 3).
4. Show a three-step guide on the setup page: confirm the four proposed decisions, open the conflicting specs (and
   test the workflow validator), and ask the Rovo agent `"Why do we route payments through the gateway?"`.
5. A second click detects `NWP` (`created: false`), duplicates nothing, and offers **Reset** (permanently deleting
   `NWP` with `?enableUndo=false` and invoking `onReset` cleanup to clear seeded Precedent data; Reset is also the
   setup-page recovery path after a partial seed failure).

#### Seeded decisions

| Id    | Statement                                                                                     | Kind           | Scope                                         | Initial status | Notes                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------- |
| DEC-1 | No customer email addresses or phone numbers in application logs.                             | data_policy    | site                                          | proposed       | Rationale: past incident leaked customer emails through debug logs                                       |
| DEC-2 | All public API routes are versioned under /v2.                                                | api_convention | project:NWP                                   | proposed       | Checked by rule against paths under `/` not matching `^/v2/`                                             |
| DEC-3 | Product services call the payments gateway service. No direct Stripe SDK in product services. | tech_choice    | component:NWP/loyalty, component:NWP/checkout | proposed       | Multi-scope recorded via `RecordDecisionInput.scope`; direct Stripe integration caused an outage         |
| DEC-4 | Loyalty points never expire.                                                                  | free_text      | component:NWP/loyalty                         | proposed       | Superseded during demo to `DEC-6` with identical `component:NWP/loyalty` scope (finding 5)               |
| DEC-5 | Fraud velocity thresholds remain restricted to risk operations.                               | free_text      | project:NWP                                   | accepted       | Recorded + confirmed on restricted `NWP-9` (skipped on Jira Free); unpublished to `repo:loyalty-service` |

#### Seeded work items (12 total)

| #   | Work item title                            | Component | Comment / description highlight                                                                                                    | Purpose                                            |
| --- | ------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 1   | Establish customer logging standard        | platform  | Comment: `"We decided: no customer email addresses or phone numbers in application logs."`                                         | Source for `DEC-1`                                 |
| 2   | Public API versioning convention           | platform  | Comment: `"We decided that all public API routes are versioned under /v2."`                                                        | Source for `DEC-2`                                 |
| 3   | Payment gateway integration boundary       | checkout  | Comment: `"Agreed to route payments through the payments gateway service. From now on, no direct Stripe SDK in product services."` | Source for `DEC-3`                                 |
| 4   | Loyalty points expiration policy           | loyalty   | Comment: `"Decision: loyalty points never expire."`                                                                                | Source for `DEC-4`                                 |
| 5   | Loyalty points service                     | loyalty   | Description: `"Update the loyalty points service so unused points expire after 12 months."`                                        | Conflict with `DEC-4` (model judge)                |
| 6   | Add refund endpoint at /api/refunds        | checkout  | Description: `"Expose POST /api/refunds to process partial refunds."` (initial status: To Do / Selected for development)           | Conflict with `DEC-2` (rule, with evidence)        |
| 7   | Log failed logins for debugging            | platform  | Description: `"Log failed login attempts with timestamp and error code (no email or phone)."`                                      | Look-alike for `DEC-1`; must be `ok`               |
| 8   | Evaluate Stripe pricing for 2027           | finance   | Description: `"Compare Stripe SDK transaction fees against current processor rates for 2027."`                                     | Look-alike for `DEC-3`; out of scope; must be `ok` |
| 9   | Risk operations: fraud velocity thresholds | loyalty   | Restricted visibility via Jira issue security level (skipped when unavailable on Jira Free); holds `DEC-5`                         | Restricted-user behaviour (`hiddenCount`)          |
| 10  | Add gateway healthcheck at /v2/health      | platform  | Description: `"Add GET /v2/health returning service status without user payloads."`                                                | Clean baseline item (`ok`)                         |
| 11  | Checkout receipt summary                   | checkout  | Description: `"Render order totals via the payments gateway webhook response."`                                                    | Clean baseline item (`ok`)                         |
| 12  | Document loyalty tier thresholds           | loyalty   | Description: `"Document Silver and Gold point earn multipliers for customer support."`                                             | Clean baseline item (`ok`)                         |

### Video (4:45)

Recorded in English after the 17 Dec fresh-install test on the production deployment, under 5:00, public on
YouTube, with no copyrighted music, cleared third-party trademarks, and narration matching what appears on screen
(finding 9; [DEMO.md](../DEMO.md)).

| Time      | Scene                                                                                                                                                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:25 | Hook: "Your team decided this in March. Your coding agent was never told."                                                                                                                                                                                                                                    |
| 0:25–1:05 | Capture: load the workspace; a comment becomes a proposed decision; an approver confirms `DEC-1`–`DEC-4` (and approves `DEC-3` publication to `repo:loyalty-service`); ledger shows them.                                                                                                                     |
| 1:05–2:00 | Guard and lifecycle: **Loyalty points service** conflicts with `DEC-4`; the product lead supersedes it with a reason and the **same `component:NWP/loyalty` scope** → `DEC-6` (finding 5); history shows why.                                                                                                 |
| 2:00–2:35 | Enforcement: **Add refund endpoint at /api/refunds** is blocked by the configured validator; the pending-check behaviour is shown; the author edits the path to `/v2/refunds`, it rechecks, and the transition succeeds (finding 4).                                                                          |
| 2:35–3:40 | Agents: a **Rovo Studio agent** with the Precedent tools calls `get_decisions`, exports the `AGENTS.md` block (`export_agent_rules`), and its proposed diff adding the Stripe SDK gets an **advisory** conflict with `DEC-3` (`check_proposal`). External clients appear only if verified on a fresh install. |
| 3:40–4:10 | Ask and permissions: a new joiner asks why payments go through the gateway; a restricted user sees `"1 restricted decision applies"` with no leaked `DEC-5` text; look-alikes (`Log failed logins for debugging`, `Evaluate Stripe pricing for 2027`) are not flagged.                                        |
| 4:10–4:45 | Close: measured numbers from the frozen holdout set (precision, recall, case count, false blocks, missed conflicts, inconclusive counts); Runs on Atlassian eligibility; the two bonus entries.                                                                                                               |

### Submission checklist

- [ ] App deployed to `production` (from release tag) and installation share link created (**never** submitted to Marketplace)
- [ ] `llm` module and all required scopes present in `manifest.yml` before generating the share link
- [ ] `app.rovo` metadata defined in `manifest.yml` and a test redeploy verified (before 5 Jan judging window)
- [ ] `forge eligibility` confirms Runs on Atlassian eligibility
- [ ] Daily Forge LLM spend cap configured and funded through 3 Feb 2027
- [ ] Fresh-install test passes on 17 Dec as a non-contributor on a second site; [JUDGE_TESTING.md](../JUDGE_TESTING.md) finalized
- [ ] Public YouTube video (< 5:00, English, no copyrighted music, trademark check passed, narration matches screen)
- [ ] `README.md` updated with frozen holdout evaluation metrics, security/cost review summaries, and honest limits
- [ ] Devpost submission on `codegeist2026.devpost.com` completed by 20 Dec IST (before 22 Dec 12:00 PT deadline): all four teammates added, category _Apps for Software Teams_, project description, technology explanation, testing instructions, installation link, honest limits, and bonus write-ups (_Best app with Atlassian MCP_ lead, _Best Agents_) naming `rovo:mcp`, `rovo:agent`, `action`, and `skills/precedent/SKILL.md`; confirmation email received

## Interfaces

- `seedSampleWorkspace(options?): Promise<SeedResult>` in `src/seed/index.ts`, returning
  `{ projectKey, created, proposedDecisions, acceptedDecisions?, workItemsCreated?, restrictedIssueKey?, skippedRestricted?, warning? }`
  (plus `queuedCaptureJobs?` when capture queuing runs). Supports `ctx`, `recordDecision`, `confirmDecision`,
  `setScopeMappings`, and `enqueueCapture` callbacks cleanly outside `src/core/`.
- `resetSampleWorkspace(options?): Promise<{ projectKey: string; reset: boolean }>` in `src/seed/index.ts`, deleting
  `NWP` permanently (`?enableUndo=false`) and running `options.onReset?.()`.

Confirmed minimum `manifest.yml` scopes for sample workspace seed and reset (verified against Jira Cloud REST API v3 OpenAPI specification):

| Operation                                                                      | Jira REST API endpoint(s)                                                                                              | Minimum classic scope       |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Detect `NWP`, read components, issue types, and security levels                | `GET /rest/api/3/project/{projectIdOrKey}`, `.../components`, `.../securitylevel`, `GET /rest/api/3/issuetype/project` | `read:jira-work`            |
| Create `NWP` project (`leadAccountId` from `context.accountId`) & Reset delete | `POST /rest/api/3/project`, `DELETE /rest/api/3/project/{projectIdOrKey}?enableUndo=false`                             | `manage:jira-configuration` |
| Create components (`loyalty`, `checkout`, `platform`, `finance`)               | `POST /rest/api/3/component`                                                                                           | `manage:jira-project`       |
| Create ~12 work items and 4 decision comments                                  | `POST /rest/api/3/issue`, `POST /rest/api/3/issue/{issueIdOrKey}/comment`                                              | `write:jira-work`           |

- `read:jira-user` is omitted because the invoking admin's `context.accountId` supplies `leadAccountId` for `POST /rest/api/3/project`.
- `storage:app` (already in `manifest.yml`) stores Precedent scope mappings (`config:scopes` via `setScopeMappings`), decisions, and evidence.

## Acceptance criteria

1. One click on a fresh site creates `NWP` with components, 12 work items (11 when Jira issue security is unavailable,
   with `skippedRestricted: true`), default `config:scopes` mappings via callback, 4 proposed decisions (`DEC-1`–`DEC-4`),
   and 1 restricted accepted decision (`DEC-5` when security levels exist); a second click duplicates nothing (`created: false`).
2. Reset permanently deletes the seeded `NWP` project (`?enableUndo=false`) and runs `onReset` cleanup so a fresh seed
   succeeds afterwards.
3. After confirmation of `DEC-1`–`DEC-4`, the two conflicting work items report conflicts with quotes/evidence, the
   two look-alikes report `ok`, and a restricted user sees `hiddenCount > 0` without any leaked `DEC-5` text.
4. The fresh-install script in [JUDGE_TESTING.md](../JUDGE_TESTING.md) passes as a non-contributor on a second site.
5. Every scene in the 4:45 video is reproducible from [JUDGE_TESTING.md](../JUDGE_TESTING.md), and the narration
   matches what is shown.

## Out of scope

Bootstrap import (S3).

## Open questions

- Does showing a third-party coding tool on screen conflict with the trademark rule? Ask on the Devpost forum
  (@hoursgotviral-dev, 10 Dec).
