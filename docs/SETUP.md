# Setup

New to the project? Follow [ONBOARDING.md](ONBOARDING.md) from the top. It goes from no accounts to the app
running on your own demo site, on macOS, Windows or Linux. This page is the short reference.

## Tools

| Tool      | Version                  | Why                                                |
| --------- | ------------------------ | -------------------------------------------------- |
| Node.js   | 22 (`.nvmrc`)            | Forge runtime and CLI (the CLI supports 22 and 24) |
| Bun       | 1.4.x (`packageManager`) | Package manager and script runner                  |
| Forge CLI | 16+                      | `npm install -g @forge/cli`                        |

```bash
bun install
bun run lint && bun run typecheck && bun run test && bun run manifest:check
```

`bunfig.toml` sets the hoisted linker, so `node_modules` is a flat tree the Forge bundler reads without
surprises.

## Environments

An app can be installed only once per site, so each environment has one site and one job.

| Environment   | Installed on                         | Deployed by                        | Shows                        |
| ------------- | ------------------------------------ | ---------------------------------- | ---------------------------- |
| `development` | The shared site (Harsh's demo site)  | **CI only**, every merge to `main` | What is merged; review, demo |
| `<name>-dev`  | That person's own demo site          | That person, any time              | Unmerged work in progress    |
| `production`  | Judges' sites, from the install link | CI, from a `v*` tag (M4)           | The submitted app            |

**Never run `forge deploy -e development` by hand.** It replaces the merged build on the shared site until the
next merge silently replaces it again. To see something on the shared site, merge it.

Once per person:

```bash
forge login
forge site provision
forge environments create -e <name>-dev
forge settings set default-environment <name>-dev
forge deploy -e <name>-dev
forge install --site <your-site>.atlassian.net --product jira -e <name>-dev
```

## Forge, once for the team (Harsh)

1. ✅ 28 Nov: app registered in the _Precedent_ Developer Space; its id is in `manifest.yml`. `forge register`
   reformats the whole manifest, so keep only the id change.
2. ✅ 28 Nov: `FORGE_EMAIL` and `FORGE_API_TOKEN` (the app owner's) are secrets of the GitHub Environment `forge`,
   which only `main` and `v*` tags may use; there are no repo-level secrets. Teammates never need this token.
3. ✅ 28 Nov: `development` installed on the shared site, space PREC (company-managed, with a _Ready for agent_
   status).
4. Add each teammate to the Developer Space (developer console → Developer spaces → Precedent → Members) and,
   if they need the shared site, invite them to it (site Settings → User management).

## Daily loop

```bash
git switch main && git pull && bun install
forge tunnel                                  # your site calls your local code; Ctrl+C to stop
forge logs -e <name>-dev --since 15m
```

After changing `manifest.yml` (modules or scopes):

```bash
forge deploy -e <name>-dev
forge install --upgrade --site <your-site>.atlassian.net --product jira -e <name>-dev
```

Did a merge deploy? GitHub → Actions → **deploy**, latest run on `main`; the log ends with "Deployed Precedent to
the development environment". Live-debugging the shared site (`forge tunnel -e development`) is Harsh only, and
the team is told first.

## The workflow validator

The validator is added by a Jira admin: Space settings → Workflows → edit → choose the transition (for example
_Selected for development → Ready for agent_) → Validators → **No unresolved decision conflicts**. The setup page
shows the same steps.

## External MCP clients (optional, stretch S4)

An org or site admin enables the app's tools under Apps → Sites → _site_ → Connected apps. Clients connect to
`https://mcp.atlassian.com/forge/<appId>` with OAuth 2.1.

## Production and the install link (M4)

Tag a release (`git tag v1.0.0-codegeist && git push origin v1.0.0-codegeist`); CI deploys **production**. Then
Developer console → the app → Distribution → create the share link. **Never submit to the Marketplace**: an app
submitted for listing can no longer be shared by link.
