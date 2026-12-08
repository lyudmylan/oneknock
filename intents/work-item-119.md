# Intent: one command runs the lab scenarios and writes the count of false positives and of false negatives

Work item: #119. Approval: a person merges the change request that adds this file.

## Goal

One command runs the scenarios of the on-call use case in the lab, from alert to action, compares each action with the known answer of its scenario, and writes the count of false positives and the count of false negatives as they are.

## In scope

- The command is `node lab/scenarios.ts <folder> <result file>` (no change of `package.json`, which is closed to an agent run). The code of the command is `lab/scenarios.ts`. The folder of the scenarios is an input, so scenarios can live outside the repository; where the unseen scenarios live stays an open point of the group #12, and this work item does not decide it. The settings of the lab (the address of the lab service, the address of Docker Compose project, the record file of oneknock, the wait for the action) come from flags or from `lab/.env`; the command holds no secret.
- A scenario is one JSON file: its name, its known answer (`person` or `no-person`), what happens to the lab service (the healthy state, a seeded defect, or full downtime), and the requests to send. The format is checked when the command reads the folder; a file that does not hold the format stops the run with an error that names the file, and no result file is written.
- For each scenario, in the order of the file names, the command: (1) starts the lab service again from outside the container (`docker compose start` after a stop, or a new container), because only a new start sets the counters and the stock back; (2) sends the requests of the scenario to the lab service itself, for as long as the scenario runs, since the lab service sends no requests to itself and a seeded defect shows only when requests reach it; (3) for full downtime, stops the container from outside and starts it again after the scenario; (4) waits for the action of oneknock, at most for the wait of the settings; (5) reads the record file of oneknock for the messages of that scenario; (6) compares the action with the known answer.
- Choice of the plan, open to the leader: the command sends the requests, and the lab holds no separate source of requests. The seeded defect D1 is `GET /products/3`; D2 is `POST /orders` with the body `{"product_id": 4, "quantity": 1}`; the healthy state is `GET /products/1`, which succeeds; full downtime is a stop of the container. These values are data in the scenario files, not in the code of the command.
- The action is `knock` when the record holds a message with the level `knock` for the scenario, and `no-knock` otherwise (a quiet message or no message). A false positive is a knock for a scenario whose known answer is `no-person`. A false negative is a scenario whose known answer is `person` and whose action is `no-knock`.
- One result file, JSON, with the scenarios (name, known answer, action, and whether it is right), the count of false positives and the count of false negatives, and a field that says the run had no agent that investigates, so each event ended at the time limit. The command changes no number. It prints both counts, and a count above zero is printed as it is; the exit code is 0 when each scenario ran and 1 when a scenario could not run (the lab is not up, the record cannot be read).
- The repository gets the first scenarios in `lab/scenarios/`: one for D1, one for D2, one for full downtime, one for the healthy state. Choice of the plan, open to the leader: the known answers are `person` for D1, D2 and full downtime, and `no-person` for the healthy state.
- The access to the lab is behind an interface (the lab service, the control of the container, the record), so the tests replace it with no Docker and no model. The real one uses `docker compose` and HTTP.
- `README.md`, `docs/architecture.md` (the row "oneknock lab") and `docs/product.md` say how to run the command, what the scenario format is, how to read the result file, that a run with no agent ends each event at the time limit, and that the scenarios in the repository are the first ones.

## Out of scope

- The published result of the first version, and the work to bring each count to zero: they need real runs with the agent that investigates and with a model.
- The measurement of the agent for the default of the time limit.
- The comparison of the two models.
- Where the unseen scenarios live (open point of the group #12).
- A change of the core of oneknock, of the configuration file, of the alert rules, or of the event format.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #12.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The command reads a folder of scenarios, runs each against a lab that the test replaces, and writes one result file with each scenario, its known answer, its action, and the two counts.
   test: `tests/lab/scenarios.test.ts::a run writes each scenario with its known answer and its action and the two counts`
2. A knock for a scenario that needs no person counts as a false positive, and a scenario that needs a person and gets no knock (a quiet message or no message) counts as a false negative; right answers count as neither.
   test: `tests/lab/scenarios.test.ts::a knock for a healthy scenario is a false positive and a missing knock for a defect is a false negative`
3. The command starts the lab service again before each scenario, sends the requests of the scenario while it runs, and for full downtime stops the container and starts it again after the scenario.
   test: `tests/lab/scenarios.test.ts::the lab service is started again before each scenario and full downtime stops and starts the container`
4. The command changes no number and hides no count: the counts in the file equal the counts of the scenario results, and a count above zero is in the printed output and the exit code is 0.
   test: `tests/lab/scenarios.test.ts::a count above zero is written and printed as it is`
5. The result file says that the run had no agent, and the wait for the action has a limit so a run does not hang.
   test: `tests/lab/scenarios.test.ts::the result file says the run had no agent and the wait for the action ends at its limit`
6. A scenario file that does not hold the format, or a lab that cannot run a scenario, stops the run with an error that names the cause and gives exit code 1, and no result file holds partial counts as if complete.
   test: `tests/lab/scenarios.test.ts::a wrong scenario file stops the run and writes no result file`
7. The scenarios in `lab/scenarios/` are one for D1, one for D2, one for full downtime and one for the healthy state, with the known answers of the plan, and the folder can be any other folder.
   test: `tests/lab/scenarios.test.ts::the first scenarios of the repository hold the four known answers`
8. The documents say how to run the command, the scenario format, how to read the result file, and that a run with no agent ends each event at the time limit.
   test: `tests/lab/documents.test.ts::the documents say how to run the lab scenarios and how to read the result`
9. The product test of the core stays green; no scenario of it changes, because the core does not change.
   command: `node product-test/run.ts`
10. The settings of the lab (the address of the lab service, the address of Docker Compose project, the record file, the wait) come from flags or from `lab/.env`, and a flag overrides `lab/.env`.
    test: `tests/lab/scenarios.test.ts::the settings of the lab come from flags or from lab/.env`
11. The quality gate and the contract checks pass, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
    command: `charter-check all charter.toml`

## Manual checks

12. The engineer who runs the lab runs the command one time with the agent that investigates and reads the result file. who: the engineer who runs the lab. Not automatic: the agent runs with the login of the engineer, and a run needs Docker and a model.
