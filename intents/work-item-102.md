# Intent: a team limits the cost of its model calls per day

Work item: #102. Approval: a person merges the change request that adds this file.

## Goal

A team sets a limit on the cost of its model calls per day, and at the limit oneknock calls no model and knocks with the evidence and the reason.

## In scope

- A new setting in the configuration file, `costLimitPerDay`: a number of US dollars, finite and above 0. `src/configuration.ts` checks it with the same check as the rest of the file; a wrong value ends the process with the exit code 1 and an error that names the field. The default file `on-call/configuration.json` holds no such setting, so with no limit in the configuration there is no limit. The setting has no effect without the setting `model`, as the setting `knowledge` has none.
- The cost of a call. `ModelOutput` in `src/core/model.ts` already holds `cost` for a call with a number; a failure of a call may also hold an optional `cost`. A call that fails and still reports a cost counts in the sum. A failure that reports none (a thrown error, a late call, a failed read of the knowledge) adds nothing. The kind `stored` (`src/model/stored.ts`) reports the cost of an entry that holds one also when the entry has no number. The prices stay with each model.
- The sum of the day. A new part of the core, in `src/core/`, holds the sum of the costs for each day in UTC, behind an interface, with an implementation in memory outside the core, as the store of events is. The core holds no clock: the caller gives the time of the judgement, and the day is the UTC date of that time. A new day starts a new sum at zero.
- In `judgeResult` (`src/core/result.ts`), for a result that no rule decides and that is not inconclusive, before any call of a model and before any read of the knowledge: when the sum of the day is at the limit or above it, oneknock calls no model and gives a knock. The knock holds the text of the result, the steps of the event, and the reason: the limit of the cost of the day is reached. The reason is a function in `result.ts` with the others, and it names the sum and the limit. After a call of a model, with a number or with a failure, the core adds its cost to the sum of the day. The check of the limit comes before the call, so one call may carry the sum above the limit; the next result gets the knock.
- A result that a rule decides, an inconclusive result, and a result of an event that closed or got its knock call no model; the limit changes none of them.
- `src/main.ts` and the endpoints give the time of the result to the core and build the sum in memory from the configuration. The sum lives in memory until the record store exists, so a restart starts it at zero. `docs/product.md` and `docs/architecture.md` say so, and the row of the model in `docs/architecture.md` names the setting `costLimitPerDay`.
- The product test gets one scenario, 27 in `product-test/scenarios/`, with a stored model file in `product-test/models/` whose outputs hold a cost: the results before the limit get the judgement of the model, and the result at the limit gets the knock with the reason.
- The tests use a model that records its calls, so they check that the model is not called at the limit.

## Out of scope

- The prices of a model: each model computes the cost of its own call.
- A sum that survives a restart: a work item of the group #8.
- A limit for a week or for a month.
- A message to the person before the limit is reached.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #9.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. At or above the limit of the day, a result that no rule decides gets a knock that holds the text, the steps and the reason, and the model is not called.
   test: `tests/core/result.test.ts::a result at the cost limit of the day gets a knock with its reason and calls no model`
2. Below the limit the model judges, and its cost is added to the sum of the day.
   test: `tests/core/result.test.ts::the cost of a call is added to the sum of the day`
3. A call that fails and reports a cost counts in the sum; a failure with no cost adds nothing.
   test: `tests/core/result.test.ts::a failed call that reports a cost counts in the sum`
4. With no limit in the configuration there is no limit.
   test: `tests/core/result.test.ts::with no cost limit the model is called whatever the sum`
5. The day is a day in UTC: the sum of one day does not count in the next day.
   test: `tests/core/cost.test.ts::a new day in UTC starts the sum at zero`
6. An inconclusive result is not changed by the limit.
   test: `tests/core/result.test.ts::the cost limit does not change an inconclusive result`
   A result that a rule decides is not changed by the limit: with a limit set and the sum at the limit, the rule decides it and no cost knock is given.
   test: `tests/core/result.test.ts::the cost limit does not change a result that a rule decides`
   A result of an event that closed or got its knock calls no model at the limit and gives no new knock.
   test: `tests/core/result.test.ts::the cost limit gives no new knock for a closed event or an event that got its knock`
   At the limit the knowledge is not read: with a model setting that holds `knowledge` and a reader that records its calls, the reader gets zero calls.
   test: `tests/core/result.test.ts::at the cost limit the knowledge is not read`
7. The configuration holds the setting `costLimitPerDay`; a value that is no number above 0 ends with an error that names the field; the default file holds no such setting.
   test: `tests/configuration.test.ts::the cost limit setting is checked`
8. The kind `stored` reports the cost of an entry that has no number.
   test: `tests/model/stored.test.ts::an entry with no number still reports its cost`
9. The core imports no file outside the core, so it reads no file; the caller gives the time, which the tests of checks 1 and 5 pass in.
   test: `tests/core/boundary.test.ts::the core imports no file outside the core`
10. The product test shows scenario 27: results before the limit get the judgement of the model, and the result at the limit gets the knock with the reason; the other scenarios keep their answers.
    command: `node product-test/run.ts`
11. The documents say that the sum is in memory and a restart starts it at zero, and name the setting.
    test: `tests/on-call/defaults.test.ts::the documents name the cost limit setting and say that the sum lives in memory`
12. The quality gate passes, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
13. The contract checks pass.
    command: `charter-check all charter.toml`

## Manual checks

None.
