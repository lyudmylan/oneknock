# Intent: the packages for PostgreSQL and for the MCP server

Work item: #94. Approval: a person merges the change request that adds this file.

## Goal

The repo holds the client package for PostgreSQL and the server package of the Model Context Protocol, so
that a run of an agent can build the record store and the MCP server.

## In scope

- Why a person makes this change: the contract closes `package.json` and `pnpm-lock.yaml` to a run of an
  agent, and the work items of the record store and of the MCP server need a package each.
- `package.json` and `pnpm-lock.yaml`: the package `pg` at the version 8.23.1 and the package
  `@modelcontextprotocol/server` at the version 2.4.0 as dependencies, and the types `@types/pg` at the
  version 8.23.1 as a development dependency. Each version is exact, with no range.
- `docs/architecture.md`: the choice of each package and its reason, in the rows "Record store" and
  "MCP server".
- One change request, with the intent and the plan in it: the merge of a person is the approval of the
  intent.

## Out of scope

- Code that uses the two packages. No file under `src/` changes.
- A PostgreSQL for the tests, and each change of a workflow.
- Each other package.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass with the new packages.
   command: `charter-gate quality --contract charter.toml`
3. The lock file fits the package file.
   command: `pnpm install --frozen-lockfile`
4. The package file names the three packages with an exact version.
   command: `grep -qF '"pg": "8.23.1"' package.json`
   command: `grep -qF '"@modelcontextprotocol/server": "2.4.0"' package.json`
   command: `grep -qF '"@types/pg": "8.23.1"' package.json`
5. Node loads the client for PostgreSQL.
   command: `node -e "import('pg').then(m => process.exit(typeof m.default.Client === 'function' ? 0 : 1))"`
6. Node loads the server package of the protocol.
   command: `node -e "import('@modelcontextprotocol/server').then(m => process.exit(typeof m.McpServer === 'function' ? 0 : 1))"`
7. No file under `src/` uses the two packages, with each form of an import and each kind of quote.
   command: `sh -c 'test -d src && ! grep -rqE "(from|import|import\(|require\()[ ]*.(pg|@modelcontextprotocol/server)[^a-zA-Z0-9_-]" src'`
8. The rows "Record store" and "MCP server" of the architecture document name the package and the choice.
   command: `grep -qE '^\| Record store \|.*Choice: the package .pg. is the client' docs/architecture.md`
   command: `grep -qE '^\| MCP server \|.*Choice:.*@modelcontextprotocol/server' docs/architecture.md`

## Manual checks

9. The two reviewers post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
