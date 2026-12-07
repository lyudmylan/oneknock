# Intent: a coding agent asks oneknock for a token through the MCP server

Work item: #114. Approval: a person merges the change request that adds this file.

## Goal

The setup agent gets a token for each sender of the team, the detector and the agent, through one tool of the MCP server.

## In scope

- One tool of the MCP server, `create_token`, in `src/mcp/server.ts`. The input names one sender of the team: `detector` or `agent` (the schema lists both; any other
  value is a faulty input). The tool makes a new random token and gives it one time, in its answer, with the team and the sender. A later call cannot read it again.
- A store of tokens, outside the core, with an interface and two kinds, in memory and on PostgreSQL, in the style of the other stores of `src/store/`. A new
  migration in `src/store/migrations/` adds its table. A row holds the hash of the token (SHA-256), its team, its sender and the time of the making; never the token.
  The first version has one team, so the row names that team as the other rows do (`FIRST_TEAM`).
- The check of the token in `src/http/endpoint.ts` accepts a stored token as it accepts a token of the setting of the process. The check keeps its
  properties for the tokens of the setting: the comparison is on hashes in constant time, with no stop at the first match. A stored token is found by a lookup of its hash in the store of tokens, only when no token of the setting matched; the lookup is by a SHA-256 hash of a random token, not by the token. For every token, no token is in an error, in a line to `writeError`, or in a row of a rejected call.
  A call to `/mcp` with a token of the setting works as before: the first call to the MCP server needs a token of the setting. A stored token also gives access to the other addresses,
  as a token of the setting does.
- The choice of the plan, taken from the issue: each valid token of a team, of the setting or stored, can make a new token for that team. The tool makes no new right, so a stored token has the same rights as a token of the setting.
- The record of the making of a token: one row for each token that the tool makes, with the time, the team and the sender, never the token and never its hash. It sits in the store of tokens (or in the
  record of the process that the stores already use) and the tests read it back.
- The tool needs the database. With no database in the settings, the tool answers with an error of the protocol for a tool, and the text says that the tool needs a database. The process starts as before with no database, and the other two tools work.
- A token of another team does not read the rows of the team of this one: the read of `read_judgement` for a stored token of another team gives no row of this team. The team of the token goes
  from the check to the tool.
- `src/main.ts` passes the store of tokens to the endpoint when a database is set; no new setting, and no change to any package file.
- The documents: `README.md` says how a team gets its tokens (a token of the setting for the first call, then the tool `create_token` for the detector and the agent, one token for each sender, shown one time, and the need of the database);
  `docs/architecture.md`, row "MCP server", names the tool, the store, the hash and the plan; `docs/product.md` names the tool in "Parts" and says that a token is stored as a hash only.

## Out of scope

- The end of a token before its time, and a list of the tokens.
- A token with a limited life.
- Rights that differ from token to token. A sender of a token is a label in its row; it gives no other right.
- A login with OAuth, and a change of the product test runner.
- Any change to `charter.toml`, `AGENTS.md`, `.github/**`, `.claude/**`, `package.json`, `pnpm-lock.yaml` or `intents/**`.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The tool makes a token, and a call with it to the endpoint is valid and gets the answer of the normal path.
   test: `tests/mcp/server.test.ts::a new token works for the next call`
2. The tool lists `create_token` with a description and a schema, and a sender other than `detector` or `agent` is a faulty input with no token made.
   test: `tests/mcp/server.test.ts::the token tool names its sender and refuses another`
3. The store holds the hash with the team and the sender, and never the token; the token appears once, in the answer.
   test: `tests/store/token-store.test.ts::the store holds the hash and never the token`
4. A token of another team does not read the rows of this team.
   test: `tests/mcp/server.test.ts::a token of another team does not read the rows of this team`
5. The making of a token gives one row of record with the time, the team and the sender, and neither the token nor its hash.
   test: `tests/mcp/server.test.ts::the making of a token is recorded without the token`
6. With no database the tool answers with an error that says that it needs the database, and the other tools work.
   test: `tests/mcp/server.test.ts::the token tool with no database gives an error`
7. An unknown token is still rejected with 401, a line to `writeError` and a row of a rejected call; no token is in the line or in the row. A token of the setting works as before.
   test: `tests/http/endpoint.test.ts::stored tokens and tokens of the setting are both valid and no token leaks`
8. A stored token survives a new store on the same database, so a restart of the process keeps it.
   test: `tests/store/postgres.test.ts::a stored token is valid after a restart`
9. The process of oneknock makes a token through the MCP server with a token of its settings, and uses the new token.
   test: `tests/process.test.ts::oneknock gives a token through the MCP server`
10. The README, `docs/architecture.md` and `docs/product.md` say how a team gets its tokens. The text checks of the contract look only for forbidden text, so this test checks the content.
    test: `tests/mcp/documents.test.ts::the documents describe how a team gets its tokens`
11. The quality checks pass, the contract checks pass, and the product test still passes with its existing scenarios, among them `16-call-with-no-token-is-rejected` and
    `17-call-with-unknown-token-is-rejected`, which show that the check of the token has not changed for a caller with no valid token. The runner has no way to call an MCP tool, so
    this work item adds no scenario; the tests of the process show the tool.
    command: `pnpm typecheck && pnpm test && node product-test/run.ts && charter-check all charter.toml`

## Manual checks

None.
