# Intent: the small points of the milestone are corrected or dropped with a reason

Work item: #76. Approval: a person merges the change request that adds this file.

## Goal

Each small point of this milestone is corrected or dropped with a reason.

## In scope

One run corrects the three points of the list of the issue #76.

- Point of #75, `src/main.ts`: a test of the process shows that the stop waits for a check that still runs
  and ends at the limit. The limit of the wait gets a way to be set for the test: an optional variable of
  the environment, `ONEKNOCK_STOP_WAIT_MS`, read in `src/settings.ts` (default 5000, a whole number of
  milliseconds, an error that names the variable when it is wrong) and used by `src/main.ts` in place of
  the constant. The test starts the process with a small limit and a channel send that does not end (for
  example a recording file that blocks the write), sends the signal, and checks that the process ends with
  code 0 not before the limit and not long after it. The developer may choose another way to make a check
  that runs, if it needs no change of a file that is closed to an agent run. `tests/process.test.ts` and
  `tests/settings.test.ts` get the new tests.
- Point of #75, `tests/format/alertmanager.test.ts`: a test sends a call whose `alerts` is no list, and
  compares the text of the reason with "the value alerts must be a list".
- Point of #84, `src/core/time-limit.ts` and `src/core/result.ts`: both knocks get one form for an event
  with no step. The choice: the knock from a result also holds no value `steps` when the event has no
  step, as the knock at the time limit does. (The knock at the time limit stays as it is, and the scenario
  `06-time-limit-knock.json` stays valid.) `src/core/result.ts` puts `steps` in the knock only when the
  list is not empty; the tests of `tests/core/result.test.ts` that expect an empty list for an event with no
  step expect no value `steps`. The comment of `steps` in `src/core/channel.ts` and the text of
  `docs/architecture.md` ("How the core behaves" and the row "Core") say that a knock holds `steps` only
  when its event has a step, for both kinds of knock. `docs/product.md` changes if it says otherwise.

## Out of scope

A change of the behaviour of the product that no point of the list names. A point in a file that is closed
to an agent run (`charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`,
`package.json`, `pnpm-lock.yaml`): the command of the intent of the earlier work item that reads the source
text of `src/main.ts` is in `intents/`, so it stays as it is; the new test of the process replaces it in
effect. A change of the interface `EventStore`, of the endpoint, or of the rules.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The stop of the process waits for a check that runs, and the process ends with code 0 at the limit that
   the environment sets.
   test: `tests/process.test.ts::the stop waits for a check that still runs and ends at the limit`
2. The setting of the limit of the stop has a default, accepts a whole number, and names its variable in the
   error for a wrong value.
   test: `tests/settings.test.ts::the limit of the stop wait has a default and refuses a wrong value`
3. A call whose `alerts` is no list gets the reason "the value alerts must be a list".
   test: `tests/format/alertmanager.test.ts::a call whose alerts is no list gets the reason that names the value`
4. A knock from a result for an event with no step holds no value `steps`, as the knock at the time limit.
   test: `tests/core/result.test.ts::a knock from a result for an event with no step holds no steps`
5. A knock at the time limit for an event with no step still holds no value `steps`.
   test: `tests/core/time-limit.test.ts::a knock at the time limit for an event with no step holds no steps`
6. The knocks from a result for an event with steps still hold the steps.
   test: `tests/core/result.test.ts::a knock from an inconclusive result holds the steps`
7. The product test passes with the scenarios of the folder, and the existing process test still passes.
   The scenarios `product-test/scenarios/11-result-ends-the-wait.json` and
   `product-test/scenarios/12-inconclusive-result-knock.json` show a knock from a result with no `steps`
   for an event with no step (they expected `steps: []` before); the scenario `06-time-limit-knock.json`
   stays valid.
   command: `node product-test/run.ts`
   test: `tests/process.test.ts::oneknock starts, takes an event, and stops`

## Manual checks

None.
