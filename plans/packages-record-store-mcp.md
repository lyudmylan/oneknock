# Plan: the packages for PostgreSQL and for the MCP server (#94)

Intent: `intents/packages-record-store-mcp.md`, checks 1 to 8.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Add the two packages and the types with `pnpm add`, each with its exact version.
2. Read what the two packages bring: the client for PostgreSQL brings twelve small packages of its own
   project, and the server package brings its core package and `zod`.
3. Write the choice of each package and its reason into its row of `docs/architecture.md`.
4. Run the commands of checks 1 to 7.

## Files

- `package.json`
- `pnpm-lock.yaml`
- `docs/architecture.md`
- `intents/packages-record-store-mcp.md`
- `plans/packages-record-store-mcp.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 7 are commands.
