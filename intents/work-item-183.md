# Intent: the restart of the lab service between runs raises no alert in the next run

Work item: #183. Approval: a person merges the change request that adds this file.

## Goal

A restart of the lab service between runs raises no alert in the next run: in a lab run with several runs of a scenario, the restart of the lab service at the start of a run gives that run no alert and no knock, and the action of each run comes only from what its scenario does.

## In scope

- **The fault.** `runScenario` in `lab/scenarios.ts` calls `restartService()`, then `waitForQuietLab()`, then takes the start time of the run. Prometheus reads its targets and evaluates its rules every 5 seconds (`lab/prometheus.yml`), so the check for a quiet lab can come before Prometheus has seen the restart. `TargetDown` (`up == 0`, severity `critical`, no clause `for`) then starts after the start of the run, the filter on `startTime` keeps it, and the rule "an urgent event gets a knock" gives the run a knock that its scenario did not cause. The real lab run of 2026-12-16 had 2 such false positives in 18 runs (`short-chaos-failures` and `short-chaos-latency`).
- **The wait for the lab service after the restart.** In `lab/scenarios.ts`, after `restartService()` and before the wait for a quiet lab, a run waits until Prometheus has seen the lab service up again after the restart, and after that one evaluation of the alert rules. Only then does the wait for a quiet lab of #181 run, so a `TargetDown` that the restart raised is pending or firing at that time and the run waits until it ends; then the run takes its start time. The way, decided here; the plan sets the names and the details:
  1. The command takes the time of the restart when `restartService()` returns (the lab service answered its health check).
  2. It waits until Prometheus holds a sample of `up` for the lab service with the value 1 whose time is after the time of the restart (the query API of Prometheus, `/api/v1/query`, at the address of `--prometheus-url` or `LAB_PROMETHEUS_URL` of today; the plan names the query, for example `up{job="lab-service"}`). A sample with the value 0, or one whose time is before the restart, does not end the wait.
  3. It then waits until the alert rules were evaluated after the time of that sample (for example, `lastEvaluation` of the groups of the rules API, `/api/v1/rules`, after the time of the sample; the plan may take another way when it says why it shows one evaluation after the sample).
  4. Then the wait for a quiet lab of today, and then the start time of the run.
  The `Lab` interface gets the method or the methods for steps 2 and 3 (for example, the time of the last sample of `up` of the lab service with the value 1, and the time of the last evaluation of the rules); the real lab reads them from Prometheus, and the fake lab of the tests gives them. The host and the containers share one clock in the lab, as the README says today; the plan says how the times are compared and the margin, if it takes one, with its reason.
- **The limit of the wait.** The wait of steps 2 and 3 has a limit, and the time of a run is the sum of the pauses, as today. The plan decides whether it shares the limit of the wait for a quiet lab (`--quiet-limit-ms`, `LAB_QUIET_LIMIT_MS`, 180000 ms) or has a setting of its own, and gives the reason. A wait that passes its limit stops the command with exit code 1, an error that names the scenario, the run and what Prometheus did not show (no sample of the lab service up after the restart, or no evaluation after it), and no result file, as a wait for a quiet lab that passes its limit does today. An answer of Prometheus that is not in its format stops the command with an error, as for the API of alerts today.
- **An alert that the restart raises does not count for the run that follows.** Because the run takes its start time only after Prometheus has seen the lab service up, has evaluated the rules after it, and reports no alert that fires or is pending, an alert of the restart, such as `TargetDown`, starts before the start of the run, and the filter on `startTime` of #181 keeps its messages (a knock, a quiet message when it closes) out of the run.
- **Tests with the fake lab** in `tests/lab/scenarios.test.ts`. The fake lab gets a fake Prometheus: after a restart, for a short time it reports no sample of the lab service up after the restart (the target is down), then it reports `TargetDown` as pending or firing, then the sample of up and an evaluation after it, then no alert. The run waits through it and does not send its requests before; a knock of `TargetDown` whose `startTime` is in that time does not give the run its action and is not in its `rules`. The tests of today stay green with their names; the fake lab of today gives, by default, a sample of up and an evaluation after each restart, so the tests that do not look at the restart keep their behaviour.
- **The documents.** The lab part of `README.md` ("Run the lab scenarios"), where it says how the runs are kept apart: the wait for the lab service after the restart (a sample of `up` after the restart, then one evaluation of the rules), why (Prometheus reads the target and evaluates every 5 seconds, so a check for a quiet lab right after the restart can come before Prometheus has seen it, and `TargetDown` then starts in the run), its limit, and that an alert of the restart does not count for the run. The row "oneknock lab" of `docs/architecture.md`: the same fact in short, the choices of the plan with their reasons, and `#183`. The sentence of `docs/product.md` about the wait before each run ("Before each run the command waits until no alert fires") says also that it waits until Prometheus has seen the lab service up again after its restart, because it becomes stale. A test in `tests/lab/documents.test.ts` checks these documents.

