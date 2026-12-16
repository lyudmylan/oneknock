# Intent: several runs of each lab scenario and how much their results change

Work item: #181. Approval: a person merges the change request that adds this file.

## Goal

A person can run each lab scenario a set number of times in one run of the scenario command, and the result shows how much the action and the number of the model change between the runs of one scenario.

## In scope

- **The setting of the number of runs.** `lab/scenarios.ts` reads the number of runs of each scenario from a flag, `--runs`, or from `lab/.env`, `LAB_RUNS`, like the other settings: the flag wins over the file. The value is a whole number of 1 or more; another value stops the command with an error that names the setting, exit code 1, and no result file. Without the setting, each scenario runs one time, as today. Choice of the plan: the names `--runs` and `LAB_RUNS`. The plan may take other names when it says why; the tests and the README then use them.
- **The order of the runs.** For each scenario, in the order of the file names, the command runs it the set number of times, one run after the other, before the next scenario. Each run is a whole scenario of today: it starts the lab service again, sends the requests (with `start`, `end` and `after` of a short fault, and the stop and start of the container for `downtime`), waits at most the wait for the action, and reads the record. The guards of today (the `end` requests of a short fault, the start of a stopped container) hold for each run.
- **No alert of one run reaches the next run.** Each run is kept apart from the run before it, also when the run before is of another scenario, so the known limit of today ("an alert of one scenario can be still firing when the next one starts") ends. The way, decided here; the plan sets the values and the names:
  1. **A wait for a quiet lab before each run.** After the new start of the lab service and before the requests of the run, the command waits until Prometheus reports no alert that fires or is pending (its API of alerts, `/api/v1/alerts`, on the address of `LAB_PROMETHEUS_PORT`, by default port 9090; a flag and a value of `lab/.env` for the address, like the other settings). The wait has a limit, a setting of its own with a default that the plan sets and gives the reason of (the alert rules have a window of one minute, so an alert ends about one minute after the last bad answer). A wait that passes its limit stops the command with exit code 1, an error that names the scenario and the alerts that still fire, and no result file: a run that starts with an alert still firing gives no event of its own, and its action would not be its own. The `Lab` interface gets one method for this (for example, the names of the alerts that fire or are pending); the fake lab of the tests gives them.
  2. **Only the messages of the run count.** A run counts only the messages of the record after its start whose `startTime` (the start of the alert, from Alertmanager) is at or after the start of the run. A message of an event of a run before, for example a quiet message when its event closes after the wait for a quiet lab, or a late knock at the time limit, is not a message of the run and does not give it its action. `RecordedMessage` reads `startTime` from each line of the record, and a line with no `startTime` is an error of the record, as a line with no `rule` is today. The plan says how the time of the start of the run and the times of the record are compared (the host and the containers share one clock in the lab), and the margin, if it takes one, with its reason.
  The wait for a quiet lab runs also before the first run of the command, so an alert from before the command does not reach it. The plan may take another way when it says why the way above does not hold, and the way it takes keeps both properties: a run does not start while an alert of a run before fires, and a message of a run before does not give a run its action.
- **The result of each scenario.** The row of each scenario in the result file names:
  - `runCount`: the number of its runs, and `rightRuns`: how many of them were right;
  - `runs`: a list with one entry for each run, in order, each with `action`, `right`, `decidedBy`, `modelJudged`, `rules` (as today for one scenario), and `modelNumbers`: the numbers of the model of the messages of the run, in their order, an empty list when the model gave none;
  - `modelLowest` and `modelHighest`: the lowest and the highest number of the model over all the runs of the scenario, or `null` when the model gave no number in any run.
  The command reads the number of the model from the text of the rule of a model message (`modelKnockRule` and `modelQuietRule` in `src/core/result.ts`). It takes the form from the core and does not copy the texts: when the core gives no way to read the number back from a rule, the plan may add a function beside `modelKnockRule` and `modelQuietRule` in `src/core/result.ts` that does, with no change of the texts of the rules and no use-case word.
- **The fields of today keep their meaning.** The row keeps `name`, `answer`, `action`, `right`, `decidedBy`, `modelJudged` and `rules`. With one run, each of them has the value of today, so a result of one run reads as today. With more than one run: `right` is true when each run was right; `modelJudged` is true when the model judged in each run; `action` and `decidedBy` are the value of each run when all the runs have the same one, and `mixed` otherwise; `rules` holds the rules of all the runs in their order. Choice of the plan, open to the leader at the merge: the meaning of these fields for more than one run; the plan may take another one when it says why, and with one run each field keeps the value of today in each case.
- **The counts.** `falsePositives` and `falseNegatives` count each run, as they are: a run with the answer `no-person` and a knock, and a run with the answer `person` and no knock. With one run, they are the counts of today. `noPersonScenarios` stays the number of scenarios with the answer `no-person`, and `noPersonModelJudged` the number of them with `modelJudged` true. One more count, `allRightScenarios`: the scenarios that were right in each of their runs, and the result file holds `runsPerScenario`, the setting of the run. The command prints one more line, `scenarios right in each of their runs: <n> of <m>`, with the lines of today. The command changes no number.
- **The documents.** The lab part of `README.md` ("Run the lab scenarios"): the setting of the runs, its flag and its value of `lab/.env` and its default; that each run starts the lab service again; the wait for a quiet lab before each run, its settings and its limit, and that only the messages of the run count; the fields `runCount`, `rightRuns`, `runs`, `modelNumbers`, `modelLowest`, `modelHighest`, the meaning of the fields of today for more than one run, the count `allRightScenarios` and the printed line; and the command of a real lab run with 3 runs of each scenario: `node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3`, with the reason of the wait (a knock at the time limit of 600 seconds is still seen) and the rough time of such a run. The paragraph "Known limit" changes to say what the wait for a quiet lab does, because it becomes stale; the advice of one scenario for each folder is no longer needed. The row "oneknock lab" of `docs/architecture.md`: the same facts in short, the choices of the plan with their reasons, and `#181`. The sentence of `docs/product.md` about the command `node lab/scenarios.ts`: it says that each scenario can run a set number of times and what the result shows of the runs, because it becomes stale.
- **Tests** in `tests/lab/scenarios.test.ts` with the fake lab of the scenario command, and in `tests/lab/documents.test.ts` for the documents. The fake lab gives the alerts that fire and the `startTime` of each record line. The tests of today stay green; when one of them reads a field whose meaning holds, it is not changed, and its name stays the same.

