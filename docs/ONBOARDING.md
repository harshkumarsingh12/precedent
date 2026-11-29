# Onboarding: teammate setup guide

For **Sristee, Sikruti and Sumedha**. Follow it top to bottom, in order. It assumes you have **nothing** set up yet:
no Atlassian account, no tools. It works on **macOS, Windows and Linux**: Part 2 has a section for each, and
everything else is the same on all three. It takes about 45–60 minutes, most of it waiting for downloads and the
demo site.

When you finish you will have:

- the repository on your machine, with every check passing;
- your own Atlassian account, logged in to the Forge CLI;
- your own Jira demo site with Rovo;
- your own copy of the Precedent app running on that site, showing the Precedent panel on a work item.

If a step fails, check **Troubleshooting** at the end first, then post in the team chat **within 30 minutes** with
the command you ran and the full error.

---

## What we're building, in one minute

**Precedent** is our Codegeist 2026 entry (category _Apps for Software Teams_). It is an Atlassian **Forge** app
that records decisions a team has made ("all public APIs live under /v2"), checks new Jira work items and coding-
agent plans against them, and blocks a Jira transition while a work item contradicts a decision.

| Date (IST)     | Milestone                                                        |
| -------------- | ---------------------------------------------------------------- |
| 29 Nov         | **M0 Foundations**: everyone set up (this guide), specs reviewed |
| 30 Nov – 2 Dec | **M1 Spike** go/no-go                                            |
| 9 Dec          | **M2 Core loop**                                                 |
| 14 Dec         | **M3 Feature freeze** (no new features after this)               |
| 17 Dec         | **M4 Fresh-install test**                                        |
| 20 Dec         | **M5 Submission**                                                |

Read these in the repo after setup: `docs/PROJECT.md` (the arbiter), `CONTRIBUTING.md` (how we work), and the
specs in `docs/specs/` that name you as owner.

---

## Part 1: Accounts

### 1.1 GitHub: accept the repository invite

