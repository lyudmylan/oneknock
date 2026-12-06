# Plan: the package for the Claude API (#96)

Intent: `intents/package-claude-api.md`, checks 1 to 8.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Add the package with `pnpm add`, with its exact version.
2. Read in the lock file what the package brings: `@opentelemetry/api`, `json-schema-to-ts` and
   `standardwebhooks`, and the two packages that `json-schema-to-ts` needs. The package takes the `zod`
   that the repo holds already. The lock file also writes `@opentelemetry/api` into the line of `vitest`,
   and the version of `vitest` does not change.
3. Write the choice of the package and its reason into the row "Model" of `docs/architecture.md`.
4. Run the commands of checks 1 to 7.

## Files

- `package.json`
- `pnpm-lock.yaml`
- `docs/architecture.md`
- `intents/package-claude-api.md`
- `plans/package-claude-api.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 7 are commands.
