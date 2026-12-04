# Demo and video

The script lives in [spec 0010](specs/0010-sample-workspace-and-demo.md). This file records the production demo
script, the recording checklist, and the measured numbers shown in the video. Owner: Sikruti
([@hoursgotviral-dev](https://github.com/hoursgotviral-dev)).

- **YouTube URL (public):** `[TBD — add public YouTube link after the 17 Dec fresh-install test and production recording]`
- **Target runtime:** 4:45 (hard cap: under 5:00)
- **Target environment:** `production` deployment installed via share link on a clean Jira demo site with Rovo

## Production demo script (4:45)

| Time      | Scene                | On screen                                                                                                                                                                                                                                       | Narration & guardrails (finding 9)                                                                                                     |
| --------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:25 | Hook                 | Show a coding agent misreading an old Jira ticket without context, then introduce Precedent.                                                                                                                                                    | `"Your team decided this in March. Your coding agent was never told."`                                                                 |
| 0:25–1:05 | Capture & confirm    | On **Precedent setup**, click **Load sample workspace** (`Northwind Payments`, `NWP`). Open a seeded decision comment, confirm `DEC-1`–`DEC-4`, and open **Decision ledger** (approve `DEC-3` publication to `loyalty-service`, finding 3).     | Show that comments propose decisions and an approver confirms them before enforcement.                                                 |
| 1:05–2:00 | Guard & lifecycle    | Open **Loyalty points service**, show the **Conflict** card quoting `DEC-4` (`"Loyalty points never expire."`). Click **Supersede** with reason and identical `NWP / loyalty component` scope → `DEC-6`; show history in **Decision ledger**.   | Explain Finding 5: superseding keeps identical scope and preserves full history.                                                       |
| 2:00–2:35 | Enforcement          | Open **Add refund endpoint at /api/refunds** (`DEC-2` rule conflict with matched `/api/refunds` evidence). Try transition: blocked by `No unresolved decision conflicts`. Click **Follow**, fix path to `/v2/refunds`, recheck, transition OK.  | Explain Finding 4 & Finding 9: Follow opens the editor; only editing and passing a fresh check unblocks the configured Jira validator. |
| 2:35–3:40 | Agents (Rovo Studio) | Open a **Rovo Studio agent** with Precedent tools (`rovo:mcp`). Call `get_decisions` (`NWP`), `export_agent_rules` (`repo:loyalty-service`, `agents_md` markers), and `check_proposal` on a diff adding `"stripe"` → `advisory: true` conflict. | State clearly that agent diff checks are **advisory**; external MCP clients appear only if verified on a fresh install.                |
| 3:40–4:10 | Ask & permissions    | In **Ask Rovo → Precedent**, ask `"Why do we route payments through the gateway?"` (cites `DEC-3`). As a restricted user, show `"1 restricted decision applies"` (no `DEC-5` text). Open both look-alike items showing **Clear**.               | Highlight Finding 3 (no leaked restricted text) and precision on look-alikes (`finance` scope + clean logging).                        |
| 4:10–4:45 | Close & numbers      | Show measured holdout metrics (`eval/run.ts --set holdout`), Runs on Atlassian eligibility, category (_Apps for Software Teams_), and bonus entries (_Best app with Atlassian MCP_, _Best Agents_).                                             | Report exact case counts and counts of false blocks, missed conflicts, and inconclusive results (finding 8).                           |

## Recording checklist

### Script & compliance readiness (verified)

- [x] Script runtime fits under 5:00 (`4:45` across 7 scenes, 15s buffer)
- [x] Script covers Finding 4 (Follow + edit + recheck), Finding 5 (identical-scope supersede `DEC-4 → DEC-6`), and Finding 9 (Rovo Studio agent primary path; agent checks labelled advisory)
- [x] Language set to English; narration matches every UI state shown on screen

### Production capture & submission (complete after M4 fresh-install test on 17 Dec)

- [ ] Recorded after the fresh-install test (17 Dec), on the `production` deployment via share link
- [ ] Public YouTube video uploaded (`< 5:00`, English) and URL added above
- [ ] No copyrighted music; third-party trademark check cleared against Codegeist 2026 rules
- [ ] Final narration verified word-for-word against recorded screen capture (finding 9)
- [ ] Measured holdout precision, recall, case count, false blocks, missed conflicts, and inconclusive results filled below from `bun run eval -- --set holdout`

## Measured evaluation numbers (frozen holdout set)

> Populate after the M3/M4 frozen holdout run (`eval/fixtures/holdout.sha256` sealed).

| Metric               | Rule checkers | Model judge | Combined / notes |
| -------------------- | ------------- | ----------- | ---------------- |
| Holdout case count   | TBD           | TBD         | Target: 46 cases |
| Precision            | TBD           | TBD         |                  |
| Recall               | TBD           | TBD         |                  |
| False blocks         | TBD           | TBD         |                  |
| Missed conflicts     | TBD           | TBD         |                  |
| Inconclusive results | TBD           | TBD         |                  |
