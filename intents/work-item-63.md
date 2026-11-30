# Intent: the small points of the milestone are corrected

Work item: #63. Approval: a person merges the change request that adds this file.

## Goal

Each small point of this milestone is corrected or dropped with a reason.

## In scope

Tier: high. One run corrects all points of the list of the issue. The points that the issue drops, with
their reasons, stay dropped and change no file.

- `src/main.ts`: the stop of the process waits for a check of the time limits that still runs.
  `stopChecks` (`src/time-limit-checks.ts`) gives back a way to wait for the running check: the function
  that ends the checks returns a promise that settles when the check that runs at that moment is done, or
  at once when none runs. A check that throws still lets the promise settle. After the end of the checks no
  new check starts. `stop` in `src/main.ts` waits for the promise before `process.exit(0)`. The wait is
  bounded by a time limit, so a check that never ends does not keep the process alive without end. The
  wait is a function `waitForChecks(done, limitMs)` in `src/time-limit-checks.ts`, which `stop` calls with
  the promise and the limit `STOP_WAIT_MS`; the limit is a parameter, so a test sets a short one.
- `src/format/event-format.ts`, `src/format/alertmanager.ts`, `src/http/endpoint.ts`: a call that is not in
  the format of its address gets the answer 400 with the reason. `EventFormat.read` gives back, for such a
  call, an object with the reason as text, in place of the text `error`. The Alertmanager format names what
  is wrong (the body is no object, the value `version` is not "4", or the value `alerts` is not a list).
  The endpoint puts the reason in the body of the answer 400, `{ "error": "<reason>" }`, and in the one
  line to `writeError`, after the path. The reason holds no value of the body. The first format
  (`src/first-format.ts`) and each other user of `read` follow the new type.
- `tests/product-test/run.test.ts`, the test "an address that arrives in two parts is read complete": the
  line `const address = ...` that is not used is removed, and the assertion on the text of the reason that
  adds nothing is removed. The assertion `results[0]?.reason` is `undefined` stays.
- `tests/http/endpoint.test.ts`, the test "a call with no valid token gets 401 and starts nothing": the
  list of headers holds `Basic <known token>` (the scheme `Basic` with a token that oneknock knows), and
  the count of the lines of `writeError` follows the longer list.
- `tests/process.test.ts`, the test "oneknock does not start without a token": each `spawnSync` of the
  test gets a time limit (the option `timeout`), so a process that starts by a fault does not make the
  test wait without end. The same holds for the other `spawnSync` of the file.
- `tests/format/alertmanager.test.ts`, `tests/http/endpoint.test.ts`, `tests/first-format.test.ts`,
  `tests/time-limit-checks.test.ts`: the tests follow the new type and the new behaviour.
- `docs/architecture.md`, the rows of the HTTP endpoint and of the event format: they say that the answer
  and the line hold the reason. `docs/product.md` names no such answer and does not change.

## Out of scope

A change of the behaviour of the product that no point of the list names. The dropped points: the plans
`plans/time-limit-knock.md` and `plans/alertmanager-format.md`, and the intents
`intents/alertmanager-format.md` and `intents/work-item-67.md`. A point in a file that is closed to an
agent run (the contract, `AGENTS.md`, and the other files that `boundary.no_write` closes). A new event
format, a new address, a change of the token check, a change of the time limit itself. A new setting or
parameter of the process only to let a test set the limit of the stop.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The function that ends the checks gives back a promise that waits for a running check: while a check
   runs the promise is pending, after the check ends it is settled; with no running check it is settled at
   once; a check that throws does not leave it pending; no check starts after the end.
   test: `tests/time-limit-checks.test.ts::the end of the checks waits for the check that runs`
2. The wait of the stop holds while a check runs and ends at the limit for a check that never ends:
   `waitForChecks` stays pending while the promise is pending and the limit has not passed, settles when
   the promise settles, and settles at the limit (a short one, set by the test) when the promise never
   settles.
   test: `tests/time-limit-checks.test.ts::the stop waits for the check that runs, up to a limit`
   test: `tests/time-limit-checks.test.ts::the stop does not wait for a check that never ends`
3. The process ends with the exit code 0 after SIGTERM and after SIGINT. This test proves the exit only,
   not the wait; the wait is proved by check 2.
   test: `tests/process.test.ts::oneknock starts, takes an event, and stops`
4. `stop` in `src/main.ts` gives the promise of `stopChecks` to `waitForChecks` with `STOP_WAIT_MS`, and
   `process.exit(0)` runs only in the `then` of that wait. A process test of the wait would need a setting
   for the limit and a check that stays open, a new seam in the product that is out of scope; so this call
   is proved by a read of the text of `src/main.ts`, and check 2 proves the wait itself.
   command: `node -e "const t=require('fs').readFileSync('src/main.ts','utf8');if(!/waitForChecks\(\s*stopChecks\(\)\s*,\s*STOP_WAIT_MS\s*\)/.test(t)||!/waited\.then\(.*process\.exit\(0\)/.test(t))process.exit(1)"`
5. The Alertmanager format gives a reason, as text that is not empty, for a body that is no object, for one
   with a `version` other than "4", and for one with no list `alerts`; and it holds no value of the body.
   test: `tests/format/alertmanager.test.ts::a call that is not in the format gives an error`
6. A call that is not in the format of its address gets 400 with the reason in `{ "error": ... }`, and
   `writeError` gets one line with the path and the same reason.
   test: `tests/http/endpoint.test.ts::a call that is not in the format of its address gets 400 with the reason`
7. The test "an address that arrives in two parts is read complete" holds no unused line `const address`
   and no assertion on the text of the reason, and it still passes.
   test: `tests/product-test/run.test.ts::an address that arrives in two parts is read complete`
8. The test "a call with no valid token gets 401 and starts nothing" tries `Basic <known token>` on each of
   the four addresses, and each such call gets 401 and starts nothing.
   test: `tests/http/endpoint.test.ts::a call with no valid token gets 401 and starts nothing`
9. Each `spawnSync` of `tests/process.test.ts` has a time limit.
   command: `node -e "const t=require('fs').readFileSync('tests/process.test.ts','utf8');const c=t.split('spawnSync(').length-2;const n=t.split('timeout').length-1;if(c<1||n<c)process.exit(1)"`
   test: `tests/process.test.ts::oneknock does not start without a token`
10. The product test passes: it sends only calls in the format, so no scenario changes: no scenario of `product-test/scenarios` shows the answer 400. The scenarios of the
   folder that show the unchanged behaviour of a call in a format are the ones that already send events
   through `/events/<name>`; no new scenario is needed, since the change touches only the answer to a call
   that is not in the format, which the product test does not send.
   command: `node product-test/run.ts`
11. The checks on the core still pass, and the quality checks pass.
   test: `tests/core/boundary.test.ts::the core imports no file outside the core`
   command: `pnpm typecheck && pnpm test`

## Manual checks

None.
