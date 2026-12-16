# Plan: the restart of the lab service between runs raises no alert in the next run (#183)

Intent: `intents/work-item-183.md`, checks 1 to 6.

## Steps

1. `lab/scenarios.ts`, the interface `Lab`: two new methods.
   - `serviceUp(): Promise<ServiceSample | undefined>`: the last sample of `up` of the lab service that Prometheus
     holds, `{ time, up }` (the time in milliseconds since 1970, `up` true for the value 1), or undefined when
     Prometheus holds none.
   - `lastRuleEvaluation(): Promise<number | undefined>`: the time of the last evaluation of the alert rules, in
     milliseconds, or undefined when Prometheus reports no group of rules.
2. `lab/scenarios.ts`, `runScenario`: after `restartService()` it takes the time of the restart, `Date.now()`, and
   calls a new function `waitForService`, then `waitForQuietLab` of #181, then takes the start of the run.
   `waitForService` asks `serviceUp` until the sample has `up` true and a time after the time of the restart; then it
   asks `lastRuleEvaluation` until the time is after the time of that sample. Each answer that does not end the wait
   is followed by a pause of `intervalMs`, and the time of the wait is the sum of the pauses, as in the other waits.
3. The comparison of the times: strict, `>`, with no margin. Reason: the host and the containers share one clock
   (README); Prometheus stamps a scrape with the time it starts, so a sample that started before the health check
   answered is not after the restart and the wait takes the next scrape, 5 seconds later; an evaluation at the same
   millisecond as the scrape may not see its sample yet, so it must be later. Each error of the comparison costs one
   more scrape or evaluation, never a run that starts too early.
4. The limit: the same setting as the wait for a quiet lab, `--quiet-limit-ms` or `LAB_QUIET_LIMIT_MS`, by default
   180000 ms, counted on its own for steps 2 and 3 together. Reason: both waits wait for cycles of Prometheus of
   5 seconds, the limit is many cycles, and no new flag keeps the settings of a run of today. A wait that passes it
   throws an error that names the scenario, the run, and what Prometheus did not show: `no sample of the lab service
   up after its restart` or `no evaluation of the alert rules after the sample of the lab service up`; `main` then
   gives exit code 1 and writes no result file, as today.
5. `lab/scenarios.ts`, `realLab`: a helper that asks the API of Prometheus and throws `Prometheus gave no answer in
   its format at <address>` on a failure, used by `activeAlerts` too.
   - `serviceUp`: the instant query `up{job="lab-service"}[1m]` at `/api/v1/query`. The range selector gives the
     samples with the times of their scrapes (an instant query of `up` would give the time of the query). It takes
     the last sample over the series; an answer with no matrix, or a sample that is not a pair of a time and a value,
     is not in the format.
   - `lastRuleEvaluation`: `/api/v1/rules?type=alert`, the earliest `lastEvaluation` over the groups, so each group
     was evaluated after the sample. A group with no `lastEvaluation` that is a time is not in the format.
6. The comment at the head of `lab/scenarios.ts` names the wait for the lab service after its restart (#183).
7. The tests (below), with a fake Prometheus in the `FakeLab` of `tests/lab/scenarios.test.ts`: `ups` and
   `evaluations` give the answers, in order, after each restart; while one is set, each call is in the log. By
   default each restart gives a sample of up after it and an evaluation after the sample, with no log line, so the
   tests of today keep their steps.
8. The documents: the lab part of `README.md` ("Run the lab scenarios", how the runs are kept apart), the row
   "oneknock lab" of `docs/architecture.md` (the fact, the choices of steps 3 to 5 with their reasons, `#183`), and
   the sentence of `docs/product.md` about the wait before each run.

## Files

- `lab/scenarios.ts`
- `tests/lab/scenarios.test.ts`
- `tests/lab/documents.test.ts`
- `README.md`
- `docs/architecture.md`
- `docs/product.md`
- `plans/work-item-183.md`

## Tests

- `tests/lab/scenarios.test.ts::a run waits until Prometheus has seen the lab service up after its restart`
  (check 1): no sample, a sample with the value 0 and a sample of up from before the restart each keep the run
  waiting; the requests come after the sample of up after the restart.
- `tests/lab/scenarios.test.ts::a run waits for one evaluation of the rules after the lab service is up and for the
  end of the alert of the restart` (check 2): an evaluation before the sample keeps the run waiting; then
  `TargetDown` pending and firing keep it waiting; the requests come when it ends.
- `tests/lab/scenarios.test.ts::an alert that the restart of the lab service raises does not give the next run its
  action` (check 3): three runs of a `no-person` scenario; each restart raises `TargetDown`, whose knock lands in the
  record after the start of the run with a `startTime` in the wait after the restart (the clock of the test is
  faked, and a pause moves it); each run gets the quiet message of its own requests, and the urgent rule is not in
  its `rules`.
- `tests/lab/scenarios.test.ts::a wait for the lab service after its restart that passes its limit stops the run and
  writes no result file` (check 4): exit code 1, the error names the scenario, the run and what Prometheus did not
  show, for both steps; no result file; and an answer of Prometheus out of its format, through `realLab` against a
  local server, stops with an error.
- `tests/lab/documents.test.ts::the documents say that a run waits until Prometheus has seen the lab service up after
  its restart` (check 5).
