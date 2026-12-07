# Plan: the record of rejected calls, late results and tries of a push (#110)

Intent: `intents/work-item-110.md`, checks 1 to 15.

## Steps

1. Add the interface `RejectionRecord` and the four row types in `src/core/rejection-record.ts`: a rejected call (no
   team), a call that names an unknown event, a late result, and a try of a push.
2. `judgeResult` takes an optional `late` (the record and the time). After the message of a late result
   (state `closed` or `knocked`) was sent, it writes the row of the late result; a failed write reaches the caller and
   unmarks nothing.
3. `RetryChannel` takes an optional `record` and `now`, and writes one row for each try. A failed write of a row
   cannot reach the core as a throw (the core would unmark a message that was sent): it gives one new line to
   `writeError`, with fixed text, and the answer of the channel stays.
4. Add `src/store/rejection-record.ts` (`MemoryRejectionRecord`, `PostgresRejectionRecord`, both with `rows()`; the
   rejected calls are read with no team) and the migration `004-rejections-late-results-tries.sql`.
5. Endpoint: each rejected call (401, 404, 405, 413, 400) writes its row, with the same reason as its line; a failed
   write changes neither the answer nor the line. A step or a result for an unknown event writes its row (`/steps`,
   `/results`, and the hook `/claude-code`). `src/main.ts` builds the record only with the database.
6. Add the scenario 31 to the product test; the runner already compares rows, so it only needs the rows of this record.
7. Update `docs/architecture.md` and `docs/product.md`.

## Files

- `src/core/rejection-record.ts` (new), `src/core/result.ts`
- `src/channel/retry.ts`
- `src/store/rejection-record.ts` (new), `src/store/migrations/004-rejections-late-results-tries.sql` (new)
- `src/http/endpoint.ts`, `src/http/claude-code.ts`, `src/main.ts`
- `product-test/run.ts`, `product-test/scenarios/31-rejected-call-is-recorded.json` (new)
- `docs/architecture.md`, `docs/product.md`
- Tests: `tests/http/endpoint.test.ts`, `tests/core/late-result.test.ts` (new), `tests/channel/retry.test.ts`,
  `tests/store/rejection-record.test.ts` (new), `tests/store/postgres.test.ts`, `tests/product-test/run.test.ts`
  (a scenario that names `rejectedCalls` is compared with their rows)

## Tests

The named tests of the checks 1 to 9 and 13 to 15 of the intent; the scenario 31 for check 10; the commands of the
checks 11 and 12 (`pnpm typecheck && pnpm test`, `charter-check all charter.toml`).
The test of check 3 also posts to the hook `/claude-code` with a session bound to an unknown event.
