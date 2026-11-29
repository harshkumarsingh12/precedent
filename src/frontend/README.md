# frontend

UI Kit screens (`render: native`), one folder per manifest resource: `panel`, `badge`, `ledger`, `setup`. Shared components (the conflict card) go in `components/`. Build every state: empty, checking, restricted, inconclusive, error.

| Path                          | What                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `panel/model.ts`              | Turns panel data into exactly what the panel and badge show. Pure; tested per state. |
| `panel/load.ts`               | Resolver side: builds the panel data from the core service.                          |
| `panel/index.tsx`             | The issue panel. Renders the model and nothing else.                                 |
| `badge/index.tsx`             | The issue badge, from the same model.                                                |
| `components/ConflictCard.tsx` | The conflict card with Follow, Supersede and Dismiss.                                |
| `shared/copy.ts`              | Every label for an internal value. Screens never print raw enums or scope keys.      |
| `mock.ts`                     | One mock per panel state, for tests and for previewing before the core exists.       |

## Previewing a state before the core exists

Until `core.getIssueState` is built, the panel shows a mock state, `empty` by default. On your own environment:

```sh
forge variables set -e <name>-dev PRECEDENT_MOCK_STATE conflicts   # then redeploy to <name>-dev
```

States: `empty`, `clear`, `conflicts`, `following`, `proposals`, `proposals-approver`, `checking`, `inconclusive`,
`restricted`. The fallback goes away by itself once core stops throwing `NotImplementedError`.

Spec: [0008](../../docs/specs/0008-ui.md) · Owner: @harshkumarsingh12 · Backup: @hoursgotviral-dev
