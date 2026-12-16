# Intent: each short fault of the lab ends before the agent starts to investigate

Work item: #186. Approval: a person merges the change request that adds this file.

## Goal

Each short fault of the lab ends before the agent starts to investigate. In each run of `short-chaos-failures` and `short-chaos-latency`, the fault has ended before the alert of the run reaches oneknock and the agent. So the agent always investigates a fault that is over, and the known answer `no-person` matches what the agent can see.

## In scope

- **The fault of today.** In the real lab run of 2026-12-16 (commit bb8a63e, 18 runs), the model gave 3 false positives, and each one was a short fault: `short-chaos-failures` once (0.95) and `short-chaos-latency` twice (0.85, 0.9). In each of the three, the agent read the lab while chaos mode was still on. Today `short-chaos-failures` keeps chaos mode on for 15 seconds and sends one `GET /products/1` at each interval, and `ServerErrorShareHigh` fired about 10 seconds into it. `short-chaos-latency` sends five answers of 3 seconds over about 20 seconds. The alert fires at the first evaluation that sees bad answers in two scrapes, while the fault is still on.
- **The timing facts that the new values rest on.** Prometheus reads the lab service every 5 seconds and evaluates the rules every 5 seconds (`lab/prometheus.yml`). The rules have a window of one minute and no clause `for` (`on-call/alert-rules.yml`). Alertmanager waits 1 second (`group_wait`) before it sends a new alert (`lab/alertmanager.yml`). The counters of the lab service keep a request after it ended. A 3-second answer counts in `http_request_duration_seconds_*` only when it has ended. A series with a label value that the lab service has not given since its restart (for example `status="503"`) appears only at the first scrape after its first request. `rate()` needs two samples of a series in the window, so the requests that come before the first sample of a series do not count in a rate. The start time of an alert (`startTime`, from Alertmanager) is the time of the evaluation where it first held, and that evaluation can see only samples that Prometheus has already read.
- **The way, decided here: two bursts, then `end` at once.** While the fault is on, each short fault sends its bad requests at only two moments:
  1. A first burst right after `start`. It gives the series of the bad answers its first sample, and that sample is not counted in a rate.
  2. A pause with no request at all, longer than one scrape interval (5 seconds) with a margin. The plan sets the margin and its reason, at least 1 second. So at least one scrape falls between the bursts, and the scrapes in the pause all hold the same values. Two equal samples give a rate of 0, so no rule fires during the pause.
  3. A second burst. Right after it ends, the command sends `end`, with no pause other than the step that the command needs, and the plan names that step. For `short-chaos-latency`, the burst ends when its slow answer has come.
  The first sample that shows the increase is read after `end`, so the evaluation that fires the alert, and its start time, come after `end`. The alert then reaches Alertmanager and waits `group_wait` before it reaches oneknock and the agent. The plan gives the timeline of each of the two scenarios in seconds: the start, the two bursts, the pause, `end`, the earliest scrape and evaluation that can fire, and how long the alert keeps firing. The plan also says what happens when the lab service already had the series at its restart: with this way, the alert would then fire during the pause. The fields of the result below show that case, and the manual check finds it.
- **The new values of the two scenario files**, `lab/scenarios/short-chaos-failures.json` and `lab/scenarios/short-chaos-latency.json`. The plan sets the numbers. They meet all of the following:
  - The known answer of both stays `no-person`, and `state` stays `short-fault`. `start` still turns chaos mode on with `POST /chaos/enable`: failures with `failure_rate` 1.0 and `error_status` 503, and latency with `failure_rate` 0 and `extra_latency_ms` 3000. `end` still turns it off with `POST /chaos/disable`. The order stays `start`, `requests`, `end`, `after`. The requests stay on `/products` or `/orders`.
  - `short-chaos-failures` still fires `ServerErrorShareHigh`. The second burst has enough entries in `requests` that the share of answers from 500 to 599 stays above 5 percent in the window, with the `after` requests of the command interval. It must stay there long enough for the result of the agent to come while the alert fires: at least 40 seconds after `end`, because one agent run takes 14 to 24 seconds, plus `group_wait` and one scrape and one evaluation. The plan shows the count.
  - `short-chaos-latency` still fires `MeanAnswerTimeHigh` (a mean above 1 second), and it still has no `after`, for the reason in `README.md` today.
  - Neither scenario fires an alert with `severity: critical`, and neither fires an alert that it does not fire today.
  - `stopAfterMs` stays below the default wait of the command, as the test of today checks.