## Out of scope

- New scenarios, and a change of a known answer or of a file of `lab/scenarios/`.
- A change of the default alert rules `on-call/alert-rules.yml`, of the threshold, of the instruction for the model, or of any other value of `lab/configuration.json` or `on-call/configuration.json`.
- A real lab run. A person runs it after the merge, because it needs Docker and a model key.
- The publication of the result, and a judgement of how much change between runs is too much.
- A reset of Alertmanager or of the state of oneknock between runs, and a restart of Prometheus, Alertmanager or oneknock: the wait for a quiet lab and the `startTime` of the messages keep the runs apart.
- An early end of the wait for a scenario with no knock: each run waits the full wait, as today.
- A change of the agent of the lab `lab/agent.ts`, of the reader `lab/read-lab.ts`, of the compose files, or of the behaviour of the core of oneknock. The core may only get a function that reads the number of the model back from the text of its rule, as said above.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #12.

## Acceptance checks

Each check proves one sentence of the goal or of the scope. Checks 1 to 3 prove the setting and the order of the runs, and that one run keeps the result of today. Checks 4 and 5 prove what the result shows of the runs and the counts. Checks 6 to 8 prove that the runs are kept apart. Check 9 proves the documents. Checks 10 and 11 prove that the product test, the tests of today and the gates still pass. The manual check proves the real run, which only a person can do.

## Automatic checks

1. With 3 runs, each scenario runs 3 times, one run after the other, before the next scenario, and the lab service starts again before each run; a `downtime` run stops and starts the container and a short fault is turned on and off in each run.
   test: `tests/lab/scenarios.test.ts::each scenario runs the set number of times and each run starts the lab service again`
2. The number of runs comes from the flag or from `lab/.env`, the flag wins, and with neither it is 1; a value that is not a whole number of 1 or more stops the command with an error that names the setting and writes no result file.
   test: `tests/lab/scenarios.test.ts::the number of runs comes from a flag or from lab/.env and a wrong value stops the run`
3. With no setting of the runs, each scenario runs one time, and each field of today in the result has the value of today, with `runCount` 1 and one entry in `runs`.
   test: `tests/lab/scenarios.test.ts::with no setting of the runs each scenario runs one time and the result reads as today`
4. The row of a scenario names the number of runs, how many were right, for each run its action, `decidedBy`, `modelJudged`, its rules and its numbers of the model, and the lowest and the highest number of the model over the runs (`null` when the model gave none); with runs that differ, `action` and `decidedBy` are `mixed` and `right` is false.
   test: `tests/lab/scenarios.test.ts::the result of a scenario names each run, how many were right, and the lowest and the highest number of the model`
5. The counts of false positives and false negatives count each run; `allRightScenarios` counts the scenarios right in each of their runs, and the command prints `scenarios right in each of their runs: <n> of <m>`.
   test: `tests/lab/scenarios.test.ts::the counts count each run and the command prints the scenarios right in each of their runs`
6. A run does not start its requests while the fake lab says an alert fires or is pending; it starts when the alerts end, and the wait for a quiet lab runs before the first run too.
   test: `tests/lab/scenarios.test.ts::a run does not start while an alert of a run before still fires`
7. A message of the record whose `startTime` is before the start of a run, such as a late knock of the run before, does not give the run its action and is not in its `rules`; a line of the record with no `startTime` is an error of the record.
   test: `tests/lab/scenarios.test.ts::a message of an alert of a run before does not give the next run its action`
8. A wait for a quiet lab that passes its limit stops the command with exit code 1, an error that names the scenario and the alerts that still fire, and writes no result file.
   test: `tests/lab/scenarios.test.ts::a wait for a quiet lab that passes its limit stops the run and writes no result file`
9. The lab part of `README.md`, the row "oneknock lab" of `docs/architecture.md` and `docs/product.md` describe the setting of the runs, the wait for a quiet lab, the fields of the result of the runs, the new count, and the command of a real lab run with 3 runs of each scenario.
   test: `tests/lab/documents.test.ts::the documents describe the runs of each scenario and the fields of their result`
10. The product test of the core stays green; no scenario of it changes. The scenarios `23-model-number-above-threshold-knock.json` and `24-model-number-below-threshold-quiet-message.json` show the rules of the model that hold the number the lab reads back: a number at or above the threshold gives a knock, and a number below it gives a quiet message, each with the number in its rule.
    command: `node product-test/run.ts`
11. The tests of today, the quality gate and the contract checks pass, with the documents changed.
    command: `pnpm test`
    command: `charter-gate quality --contract charter.toml`
    command: `charter-check all charter.toml`

## Manual checks

12. A real lab run with the agent and the model, `node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3`, runs each scenario 3 times with no error of the wait for a quiet lab, and the result names for each scenario its 3 runs, how many were right, and the lowest and the highest number of the model; the leader reads how much the action and the number change. who: the engineer who runs the lab, after the merge. Not automatic: a run needs Docker, the lab service image, the Claude Code account of the engineer and a model key, which a run of an agent does not have.
