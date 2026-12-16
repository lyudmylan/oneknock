# Plan: several runs of each lab scenario and how much their results change (#181)

Intent: `intents/work-item-181.md`, checks 1 to 11 (check 12 is manual).

## Steps

1. `src/core/result.ts`: add `modelNumberOf(rule)` beside `modelKnockRule` and `modelQuietRule`. It gives the
   number of the model of a rule of a model message, or `undefined` for another rule. It copies no text: it takes
   the first word after `MODEL_RULE_START` as the number and the last word as the threshold, and gives the number
   only when `modelKnockRule` or `modelQuietRule` of those two numbers gives the same rule back. The texts of the
   rules do not change, and the function names no use case.
2. `lab/scenarios.ts`, the settings (the names of the intent):
   - `--runs` and `LAB_RUNS`: the number of runs of each scenario, a whole number of 1 or more (`/^[1-9][0-9]*$/`);
     another value throws an error that names `runs`, so the command ends with exit code 1 before a run and with no
     result file. With neither, `options.runs` stays out and the command runs each scenario one time.
   - `--prometheus-url` and `LAB_PROMETHEUS_URL`: the address of Prometheus, by default
     `http://127.0.0.1:` and `LAB_PROMETHEUS_PORT` (9090), like the address of the lab service from
     `LAB_SERVICE_PORT`.
   - `--quiet-limit-ms` and `LAB_QUIET_LIMIT_MS`: the limit of the wait for a quiet lab, a whole number, by default
     180000 ms (3 minutes). Reason: the alert rules have a window of one minute and no clause `for`, and Prometheus
     evaluates every 5 seconds, so an alert ends about one minute after the last bad answer; `TargetDown` after the
     new start of the lab service ends at the next scrape. 3 minutes is three windows: room for a slow
     evaluation, and short enough that a lab that does not get quiet stops the run soon.
   - Choice: `runs` and `quietLimitMs` are optional fields of `Options`, and the command takes 1 and 180000 when
     they are left out. Reason: the tests of today build `Options` with `waitMs` and `intervalMs` only, and a run of
     today keeps its meaning with no new field.
3. `lab/scenarios.ts`, the interface `Lab` gets one method, `activeAlerts()`: the names (`alertname`) of the alerts
   that fire or are pending. The real lab reads `GET <prometheus>/api/v1/alerts` and keeps the alerts with the state
   `firing` or `pending`; no answer, or an answer that is not in that format, is an error that stops the run.
4. `lab/scenarios.ts`, the runs:
   - For each scenario in the order of the file names, `runs` runs, one after the other, before the next scenario.
     Each run is the scenario of today: the new start of the lab service, the requests, `start`, `end` and `after`
     of a short fault, the stop and the start for `downtime`, the wait, and the guards.
   - The wait for a quiet lab: after the new start of the lab service and before the stop of `downtime` and the
     requests, the command asks `activeAlerts()`; while it gives a name, it pauses (`--interval-ms`, with
     `lab.pause`, so the time is the sum of the pauses as for the wait) and asks again. When the sum of the pauses
     reaches the limit and an alert still fires, it throws an error that names the scenario, the run and the
     alerts, so `main` gives exit code 1 and writes no result file. It runs before the first run too.
   - Only the messages of the run count: the start of the run is the time of the host (`Date.now()`) when the lab
     is quiet, just before the first request. A message counts when it comes after the start in the record (as
     today) and its `startTime`, read with `Date.parse`, is at or after the start less a margin of 1000 ms. The host
     and the containers share one clock in the lab, so the times compare as they are. Reason of the margin: a
     scrape is stamped with the time it starts, so an answer sent just after the start can sit in a sample stamped
     a moment before it; an alert of a run before started at least one evaluation (5 seconds) before the quiet lab
     was seen, so 1 second does not let it in.
   - `RecordedMessage` holds `startTime`. A new exported function `readRecordText(text)` reads the lines of the
     record for the real lab; a line with no `level`, no `rule`, or no `startTime` that is a time, is an error of the
     record that names the line.
5. `lab/scenarios.ts`, the result:
   - Each run gives `action`, `right`, `decidedBy`, `modelJudged`, `rules` (as `decide` today) and `modelNumbers`
     (`modelNumberOf` of each rule of the run that gives a number, in their order).
   - The row: `name`, `answer`, `action`, `right`, `decidedBy`, `modelJudged`, `rules`, then `runCount`,
     `rightRuns`, `runs`, `modelLowest`, `modelHighest` (`null` when no run has a number). The fields of today, the
     meaning of the intent: `right` and `modelJudged` are true when they are true in each run; `action` and
     `decidedBy` are the value of each run, or `mixed` when the runs differ; `rules` holds the rules of all runs in
     their order. With one run each field has the value of today.
   - The counts: `falsePositives` and `falseNegatives` count the runs; `noPersonScenarios` and
     `noPersonModelJudged` count the scenarios as today; `allRightScenarios` counts the rows with `rightRuns` equal
     to `runCount`; the result holds `runsPerScenario`. The command prints
     `scenarios right in each of their runs: <n> of <m>` after the line of the no-person scenarios.
6. The documents: the lab part of `README.md` ("Run the lab scenarios"), with the paragraph "Known limit" changed,
   the row "oneknock lab" of `docs/architecture.md` with the choices above and `#181`, and the sentence of
   `docs/product.md` about `node lab/scenarios.ts`.
7. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- Changed: `src/core/result.ts` (the function `modelNumberOf` only)
- Changed: `lab/scenarios.ts`
- Changed: `README.md`, `docs/architecture.md`, `docs/product.md`
- Changed tests: `tests/lab/scenarios.test.ts`, `tests/lab/documents.test.ts`
- Added: `plans/work-item-181.md`

## Tests

- `tests/lab/scenarios.test.ts` (the fake lab gives the alerts that fire, from a list of answers, and writes a
  `startTime` on each record line: the time of the line, or the time that the test gives):
  - Added: `each scenario runs the set number of times and each run starts the lab service again` (check 1)
  - Added: `the number of runs comes from a flag or from lab/.env and a wrong value stops the run` (check 2)
  - Added: `with no setting of the runs each scenario runs one time and the result reads as today` (check 3)
  - Added: `the result of a scenario names each run, how many were right, and the lowest and the highest number of the model` (check 4, also `modelNumberOf`)
  - Added: `the counts count each run and the command prints the scenarios right in each of their runs` (check 5)
  - Added: `a run does not start while an alert of a run before still fires` (check 6)
  - Added: `a message of an alert of a run before does not give the next run its action` (check 7, also `readRecordText`)
  - Added: `a wait for a quiet lab that passes its limit stops the run and writes no result file` (check 8)
  - Changed: the two tests of today that compare whole rows with `toEqual` (`a run writes each scenario with its
    known answer and its action and the two counts`, `the result file names the agent of the run when the run has
    one`) hold the new fields of a run of one; their names stay. The late knock of `the requests of a scenario are
    sent again while it waits for the action` gets a `startTime`. The two helpers `quiet` and `knock` of `the result
    of each scenario names the rule, the model, the time limit or the close that decided it` give a message with no
    `startTime`, which the fake lab fills; their values do not change.
- `tests/lab/documents.test.ts`:
  - Added: `the documents describe the runs of each scenario and the fields of their result` (check 9)
