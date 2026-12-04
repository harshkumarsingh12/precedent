# Judge testing instructions

Follow these steps on a fresh Jira Cloud demo site with **Rovo** enabled. You do not need contributor access to the
repository or Forge developer space.

- **Installation link:** `[TBD — production Forge share link added at submission]`
- **Estimated time:** ~12 minutes

---

## 1. Install and verify setup (~3 minutes)

1. Open the production installation link above and select your Jira site.
2. Review and approve the requested scopes (`read:jira-work`, `write:jira-work`, `manage:jira-project`,
   `manage:jira-configuration`, `storage:app`) and the Forge LLM (`claude`) consent notice.
3. Wait for installation to finish.
4. In Jira, open **Apps → Manage apps → Precedent setup** (or **Jira settings → Apps → Precedent setup**).
5. Confirm every health check is green (Rovo available, Jira permissions active, Forge storage and LLM reachable). If
   any item is red, follow the remediation note displayed next to it.

## 2. Load the Northwind Payments sample workspace (~1 minute)

1. On **Precedent setup**, click **Load sample workspace**.
2. Wait a few seconds for seeding to finish. Precedent idempotently creates the company-managed software project
   **Northwind Payments** (key **`NWP`**) with components `loyalty`, `checkout`, `platform`, and `finance`, 12 work
   items, 4 proposed decisions (`DEC-1`–`DEC-4`), and 1 restricted work item holding `DEC-5`.
3. Follow the on-screen three-step guide (or open **Projects / Spaces → Northwind Payments**).

## 3. Confirm the four proposed decisions (~2 minutes)

1. Open the seeded decision-source work items in `NWP`:
   - **Establish customer logging standard** (`DEC-1`)
   - **Public API versioning convention** (`DEC-2`)
   - **Payment gateway integration boundary** (`DEC-3`)
   - **Loyalty points expiration policy** (`DEC-4`)
2. Under each work item title, click the apps button (hexagon icon) → **Precedent** to open the issue panel.
3. Click **Confirm** on each proposed decision (`DEC-1`–`DEC-4`).
4. Open **Apps → Decision ledger** in the top Jira navigation bar to verify all four appear as **Accepted** with
   their owners, scopes, and status badges.

## 4. Inspect conflicts, supersession, and look-alikes (~2 minutes)

1. Open **Loyalty points service** (`NWP`):
   - The right-hand **Precedent** badge shows **1 conflict**.
   - The **Precedent** panel shows a conflict card quoting **`DEC-4`** (`"Loyalty points never expire."`) beside the
     work item text (`"points expire after 12 months"`), checked by the model judge with a confidence score.
   - _(Optional)_ Click **Supersede**, enter an updated policy and reason (keeping the same `NWP / loyalty component`
     scope), submit, and confirm **Decision ledger** records `DEC-4 → DEC-6` with full history.
2. Open **Log failed logins for debugging** and **Evaluate Stripe pricing for 2027**:
   - Confirm both show **Clear** (`ok`): clean logging without personal data and out-of-scope `finance` work do not
     raise false conflicts.

## 5. Configure and test the Jira workflow validator (~3 minutes)

The workflow validator enforces decisions on guarded transitions (one-time Jira admin setup; also linked from
**Precedent setup**):

1. Open **Add refund endpoint at /api/refunds** in `NWP` and verify the **Precedent** panel shows a rule conflict
   with **`DEC-2`** (`"All public API routes are versioned under /v2."`) and matched passage `/api/refunds`.
2. Add the validator to `NWP`'s workflow:
   1. Go to `NWP` **Project / Space settings → Workflows** and click **Edit** on the active workflow.
   2. Choose a transition to guard (for example **To Do → In Progress**, or add a **Ready for agent** status and edit
      **To Do → Ready for agent**).
   3. Open **Validators → Add validator → No unresolved decision conflicts** (`Precedent`).
   4. Click **Update workflow** / **Publish**.
3. Return to **Add refund endpoint at /api/refunds** and attempt the guarded transition:
   - **Expected:** Jira blocks the transition with a message citing `DEC-2` (or a restricted-count message for users
     without source access).
4. Click **Follow** on the conflict card:
   - Note that **Follow** opens the editor and keeps the conflict open; retrying the transition before fixing the
     text **still blocks**.
5. Edit the description to replace `/api/refunds` with `/v2/refunds` and save.
6. Wait a few seconds for Precedent to recheck (`Checking` → `Clear`), then retry the transition:
   - **Expected:** the transition succeeds.

## 6. Ask the Precedent Rovo agent (~1 minute)

1. Click **Ask Rovo** in the top bar and select **Precedent** from the agent picker.
2. Click the starter (or send): `"Why do we route payments through the gateway?"`
3. **Expected:** Precedent calls its decision actions and answers with `DEC-3`, its owner, decision date, and source
   link.

## 7. Call Precedent MCP tools from Rovo Studio (~2 minutes)

1. Open **Rovo Studio** and create a new agent (for example `NWP Coding Agent`).
2. Add the **Precedent** MCP tools (`get_decisions`, `check_proposal`, `record_decision`, `export_agent_rules`).
3. Ask the agent: `"Call get_decisions for scope NWP and summarize the team's accepted rules."`
4. **Expected:** The agent invokes `get_decisions` via `rovo:mcp` and returns the accepted `NWP` rules.
5. _(Optional export & advisory check)_: On **Decision ledger**, click **Publish to repository** on `DEC-3` for
   `loyalty-service`, then ask the Rovo Studio agent to call `export_agent_rules` (`scope: repo:loyalty-service`,
   `format: agents_md`) and `check_proposal` on a diff adding `"stripe"` (returns an **advisory** conflict).

---

## Optional: external MCP client

A site/org admin can enable external MCP access under **Apps → Sites → <your-site> → Connected apps**, then connect
an OAuth 2.1 MCP client to:

`https://mcp.atlassian.com/forge/f1c4358e-23a0-4cee-bd37-d478e27536d5`

## Honest limits

- The Jira workflow validator requires a one-time Jira admin workflow edit on a company-managed project (shown step
  by step in Section 5 and on **Precedent setup**).
- `check_proposal` calls from Rovo Studio or coding agents are **advisory** (`advisory: true`); hard enforcement
  happens on configured Jira workflow transitions.
- External MCP clients require explicit admin enablement under Connected apps.
- If a Jira site does not support custom issue security schemes (such as some Jira Free plans), Precedent skips
  issue-level security scheme attachment during sample workspace seeding.
