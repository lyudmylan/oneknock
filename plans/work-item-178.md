# Plan: lab scenarios where an alert fires and no person is needed (#178)

Intent: `intents/work-item-178.md`, checks 1 to 10 (checks 11 and 12 are manual).

## Steps

1. `src/core/result.ts`: add the constant `MODEL_RULE_START = "the model confidence"` beside `modelKnockRule`
   and `modelQuietRule`, and build both texts from it. The texts do not change; the constant names no use case.
2. `lab/scenarios.ts`, the format:
   - The state `short-fault` and four optional fields with the names of the intent: `start`, `stopAfterMs`,
     `end`, `after`. `start`, `end` and `after` are lists of requests, read like `requests`.
   - Rules, each error names the file and the field: a `short-fault` scenario needs `stopAfterMs` and at least one
     request in `start`; `stopAfterMs` is a whole number above 0 and is allowed only in `short-fault`; `end` and
     `after` are allowed only with `stopAfterMs`. Choice: `start` is allowed only in `short-fault` too. Reason: a
     `start` in another state would turn a fault on with no `stopAfterMs` and no `end`, so the fault could stay on.
   - A field that is left out stays out of the read scenario, so the four files of today read to the same object.
3. `lab/scenarios.ts`, the run:
   - The interface `Lab` gets a second method for the control requests, `control(request)`, which gives the status
     of the answer or `undefined` for no answer. `send` keeps its meaning (the status does not matter). Reason: a
     separate method keeps the repeated requests of today unchanged and makes the check of a control request
     explicit.
   - A `short-fault` run: `start` one time after the new start of the lab service, then `requests` at each interval
     until the time of the scenario (the sum of the pauses, as for the wait) reaches `stopAfterMs`, then `end` one
     time, then `after` at each interval until the wait ends or a knock comes. A pause never passes `stopAfterMs`, so
     the stop lands at its time. When `end` was not sent (a knock before the stop, a wait shorter than the stop,
     or a failure), the `finally` sends it, and an error of the scenario stays the first error, as for the new
     start after full downtime.
   - A control request with no status from 200 to 299, or no answer, throws an error that names the scenario and
     the request: `main` prints it, gives exit code 1 and writes no result file.
   - The pause, the requests and the time of the four states of today do not change.
4. `lab/scenarios.ts`, the result:
   - `RecordedMessage` holds `level` and `rule`. The real lab reads both from each line of the record.
   - Each row gets `decidedBy`, `modelJudged` and `rules` from the messages after the start of the scenario, by the
     texts of the core: `TIME_LIMIT_RULE` gives `time limit`, `CLOSED_BEFORE_RESULT_RULE` gives `closed before
     judgement`, a text that starts with `MODEL_RULE_START` gives `model`, and any other text gives `rule` (the
     rules of the configuration, the failure of the model, the cost limit, and the other rules of a result). A
     knock takes the class of its first knock. A no-knock: `model` when a message came from the model, else `closed
     before judgement`, else `rule` for another message, else `no message`.
   - The result gets `noPersonScenarios` and `noPersonModelJudged`; the command prints the line
     `no-person scenarios that the model judged: <n> of <m>`. The other counts do not change.
