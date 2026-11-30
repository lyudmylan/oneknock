# Plan: the small points of the milestone are corrected (#63)

Intent: `intents/work-item-63.md`, checks 1 to 11.

## Steps

1. `src/time-limit-checks.ts`: keep the promise of the running check; the function that ends the checks
   returns it (or a settled promise), and no check starts after the end.
2. `src/main.ts`: `stop` waits for that promise, bounded by 5 seconds with `waitForChecks(stopChecks(), STOP_WAIT_MS)`, before `process.exit(0)`. A second call of `stop` does nothing.
3. `src/format/event-format.ts`, `src/format/alertmanager.ts`: `read` gives `{ reason }` for a call that is
   not in the format; the Alertmanager format names the wrong part and holds no value of the body.
4. `src/http/endpoint.ts`: the answer 400 and the line to `writeError` hold the reason.
5. Tests: follow the new type; remove the unused line and the empty assertion in the product test test;
   add `Basic <known token>` to the 401 test; give each `spawnSync` a time limit.
6. `docs/architecture.md`: the rows of the endpoint, the event format and the start of the process.
7. Run `pnpm typecheck`, `pnpm test`, and `node product-test/run.ts`.

## Files

- `src/time-limit-checks.ts`, `src/main.ts`, `src/format/event-format.ts`, `src/format/alertmanager.ts`,
  `src/http/endpoint.ts`
- `tests/time-limit-checks.test.ts`, `tests/format/alertmanager.test.ts`, `tests/first-format.test.ts`,
  `tests/http/endpoint.test.ts`, `tests/product-test/run.test.ts`, `tests/process.test.ts`
- `docs/architecture.md`

## Tests

- `tests/time-limit-checks.test.ts`: "the end of the checks waits for the check that runs" (new).
- `tests/time-limit-checks.test.ts`: `waitForChecks` pending, settled, and at the limit (check 2).
- `tests/process.test.ts`: the exit code after SIGTERM and SIGINT (check 3); the call of `waitForChecks` in `stop` is proved by the text read of check 4.
- `tests/format/alertmanager.test.ts`: "a call that is not in the format gives an error" (reason, no body value).
- `tests/http/endpoint.test.ts`: "a call that is not in the format of its address gets 400 with the reason"
  (renamed); "a call with no valid token gets 401 and starts nothing" (adds `Basic <known token>`).
- `tests/product-test/run.test.ts`: "an address that arrives in two parts is read complete" (two lines removed).
- `tests/process.test.ts`: each `spawnSync` gets `timeout`.