1. Check the email for your GitHub account (or open <https://github.com/notifications>). There is an invitation
   to **harshkumarsingh12/precedent**.
2. Open <https://github.com/harshkumarsingh12/precedent/invitations> and click **Accept invitation**.
3. You now have **write** access. `main` is protected: you can't push to it, everything goes through a pull
   request (Part 6).

### 1.2 Atlassian account (new)

1. Go to <https://id.atlassian.com/signup>.
2. Sign up with the email you'll use for the hackathon. Verify the email.
3. Set your display name to your real name (it shows up as the owner of decisions in the demo).

### 1.3 Atlassian API token (for the Forge CLI)

1. Go to <https://id.atlassian.com/manage/api-tokens> (the CLI also links to
   <https://go.atlassian.com/forge-cli-api-token>).
2. Click **Create API token**. Name it `forge-cli`. Set the expiry to the maximum allowed so it outlives judging
   (judging ends 3 Feb 2027).
3. **Copy the token now.** It is shown only once. Keep it in your password manager.
4. **Never** paste it into the team chat, a file in the repo, an issue, or an AI tool. You only ever paste it into
   `forge login`.

### 1.4 Tell Harsh your Atlassian email

Send Harsh (privately) the email of your new Atlassian account. He adds you to the **Precedent** Developer Space
in the Forge developer console. Watch for an invite email from Atlassian and **accept it**. You need this before
Part 4.

---

## Part 2: Tools

Pick the section for **your** computer: **2A macOS**, **2B Windows** or **2C Linux**. Do only that one, then go to
**2D Check everything**. From Part 3 on, the commands are the same on every system.

General rules:

- Type or paste **one command at a time** and press Enter after each.
- Don't copy trailing commas, and don't paste comments (text starting with `#`) at the prompt.
- After installing something, if the next command says "not found", **close the terminal window and open a new
  one**. New installs are only picked up by new windows.

### What you are installing

| Tool              | Version      | Why                                                         |
| ----------------- | ------------ | ----------------------------------------------------------- |
| Git               | any recent   | Version control                                             |
| GitHub CLI (`gh`) | any recent   | Clone, sign in, open pull requests                          |
| Node.js           | **22**       | Forge runs on Node 22; the Forge CLI supports only 22 or 24 |
| Bun               | 1.4 or newer | Our package manager and script runner                       |
| Forge CLI         | 16 or newer  | Log in, deploy, install, logs                               |

---

### 2A macOS

Use the **Terminal** app.

**1. Homebrew** (package manager). Check:

```bash
brew --version
```

If it says `command not found`, install it from <https://brew.sh> (copy the one-line installer from that page),
then run the two "Next steps" lines it prints, then open a new Terminal window.

**2. Git and GitHub CLI**

```bash
brew install git gh
```

**3. Node.js 22**

```bash
brew install node@22
```

Homebrew doesn't put it on your PATH automatically. Run these lines **one at a time**:

```bash
echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
node -v
```

`node -v` must print **v22.x**.

> **Intel Mac** (older, non-M1/M2/M3): use `/usr/local/opt/node@22/bin` instead of `/opt/homebrew/opt/node@22/bin`.
> If `node` crashes afterwards with a `libsimdjson` error, run `brew reinstall node`.

**4. Bun**

```bash
curl -fsSL https://bun.sh/install | bash
source ~/.zshrc
```

**5. Forge CLI**

```bash
npm install -g @forge/cli
```

Go to **2D**.

---

### 2B Windows (10 or 11)

Use **PowerShell** (Start menu → type _PowerShell_ → **Windows PowerShell**, or **Terminal** on Windows 11). Run it
as your normal user, **not** "Run as administrator", unless a step says so.

**1. Check `winget`** (the Windows package manager, built in on Windows 10 21H1+ and Windows 11):

```powershell
winget --version
```

If it isn't found, install **App Installer** from the Microsoft Store, then open a new PowerShell window.

**2. Git and GitHub CLI**

```powershell
winget install --id Git.Git -e --source winget
winget install --id GitHub.cli -e --source winget
```

Accept the prompts. **Close PowerShell and open a new window.**

**3. Node.js 22**, through **nvm for Windows**, so you get exactly version 22:

```powershell
winget install --id CoreyButler.NVMforWindows -e --source winget
```

**Close PowerShell and open a new window**, then:

```powershell
nvm install 22
nvm use 22
node -v
```

`node -v` must print **v22.x**.

> If `nvm use 22` says "access denied" or "exit status 1", open PowerShell **as administrator** just for that
> one command (`nvm use 22`), then go back to a normal window.
> If you already had Node installed from nodejs.org, uninstall it first (Settings → Apps → Node.js → Uninstall),
> or `nvm` can't switch versions.

**4. Allow npm-installed commands to run.** Windows blocks the small scripts that start `forge` by default.
Run once:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

Answer **Y**.

**5. Bun**

```powershell
powershell -c "irm bun.sh/install.ps1 | iex"
```

**Close PowerShell and open a new window.**

**6. Forge CLI**

```powershell
npm install -g @forge/cli
```

**7. Line endings** (keeps files as the repo expects them):

```powershell
git config --global core.autocrlf false
```

Go to **2D**.

> In Part 3 onward, `cd ~` works in PowerShell too, and every command is the same. Where the guide shows
> `~/precedent`, that is `C:\Users\<you>\precedent`.

---

### 2C Linux (Ubuntu / Debian)

Use your terminal.

**1. Git and curl**

```bash
sudo apt update
sudo apt install -y git curl unzip
```

**2. GitHub CLI**: follow <https://github.com/cli/cli/blob/trunk/docs/install_linux.md> (the "Debian, Ubuntu"
section), then check `gh --version`.

