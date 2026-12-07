# Plan: a coding agent asks oneknock for a token through the MCP server (#114)

Intent: `intents/work-item-114.md`, checks 1 to 11.

## Steps

1. Add `src/store/token-store.ts`: the interface `TokenStore` (`add`, `find`, `all`, `makings`, `forTeam`), `hashToken`
   (SHA-256, hex), `MemoryTokenStore` and `PostgresTokenStore`. A row holds the hash, the team, the sender and the
   time; never the token. `add` also writes one row of the record of the making (time, team, sender) in the same
   statement. `find` gives the row of one hash, of any team, because the check of a call must find a token of any team; `all` is for the tests.
2. Add the migration `src/store/migrations/005-tokens.sql`: the tables `tokens` and `token_makings`.
3. `src/http/endpoint.ts`: the check of the token becomes async and gives the team of the token. Each hash of the setting
   (team `FIRST_TEAM`) is compared with `timingSafeEqual`, with no stop at the first match; a stored token is found
   by `find` on its hash, only when no token of the setting matched. A new option `tokenStore`; the team and the store go to `handleMcp`. The line, the row of a rejected
   call and the 401 stay as they were and hold no token.
4. `src/mcp/server.ts`: the tool `create_token` (input `sender`: `detector` or `agent`). It makes 32 random bytes
   as the token, stores the hash for the team of the calling token, and gives the token one time in its answer.
   With no store it answers with a tool error that says it needs a database. `read_judgement` gives no row when
   the team of the call is not the team of the reader (`JudgementReader` gets a `team`). Choice of the plan:
   each valid token of a team can make a token for that team.
5. `src/store/judgement-record.ts`: both records expose `team` for the reader. `src/main.ts`: with a database,
   build `PostgresTokenStore` and pass it to the endpoint.
6. Documents: `README.md`, `docs/architecture.md` (rows "MCP server" and "Record store"), `docs/product.md`.
7. Tests below; the lists of tools and of tables in the existing tests change.

## Files

- `src/store/token-store.ts` (new), `src/store/migrations/005-tokens.sql` (new)
- `src/http/endpoint.ts`, `src/mcp/server.ts`, `src/store/judgement-record.ts`, `src/main.ts`
- `tests/store/token-store.test.ts` (new), `tests/store/postgres.test.ts`, `tests/mcp/server.test.ts`,
  `tests/http/endpoint.test.ts`, `tests/process.test.ts`, `tests/mcp/documents.test.ts`
- `README.md`, `docs/architecture.md`, `docs/product.md`
- `plans/work-item-114.md`

## Tests

- `tests/mcp/server.test.ts`: `a new token works for the next call`, `the token tool names its sender and refuses
  another`, `a token of another team does not read the rows of this team`, `the making of a token is recorded
  without the token`, `the token tool with no database gives an error`; the list of tools has three names.
- `tests/store/token-store.test.ts`: `the store holds the hash and never the token`.
- `tests/http/endpoint.test.ts`: `stored tokens and tokens of the setting are both valid and no token leaks`.
- `tests/store/postgres.test.ts`: `a stored token is valid after a restart`; the list of tables has two more.
- `tests/process.test.ts`: `oneknock gives a token through the MCP server` (a real PostgreSQL); the list of tools
  in `oneknock serves the MCP tools with a token` has three names.
- `tests/mcp/documents.test.ts`: `the documents describe how a team gets its tokens`.
