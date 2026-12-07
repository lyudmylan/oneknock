# Intent: the record of each rejected call, each late result and each try of a push

Work item: #110. Approval: a person merges the change request that adds this file.

## Goal

oneknock records each rejected call, each late result and each try of a push: the record store also holds what did not lead to a normal judgement.

## In scope

- A rejected call: one row with the time, the method, the path and the reason, as the line of the error output holds them today (`no token`, `unknown token`, and the other reasons of the endpoint). Never a token and never the body. The row holds no team, and says so (a rejected call has no team: the sender is not known).
- A call of an agent that names an event that oneknock does not know (a step or a result for an unknown event, also from the hook `/claude-code`): one row with the time, the identity and the start time that the call named, and the kind of the call. The row holds the team of the process, as the other rows do.
- A late result: a result that arrives after the knock of the time limit or after the close of the event. The row holds its text, the event, the time and the reason that it was late. This is one row of the late result next to the row of the judgement of work item #109; it does not replace it.
- Each try of a push: one row with the message (its level, its identity and start time, its text and its steps as the channel got them), the number of the try, the answer of the channel, "accepted" or "failed", and the time. A message that is sent in three tries gives three rows. The wrapper `RetryChannel` (or a part next to it) writes the rows; the channels hold no try and no record.
- The interface for these rows sits in `src/core/` and imports nothing of PostgreSQL (for example next to `JudgementRecord`). The record on PostgreSQL sits in `src/store/`, and only the files of `src/store/` import `pg`. A record in memory serves the tests and a process with no database.
- A SQL file of the migrations, `src/store/migrations/004-rejections-late-results-tries.sql` (one or more tables), runs in its order and only once. Each row, except the row of a rejected call, holds its team; each read names its team.
- The failure of a write of these rows, for each of the four cases:
  - A late result: the failure reaches the caller as an error, as the failure of the record of judgements does; it never unmarks a message that was sent.
  - A try of a push: the failure is not an error for the core (it would unmark a message that was sent); it gives one line to the error output, with fixed text, and the answer of the channel stays.
  - A rejected call: the failure gives one line to the error output, with fixed text; the answer of the endpoint and the line of the rejection stay (the call stays rejected).
  - A call that names an unknown event: the same as for a rejected call; the answer of the endpoint stays.
- The lines of the error output stay as they are, with the same text.
- With no `ONEKNOCK_DATABASE_URL`, oneknock records none of these rows and works as today; `src/main.ts` builds the record only with the database.
- The tests read the rows for each of the four cases: a rejected call, a call that names an unknown event, a late result, and a try of a push.
- One new scenario in `product-test/scenarios/` shows a rejected call and its row with no token in it; the runner changes only if it needs to.
- The documents: `docs/architecture.md` (the rows "Record store", "HTTP endpoint" and "Channel", where they say that the record of a rejected call comes with the record store, or that each failed try gives one line "until the record store holds each try") and `docs/product.md` say what exists now. No line that says "comes with the record store" stays for what is built here.
- A plan, `plans/work-item-110.md`.

## Out of scope

- A limit for the count of the rejected calls of one sender.
- An alarm for many rejected calls.
- A way to read the record: the MCP server (group #11).
- How long a row is kept, and its deletion; the replay.
- Any change of `charter.toml`, `AGENTS.md`, `.github/**`, `.claude/**`, `package.json`, `pnpm-lock.yaml` or `intents/**`: a person makes such a change in its own change request.

Part of the group #8.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A call with no token and a call with an unknown token each give a row with the time, the method, the path and the reason, and with no team; the row holds no token and no body.
   test: `tests/http/endpoint.test.ts::a rejected call gives a row with its method, path and reason and no team`
2. A rejected call keeps its answer and its line of the error output when the write of its row fails.
   test: `tests/http/endpoint.test.ts::a failed write of the row of a rejected call changes neither the answer nor the line`
3. A step, a result and a call of the hook `/claude-code` that name an unknown event each give a row with the identity, the start time and the kind of the call, and the team.
   test: `tests/http/endpoint.test.ts::a call that names an unknown event gives a row` (it posts to `/steps`, `/results` and `/claude-code`)
4. A result after the knock of the time limit, and a result after the close of the event, each give a row with the text and the reason.
   test: `tests/core/late-result.test.ts::a late result gives a row with its text`
5. Each try of a push gives a row with the message, the number of the try, the answer and the time; a message that fails twice and then is accepted gives three rows, "failed", "failed" and "accepted".
   test: `tests/channel/retry.test.ts::each try of a push gives a row with its number and its answer`
6. The rows of the four cases on PostgreSQL hold their team (a rejected call says that it has none), a read of another team sees none of them, and they are still there when a new store opens the same database.
   test: `tests/store/rejection-record.test.ts::the rows of the four cases hold their team and survive a new store on the same database`
7. The migration of the new tables runs in its order and only once, with the files before it.
   test: `tests/store/postgres.test.ts::the migrations run in order and only once`
8. The failure of a write of the row of a late result reaches the caller as an error and unmarks no message that was sent.
   test: `tests/core/late-result.test.ts::a failed write of the row of a late result reaches the caller`
9. With no record, the endpoint gives the same answers and the same lines of the error output as before.
   test: `tests/http/endpoint.test.ts::with no record the endpoint answers and writes as before`
10. The product test passes with the new scenario of a rejected call.
    command: `node product-test/run.ts`
    Scenario: `product-test/scenarios/31-rejected-call-is-recorded.json`.
11. The core imports nothing outside the core, and the quality checks pass.
    command: `pnpm typecheck && pnpm test`
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
12. The text checks of the contract pass.
    command: `charter-check all charter.toml`
13. A failed write of the row of a try of a push gives one line to the error output, does not reach the core as an error, and keeps the answer of the channel.
    test: `tests/channel/retry.test.ts::a failed write of the row of a try gives a line and keeps the answer`
14. With no record, the judgement of a late result gives the same answer as before.
    test: `tests/core/late-result.test.ts::with no record a late result judges as before`
15. With no record, the tries of a push give the same answers and the same lines of the error output as before.
    test: `tests/channel/retry.test.ts::with no record the tries write as before`

## Manual checks

1. The documents say what exists: `docs/architecture.md` (the rows "Record store", "HTTP endpoint" and "Channel") and `docs/product.md` name the four kinds of rows and hold no line that says they come later. who: the reviewer of the change. Not automatic: `charter-check` does not test this content.