**3. Node.js 22** through nvm:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install 22
nvm alias default 22
node -v
```

**4. Bun**

```bash
curl -fsSL https://bun.sh/install | bash
source ~/.bashrc
```

**5. Forge CLI**

```bash
npm install -g @forge/cli
```

Go to **2D**.

---

### 2D Check everything (all systems)

Run each line. Every one must print a version, not an error:

```bash
git --version
gh --version
node -v
npm -v
bun --version
forge --version
```

- `node -v` → **v22.x**
- `bun --version` → **1.4** or newer
- `forge --version` → **16** or newer

### 2E Your Git identity and GitHub login (all systems)

Commits must be authored by **you**. Use the email on your GitHub account, or your GitHub _noreply_ address from
<https://github.com/settings/emails>:

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

Sign in to GitHub:

```bash
gh auth login
```

Choose: **GitHub.com** → **HTTPS** → **Yes** (authenticate Git with your GitHub credentials) → **Login with a web
browser**. Copy the one-time code, press Enter, paste it in the browser, approve.

Check:

```bash
gh auth status
```

---

## Part 3: The repository

### 3.1 Clone and install

```bash
cd ~
gh repo clone harshkumarsingh12/precedent
cd precedent
bun install
```

### 3.2 Run the checks

```bash
bun run lint
bun run typecheck
bun run test
bun run manifest:check
```

All four must pass. `bun run test` reports something like **6 passed | 19 expected fail**. That is correct:
the "expected fail" entries are the **ledger** of acceptance criteria nobody has built yet (Part 6.3).

See the burndown table by owner and milestone:

```bash
bun run test:ci
bun run ledger
```

Find the rows with your GitHub handle. Those are your acceptance criteria.

### 3.3 (Optional) Editor

Use VS Code or any editor with TypeScript support. Format on save with Prettier if your editor supports it.
CI checks formatting with `bun run format:check`.

---

## Part 4: Forge and your own demo site

### 4.1 Log in to Forge

```bash
forge login
```

- **Email:** your Atlassian account email.
- **API token:** paste the token from 1.3 (the input is hidden; press Enter after pasting).

You should see `✔ Logged in as <Your Name>`. Check:

```bash
forge whoami
forge developer-spaces list
```

`developer-spaces list` must show **Precedent**. If it doesn't, you haven't accepted the Developer Space invite yet
(1.4), so ask Harsh.

### 4.2 Provision your demo site

A **demo site** is a free Jira site with **Rovo** enabled. Judges use the same kind of site, so we develop on it.
Free developer sites can lack Rovo, so don't use one.

```bash
forge site provision
```

This can take 5–15 minutes and may say it continues in the background. That's fine. When it's ready, run the same
command again; it prints your site:

```text
│ Site name      │ Site URL                             │ Status │ Expires    │
│ one-atlas-xxxx │ https://one-atlas-xxxx.atlassian.net │ active │ 2027-02-25 │
```

Write down your **site name**. You can't choose it; Atlassian generates it. It's only for you.

Open the site URL in your browser and check that **Ask Rovo** appears in the top bar.

### 4.3 Create your own Forge environment

The app has three built-in environments, and each has one job:

| Environment                     | Installed on                              | Who deploys it                        | What it shows                              |
| ------------------------------- | ----------------------------------------- | ------------------------------------- | ------------------------------------------ |
| `development`                   | **Harsh's site (the team's shared site)** | **CI only**, on every merge to `main` | What is merged. Use it to review and demo. |
| `<you>-dev` (you create it now) | **Your own site**                         | **You**, whenever you want            | Your unmerged work in progress             |
| `production`                    | Judges' sites, from the install link      | Harsh, from a `v*` tag (M4)           | The submitted app                          |

**Never run `forge deploy -e development` by hand.** It would replace the merged build on the shared site with
whatever is on your machine, and the next merge would silently replace it again. If you want to see something on
the shared site, merge it.

An app can be installed only **once per site**, so the shared site can't also run your environment. That's why
you develop on your own demo site.

From the repo folder (`~/precedent`), use **your** name:

```bash
forge environments create -e sristee-dev
```

(Sikruti: `sikruti-dev`. Sumedha: `sumedha-dev`.)

Make it your default, so plain `forge` commands use it:

```bash
forge settings set default-environment sristee-dev
forge settings list
```

`default-environment` must show your environment.

### 4.4 Deploy and install on your site

Still in `~/precedent`:

```bash
forge deploy -e sristee-dev
```

Wait for `✔ Deployed`. Then install it on **your** site (replace the site name with yours, **no** `https://`):