- **A change of the scenario format, because the new values need it.** Today `requests` is sent at each interval of the command (`--interval-ms`, 1000 ms by default), so a short fault cannot hold a pause of more than 5 seconds with no request. A short fault gets an optional field of its own (the plan names it, for example `intervalMs`): a whole number above 0, used for the pauses between the repeats of `requests` while the fault is on. With it, a fault of two bursts is `requests` sent at time 0 and at the interval, and a `stopAfterMs` just above that interval. After `end`, the `after` requests use the interval of the command, as today. A scenario file without the field behaves as today. The field is allowed only in a `short-fault` scenario. A wrong value stops the run with exit code 1, an error that names the file, and no result file, as for the other fields today. The plan may take another form of the field if it says why. It does not change the meaning of the fields of today.
- **The result names the times.** In the result file, each run of a `short-fault` scenario gets two more fields. The plan names them, for example `faultEndedAt` and `alertStartTimes`. The first is the time when the `end` requests were sent: the time after the answer of the last `end` request, as an ISO 8601 text in UTC. This holds also when `end` was sent by the guard after a knock or a failure. The second is the start time (`startTime`) of each alert of the run, from the messages of the run, each one time, in order. A reader can then see in the file that the fault ended first. A run of another state does not get these fields. The fields of today keep their names and their values. The plan says where the command takes the time (for example a method of `Lab` that the fake lab gives, so a test can fix it).
- **Tests with the fake lab** in `tests/lab/scenarios.test.ts`, as listed in the acceptance checks. The tests of today keep their names and stay green. When the format change needs a changed expectation in one of them, the plan names that test and the change.
- **The documents.** The lab part of `README.md` ("Run the lab scenarios"): the new field of a short fault, the new rows of the table of the two scenarios, the two bursts and the pause with their reason (Prometheus scrapes every 5 seconds, and a series needs two samples, so the alert can fire only after `end`), the two new fields of the result, and how a reader checks that the fault ended first. The row "oneknock lab" of `docs/architecture.md` says the same in short, with the choices of the plan, their reasons, and `#186`. `docs/product.md` changes where it describes the short faults, so that it stays true. A test in `tests/lab/documents.test.ts` checks these documents.

## Out of scope

- Other scenarios of `lab/scenarios/` and their known answers.
- The default alert rules (`on-call/alert-rules.yml` and its rule tests), the threshold, the urgent rule, the instruction for the model, and any other value of `lab/configuration.json` or `on-call/configuration.json`.
- `lab/prometheus.yml` (the scrape and evaluation interval stay 5 seconds), `lab/alertmanager.yml`, the compose files, the lab service image, and the core of oneknock (`src/**`).
- The lab agent `lab/agent.ts` and `lab/read-lab.ts`: how the agent investigates is the choice of a team.
- The waits of the command before each run (#181, #183), and the filter on `startTime`.
- A real lab run. A person runs it after the merge.
- The publication of the result.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #12.

## Acceptance checks

Each check proves one sentence of the goal or of the scope. Checks 1 and 2 prove the format change. Check 3 proves the new values of the two scenario files: two bursts, a pause longer than one scrape, and `end` right after the second burst. Check 4 proves the fields of the result. Check 5 proves the documents. Check 6 proves that the product test, the tests of today and the gates still pass. The manual check proves the goal in a real lab run, which only a person can do.

## Automatic checks

1. A short fault with its own interval sends `requests` at that interval until `stopAfterMs`, and then sends `end` one time. After the stop, it sends `after` at the interval of the command. A short fault without the field sends as today.
   test: `tests/lab/scenarios.test.ts::a short fault with its own interval sends its requests at that interval and its after requests at the interval of the command`
2. A scenario file with a wrong value of the new field stops the run with exit code 1, an error that names the file, and no result file. A wrong value is a number that is not whole, a number of 0 or below, or a field in a scenario that is not `short-fault`.
   test: `tests/lab/scenarios.test.ts::a wrong interval of a short fault stops the run and writes no result file`
3. The test runs each of the two short faults of `lab/scenarios/`, as they are in the repository, through the fake lab, and checks the steps. Between `start` and `end`, the requests come in exactly two bursts. Between the bursts there is no request and a pause of at least 6000 ms, one scrape interval of 5000 ms plus the margin of the plan. After the second burst, `end` follows with no pause, or with only the step that the plan names, at most 10 ms. The known answer is `no-person`. `short-chaos-failures` has `after` and `short-chaos-latency` has none.
   test: `tests/lab/scenarios.test.ts::each short fault of the repository sends its requests in two bursts more than one scrape apart and ends right after the second`
4. In the result file, each run of a `short-fault` scenario names the time when `end` was sent and the start time of each alert of its messages, each one time, in order. This holds also when `end` was sent after a knock. A run of a `defect` scenario does not get the two fields.
   test: `tests/lab/scenarios.test.ts::the result of a run of a short fault names the time when the fault ended and the start time of each alert of the run`
5. The lab part of `README.md` and the row "oneknock lab" of `docs/architecture.md` describe the new field, the new values of the two short faults, the two bursts and the pause with their reason, and the two new fields of the result. The row names `#186`.
   test: `tests/lab/documents.test.ts::the documents say that each short fault ends before its alert can fire`
6. The behaviour of the product does not change. The change is in the lab command, the lab scenarios and the documents only, so no scenario of the product test shows it. The product test passes and keeps the answers of all its scenarios. The tests of today, the quality gate and the contract checks pass.
   command: `node product-test/run.ts`
   command: `pnpm test`
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

7. A real lab run with the agent and the model, `node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3`, gives these results:
   - In each run of `short-chaos-failures` and `short-chaos-latency`, the time when `end` was sent is before the start time of each alert of the run.
   - `short-chaos-failures` fires `ServerErrorShareHigh` and `short-chaos-latency` fires `MeanAnswerTimeHigh`, and neither fires an alert with `severity: critical`.
   - The model judges the runs (`modelJudged` is true).
   - The log of the agent shows that it read the lab with chaos mode off.

   who: the engineer who runs the lab, after the merge. The leader then approves the new values, because the two scenarios and their known answers are hers.
   Not automatic: a run needs Docker, the lab service image, Prometheus, Alertmanager, the Claude Code account of the engineer and a model key, which a run of an agent does not have. The timing of the scrapes also shows only in the real lab.