5. Two new scenarios in `lab/scenarios/`, each `no-person` and `short-fault`, for faultline 0.2.0. Choice of
   the names: `short-chaos-failures` and `short-chaos-latency`, not the examples of the intent. Reason: the test
   "the instruction of the lab names no scenario" forbids each word of a scenario name in the instruction for the
   model, and the instruction holds "errors" and "slow answers"; the instruction does not change in this work item.
   - `short-chaos-failures.json`: `start` `POST /chaos/enable` with `failure_rate` 1.0 and `error_status` 503;
     `requests` `GET /products/1`; `stopAfterMs` 15000; `end` `POST /chaos/disable`; `after` `GET /products/1`.
     Reasons: a rate of 1.0 makes each request of the 15 seconds fail, so `ServerErrorShareHigh` (warning) fires
     at the next evaluation (5 seconds) and not by chance; 503 is a status from 500 to 599 that a short fault
     gives. With one request a second, about 15 failures in a window of one minute keep the share above 5 percent
     (15 of about 60) until the failures leave the window, about 75 seconds after the start. The alert fires at
     about 10 seconds and one agent run takes 14 to 23 seconds, so the result comes at about 35 to 45 seconds,
     while the alert still fires, and the model judges it. `after` lets the agent and the model see that each
     request succeeds again.
   - `short-chaos-latency.json`: `start` `POST /chaos/enable` with `failure_rate` 0 and `extra_latency_ms` 3000;
     `requests` `GET /products/1`; `stopAfterMs` 5000; `end` `POST /chaos/disable`; no `after`. Reasons: an
     answer of 3 seconds is three times the limit of `MeanAnswerTimeHigh` (warning), so a few fast reads of the
     agent on `/products` do not bring the mean below 1 second before the result (5 slow answers, in about 20
     seconds of chaos mode); 3000 ms stays below the time limit of 5000 ms of one request of the command; the time of the scenario counts
     the pauses only, so a pause and a slow request are one step: 5000 ms gives 5 slow answers (3 seconds and a pause
     of 1 second each), about 20 seconds of chaos mode, which ends before or near the result of the agent. The alert stays about one minute after the last slow
     answer, so the result of the agent comes before its end. No `after`, as the intent says: fast answers would
     bring the mean below 1 second at once and close the event before the result. A rate of 0 makes no request
     fail, so no other rule fires. Both `stopAfterMs` are below the default wait of 60000 ms.
   - The reason for `no-person` of both: the fault ended with chaos mode, with no act of a person, and the users
     get answers that succeed in a normal time after it; a person is left nothing to do. Neither fires
     `TargetDown` or another `critical` alert, so the urgent rule does not decide them.
6. The documents: the lab part of `README.md` ("Run the lab scenarios"), the row "oneknock lab" of
   `docs/architecture.md` with the choices above and `#178`, and the sentence of `docs/product.md` about the
   scenarios of `lab/scenarios/`.
7. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- Changed: `src/core/result.ts` (the constant `MODEL_RULE_START` only)
- Changed: `lab/scenarios.ts`
- Added: `lab/scenarios/short-chaos-failures.json`, `lab/scenarios/short-chaos-latency.json`
- Changed: `README.md`, `docs/architecture.md`, `docs/product.md`
- Changed tests: `tests/lab/scenarios.test.ts`, `tests/lab/documents.test.ts`, `tests/lab/configuration.test.ts`
- Added: `plans/work-item-178.md`

## Tests

- `tests/lab/scenarios.test.ts` (the fake lab keeps the `rule` of each record line, logs the control requests,
  and can answer a control request with a status or with none):
  - Added: `the scenario command holds no copy of the rule texts of the core` (check 5)
  - Added: `a short fault is turned on once, stops after its time, and is turned off once` (check 1)
  - Added: `the end requests of a short fault are sent also after a knock or a failure` (check 2)
  - Added: `a failed request that turns a fault on or off stops the run` (check 2)
  - Added: `a scenario file with a wrong short fault stops the run and writes no result file` (check 3)
  - Added: `the four first scenarios keep their format and their result` (check 4)
  - Changed: `the first scenarios of the repository hold the four known answers` reads at least six scenarios
    and keeps the four of today with their values; its name stays (check 4)
  - Added: `the result of each scenario names the rule, the model, the time limit or the close that decided it` (check 5)
  - Added: `a no-person scenario that the model did not judge is right and says so` (check 6)
  - Added: `the repository holds at least two short faults with the answer no-person` (check 7)
  - Changed: the rows of the existing tests that compare whole rows hold the three new fields.
- `tests/lab/configuration.test.ts`:
  - Changed: `the instruction of the lab names no scenario` counts six scenario files and also reads the paths and
    the bodies of `start`, `end` and `after`, so the new scenarios are checked like the others.
- `tests/lab/documents.test.ts`:
  - Added: `the documents describe the short faults and what decided each action` (check 8)