```bash
forge install --site one-atlas-xxxx.atlassian.net --product jira -e sristee-dev
```

Answer **Yes** to the scopes, and **Yes** to the warning about installing a development app on a production site
(that warning is normal for demo sites).

> Every `forge` command must run **inside `~/precedent`** (the folder with `manifest.yml`). Otherwise you get
> "make sure you're in the top-level directory of your app".

### 4.5 Create the test space in Jira

On your site:

1. **Spaces → Create space → Software development → Kanban**.
2. **Name:** `Precedent`. **Key:** `PREC`.
3. **How your space is managed:** **Company-managed** (the workflow validator needs it).
4. **Share settings with an existing space?** **No**.
5. **Statuses:** add **Ready for agent** between _Selected for development_ and _In Progress_, giving
   Backlog → Selected for development → **Ready for agent** → In Progress → Done.
6. **Add agents to your workflow:** **I'll do this later** (leave every agent off; they'd act on our test items and
   use credits).
7. **Invite team:** **I'll do this later** (the pre-filled names are bots).
8. **Connect your work:** connect nothing. Click **Done**.

### 4.6 Check the app works

1. On the PREC board, create a **Task** called `Hello Precedent` (pick _Task_ in the type menu; quick-create may
   default to _Epic_).
2. Open it in full view.
3. Under the title, click the hexagon (apps) button → **Precedent**. The panel must say:
   **"Precedent: no decisions apply to this work item yet."**
4. In the right-hand sidebar, expand **Precedent** (with your environment tag). It must say **Clear**.
5. In **Agent sessions → Start work**, **Precedent** appears in the agent list. **Don't start a session yet**:
   its actions are stubs and will error until we build them.

Post a screenshot of steps 3 and 4 in the team chat. **That completes your M0 setup.**

---

## Part 5: The daily loop

```bash
cd ~/precedent
git switch main && git pull
bun install
```

While coding Forge functions, keep a tunnel running so **your** site calls your local code without a redeploy.
Your default environment is your own (4.3), so plain `forge tunnel` uses it:

```bash
forge tunnel
```

When you stop the tunnel (Ctrl+C), your site goes back to the last version you deployed.

When you change `manifest.yml` (new modules or scopes), redeploy and upgrade the install:

```bash
forge deploy -e sristee-dev
forge install --upgrade --site one-atlas-xxxx.atlassian.net --product jira -e sristee-dev
```

### The shared site

Harsh's site runs the `development` build, and **CI** updates it on every merge to `main`. Use it to see merged
work together, review a teammate's feature after merge, and rehearse the demo. Ask Harsh to invite your Atlassian
email to it (Settings → User management) if you need access.

| I want to…                              | Do this                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Try my unmerged change in Jira          | `forge tunnel` (or `forge deploy -e <you>-dev`) on **my** site                                                                        |
| See my change on the shared site        | Merge the PR. CI deploys `development` in about 2 minutes (Actions → **deploy**).                                                     |
| Debug the shared site live (Harsh only) | `forge tunnel -e development`. While it runs, the shared site calls Harsh's local code, so tell the team first and stop it when done. |
| Check whether a merge deployed          | GitHub → **Actions → deploy**, latest run on `main`: the log ends with "Deployed Precedent to the development environment".           |

Logs:

```bash
forge logs -e sristee-dev --since 15m
```

---

## Part 6: How we work

The full rules are in `CONTRIBUTING.md`. Read it once. The essentials:

