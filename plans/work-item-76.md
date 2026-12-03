# Plan: the small points of the milestone (#76)

Intent: `intents/work-item-76.md`, checks 1 to 7.

## Steps

1. Add `ONEKNOCK_STOP_WAIT_MS` to `src/settings.ts` (default 5000, whole number, error names the variable); use it in `src/main.ts` in place of the constant.
2. Test of the process: a preload `tests/slow-record-write.ts` makes the write of the recording channel never end, so the check at the time limit keeps running. The test sends an event, waits for the check, sends SIGTERM, and checks code 0 at about the limit. A named pipe was tried first and refused: a thread blocked in a file open keeps Node from exiting even after `process.exit`, so the process never ends. The preload waits with a timer instead.
3. Add the test of the reason "the value alerts must be a list".
4. `src/core/result.ts` puts `steps` in a knock only when the list is not empty. Update the tests, the two scenarios that expected `steps: []`, the comment in `src/core/channel.ts`, and `docs/architecture.md`.

## Files

`src/settings.ts`, `src/main.ts`, `src/core/result.ts`, `src/core/channel.ts`, `docs/architecture.md`, `product-test/scenarios/11-*.json`, `12-*.json`, `tests/slow-record-write.ts` (new), `tests/process.test.ts`, `tests/settings.test.ts`, `tests/format/alertmanager.test.ts`, `tests/core/result.test.ts`, `tests/http/endpoint.test.ts`.

## Tests

- `tests/process.test.ts`: the stop waits for a check that still runs and ends at the limit.
- `tests/settings.test.ts`: the limit of the stop wait has a default and refuses a wrong value.
- `tests/format/alertmanager.test.ts`: a call whose alerts is no list gets the reason that names the value.
- `tests/core/result.test.ts`: a knock from a result for an event with no step holds no steps.