## Out of scope

- A change of the default alert rules `on-call/alert-rules.yml` (also of `TargetDown`), of the threshold, of the instruction for the model, of the urgent rule, or of any other value of `lab/configuration.json` or `on-call/configuration.json`.
- A change of the scenarios of `lab/scenarios/` or of their known answers.
- A change of `lab/prometheus.yml` (the interval of scrape and evaluation stays 5 seconds), of the compose files, of `lab/agent.ts`, of `lab/read-lab.ts`, or of the core of oneknock (`src/**`).
- A reset of Alertmanager or of the state of oneknock between runs, and a restart of Prometheus, Alertmanager or oneknock.
- A real lab run. A person runs it after the merge.
- The numbers of the model that come after the end of a run.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #12.

## Acceptance checks

Each check proves one sentence of the goal or of the scope. Checks 1 and 2 prove the wait for the lab service after the restart. Check 3 proves that an alert of the restart does not give the run its action. Check 4 proves the limit of the wait. Check 5 proves the documents. Check 6 proves that the product test, the tests of today and the gates still pass. The manual check proves the goal in a real lab run, which only a person can do.

## Automatic checks

1. After the restart of the lab service, a run does not send its requests while the fake Prometheus reports no sample of the lab service up whose time is after the restart: a sample with the value 0, or a sample of up from before the restart, does not end the wait.
   test: `tests/lab/scenarios.test.ts::a run waits until Prometheus has seen the lab service up after its restart`
2. After the sample of up after the restart, the run waits for one evaluation of the rules after that sample and then for a quiet lab: a `TargetDown` that the fake Prometheus reports as pending or firing at that time keeps the run waiting, and the run sends its requests only when it ends.
   test: `tests/lab/scenarios.test.ts::a run waits for one evaluation of the rules after the lab service is up and for the end of the alert of the restart`
3. With several runs of a scenario with the answer `no-person`, a `TargetDown` that each restart raises, whose message in the record is a knock with a `startTime` in the wait after the restart, gives no run a knock: each run gets the action of its own requests, and the rule of the urgent event is not in the `rules` of a run.
   test: `tests/lab/scenarios.test.ts::an alert that the restart of the lab service raises does not give the next run its action`
4. A wait for the lab service after the restart that passes its limit stops the command with exit code 1, an error that names the scenario, the run and what Prometheus did not show, and writes no result file.
   test: `tests/lab/scenarios.test.ts::a wait for the lab service after its restart that passes its limit stops the run and writes no result file`
5. The lab part of `README.md`, the row "oneknock lab" of `docs/architecture.md` and `docs/product.md` describe the wait for the lab service after its restart, its reason and its limit, and that an alert of the restart does not count for the run.
   test: `tests/lab/documents.test.ts::the documents say that a run waits until Prometheus has seen the lab service up after its restart`
6. The behaviour of the product does not change: the change is in the lab command only, so no scenario of the product test shows it, and the product test passes and keeps the answers of all its scenarios. The tests of today, the quality gate and the contract checks pass, with the documents changed.
   command: `node product-test/run.ts`
   command: `pnpm test`
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

7. A real lab run with the agent and the model, `node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3`, gives no run a knock by the rule of the urgent event from a `TargetDown` of the restart: the `rules` of the runs of `short-chaos-failures`, `short-chaos-latency` and `healthy` hold no knock of the urgent rule, and the log of the agent shows no investigation of `TargetDown` outside the `downtime` scenario. who: the engineer who runs the lab, after the merge. Not automatic: a run needs Docker, the lab service image, the Claude Code account of the engineer and a model key, which a run of an agent does not have, and the fault depends on timing.