### 6.1 Branch, PR, merge

```bash
git switch main && git pull
git switch -c feat/short-description
```

Branch prefixes: `feat/` `fix/` `docs/` `chore/` `test/` `refactor/` `ci/`.

Commit, push, open a PR:

```bash
git add -A
git commit -m "feat(rules): flag new routes outside /v2"
git push -u origin HEAD
gh pr create --fill
```

Rules:

- **PR title is a Conventional Commit**: `type(scope): lowercase subject, no trailing period`. CI (`hygiene`)
  fails otherwise.
- **Fill the PR template.** Put `Closes #<issue>` in it.
- **CI must be green** (`ci` and `hygiene`), the branch up to date with `main`, and **one approval** from a
  teammate. Then the **author merges** (squash).
- **One PR, one concern.**
- **No AI attribution in commits**: no `Co-Authored-By: Claude/Copilot/...` and no "Generated with ..." lines.
  Commits are authored by you. CI rejects them.
- Never commit secrets, `.env` files or your API token. `gitleaks` scans every PR.

### 6.2 Spec first

Behaviour other people depend on starts as a spec in `docs/specs/`. The ten specs (0001–0010) are **Proposed**.
For **M0 (29 Nov)**:

1. Read the specs where you are owner or reviewer (see `docs/specs/README.md`).
2. Comment on the spec PR or open one with your changes.
3. When the reviewers agree, change the status to **Accepted** in a PR.

Changing `src/core/contract.ts` or `manifest.yml` needs a `docs/specs/NNNN` link in the PR description (CI checks
it).

### 6.3 The ledger: acceptance criteria as tests

Every unbuilt acceptance criterion is a test in `test/*.test.ts` wrapped in `ledger("M2", "your-handle", ...)`.
It passes today because the feature doesn't exist. When you build the feature, that test goes **red**. In the same
PR, change `ledger(...)` to a plain `test(...)` (drop the milestone and handle). You can't claim "done" until the
test agrees.

### 6.4 Your area

| Person  | GitHub             | Owns (suggested; Harsh confirms by assigning issues)                            |
| ------- | ------------------ | ------------------------------------------------------------------------------- |
| Harsh   | @harshkumarsingh12 | Manifest, triggers/queues, core service, Rovo + MCP actions, all UI, CI/CD      |
| Sristee | @srshriv           | Permissions, workflow validator, negative tests, fresh-install test             |
| Sikruti | @hoursgotviral-dev | Sample workspace, agent-rules export + SKILL.md, judge docs, video, Devpost     |
| Sumedha | @sumedhag28        | Capture, prompts, rule checkers, model judge, evaluation set, Rovo agent prompt |

Your issues: <https://github.com/harshkumarsingh12/precedent/issues/assigned/@me>.

---

## Part 7: Setup checklist

Tick each one and tell the team chat when all are done.

- [ ] Accepted the GitHub invite to `harshkumarsingh12/precedent`
- [ ] Atlassian account created; API token created and stored safely
- [ ] Sent Harsh your Atlassian email; accepted the Developer Space invite
- [ ] Followed **2A, 2B or 2C** for my system; every command in **2D** prints a version (`node -v` → v22)
- [ ] Git name and email set to mine; `gh auth status` shows I'm logged in
- [ ] Repo cloned; `bun run lint`, `typecheck`, `test`, `manifest:check` all pass
- [ ] `forge whoami` and `forge developer-spaces list` show you and **Precedent**
- [ ] Demo site provisioned; **Ask Rovo** visible
- [ ] Personal environment created and set as default (I never deploy `development` by hand)
- [ ] App deployed to your environment and installed on your site
- [ ] PREC space created (company-managed, with _Ready for agent_)
- [ ] Panel shows "no decisions apply…" and the sidebar badge shows **Clear**
- [ ] Read `docs/PROJECT.md`, `CONTRIBUTING.md`, and your specs

---

## Troubleshooting

| Symptom                                                                                     | Fix                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm error enoent … @forge/cli,/package.json`                                               | A trailing comma was copied. Run `npm install -g @forge/cli` with nothing after it.                                                                                                                  |
| `export: not valid in this context` (macOS)                                                 | A comment was pasted after the command. Type the command alone, without `# ...`.                                                                                                                     |
| `command not found: forge` (macOS/Linux)                                                    | `npm install -g @forge/cli` never ran, or Node 22 isn't first in PATH. Run `source ~/.zshrc`, check `node -v`, then reinstall the CLI.                                                               |
| `node -v` prints v20/v26, not v22                                                           | **macOS:** the PATH line isn't in `~/.zshrc`; run `grep node@22 ~/.zshrc`, and if it's empty redo 2A step 3, then open a new Terminal. **Windows:** `nvm use 22`. **Linux:** `nvm alias default 22`. |
| `dyld: Library not loaded: …libsimdjson…` when running `node`                               | Installing node@22 upgraded a shared library that your other Node needs. Run `brew reinstall node`.                                                                                                  |
| "Forge CLI supports Node.js 22.x or 24.x" warning                                           | You're on another Node version. Fix PATH as above.                                                                                                                                                   |
| `forge login` fails                                                                         | Use the API token from 1.3 and the same email as the Atlassian account. Create a new token if unsure.                                                                                                |
| `forge developer-spaces list`: "not a member of a Developer Space"                          | Accept the invite from 1.4, or ask Harsh to resend it.                                                                                                                                               |
| "make sure you're in the top-level directory of your app"                                   | Run `cd ~/precedent` first.                                                                                                                                                                          |
| `forge install` says the app is already installed on the site                               | You're pointing at the shared site, which already runs `development`. Install your environment on **your own** site from `forge site provision`.                                                     |
| `forge install` fails for `precedent.atlassian.net`                                         | That isn't your site. Use the exact site name from `forge site provision`.                                                                                                                           |
| Provisioning "timed out"                                                                    | It keeps running in the background. Wait 10 minutes and run `forge site provision` again to see the site.                                                                                            |
| Panel or badge doesn't appear                                                               | Check you installed with `-e <your-env>` on the right site and opened a work item in **PREC**. Then `forge logs -e <your-env> --since 15m` and post the output.                                      |
| `bun install` warns "Blocked 1 postinstall"                                                 | Expected. Don't run `bun pm trust`.                                                                                                                                                                  |
| **Windows:** `forge : File …forge.ps1 cannot be loaded because running scripts is disabled` | Run `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`, answer Y, open a new PowerShell window.                                                                                  |
| **Windows:** `node`, `gh`, `bun` or `forge` "is not recognized" right after installing      | Close **every** PowerShell window and open a new one. If still missing, sign out of Windows and back in.                                                                                             |
| **Windows:** `nvm use 22` → "exit status 1" / access denied                                 | Run `nvm use 22` once in PowerShell **as administrator**. Uninstall any Node from nodejs.org first.                                                                                                  |
| **Windows:** `bun run format:check` fails on files you didn't change                        | Line endings. Run `git config --global core.autocrlf false`, then `git rm -r --cached . -q` and `git reset --hard` in the repo (this discards uncommitted changes).                                  |
| **Windows:** `forge tunnel` errors                                                          | Run it from PowerShell (not Git Bash). If it mentions Docker, update the CLI: `npm install -g @forge/cli@latest`.                                                                                    |
| **Linux:** `npm install -g` permission denied                                               | You're using the system Node. Use the nvm Node from 2C (`nvm use 22`) and install again, without `sudo`.                                                                                             |
| PR check `hygiene` fails                                                                    | Fix the PR title (`type(scope): lowercase subject`, no period), add the spec link if you touched the contract or manifest, or remove an AI co-author trailer.                                        |

---

**Questions?** Ask in the team chat. A blocked person is the most expensive thing in a seventeen-day build.
