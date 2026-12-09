# Intent: in a lab run, an agent on Claude Code investigates each alert

Work item: #162. Approval: a person merges the change request that adds this file.

## Goal

In a lab run, an agent on Claude Code investigates each alert and sends its steps and its result to oneknock, so the lab run tests the full path: an alert, an investigation by the agent, a judgement, and a knock or a quiet message.

## In scope

- A program of the lab, `lab/agent.ts`, started with `node lab/agent.ts` on the host of the engineer. It listens for the webhook calls of Alertmanager at the address of `LAB_AGENT_URL` (by default port 9000, path `/alerts`). Alertmanager reaches it from its container through `host.docker.internal` (the `extra_hosts` line of `lab/compose.yaml` already exists). The address that the program binds is a choice of the plan with a reason: it must be reachable from the Alertmanager container, and the documents say which address it binds and that it checks no token.
- The program answers each call of Alertmanager at once (200 for a body in the webhook format of Alertmanager, 400 for a body that is not), and does not wait for a run. It reads each alert of the group of a call.
- For each new firing alert, the program starts one run of Claude Code in headless mode (`claude -p <prompt>`). The prompt holds the identity of the event in the form that oneknock gives it: the `fingerprint` of the alert, the identity of the format `alertmanager` of `src/format/alertmanager.ts`, written once, as a whole word, so that the endpoint `/claude-code` joins the run to its event. The prompt also holds the labels and the annotations of the alert, and it names no other identity, no scenario and no seeded defect.
- The run uses the four HTTP hooks of the README section "Connect an agent on Claude Code" (`UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`, `Stop`), each with the same form as the README, and only the address of oneknock changed to the address of the lab (from a setting, by default `http://127.0.0.1:` and the port `ONEKNOCK_PORT`, path `/claude-code`). The token of the agent is `ONEKNOCK_TOKEN` in the environment of the run. The program gives the hooks to the run with a settings file that it writes outside the repository (for example in a temporary folder) and passes with the flag of Claude Code for a settings file; it writes nothing under `.claude/` and changes no settings of Claude Code of the engineer. The run starts in a working folder outside the repository, so the settings and the instructions of this repository do not reach it.
- The environment of the run holds `ONEKNOCK_TOKEN` and what Claude Code needs to run; it does not hold `ONEKNOCK_CLAUDE_API_KEY`, `ONEKNOCK_TOKENS`, `LAB_ALERT_TOKEN` or `POSTGRES_PASSWORD`.
- One event at a time: while a run is in work, a new firing alert waits in a queue in the order of arrival, and its run starts after the run before it ends. An alert whose identity and start time (`fingerprint` and `startsAt`) are in work, in the queue, or already had a run in this process starts no run. An alert with the status `resolved` starts no run, and it removes a waiting alert of the same identity and start time from the queue.
- The tools of the run. The run allows only tools that read the lab: the lab service and Prometheus on the loopback address, at the ports of `LAB_SERVICE_PORT` and `LAB_PROMETHEUS_PORT`. The plan names the allowed tools exactly (for example patterns of `curl` with the method GET to those two addresses only), with a reason, and the run allows no tool that changes a file or a service: no `Edit`, `Write`, `NotebookEdit`, no free shell, no request to another address. The arguments of the run name the allowed tools and a permission mode in which a tool that is not allowed is refused, not asked for. This is a choice open to the leader.
- A time limit for one run, a setting in seconds with a default that the plan proposes with a reason. It is below the time limit of the lab configuration (`timeLimitSeconds` of `lab/configuration.json`, 600 seconds): the program reads that value at the start and refuses to start, with exit code 1 and an error that names the setting, when the limit is not below it. A run that passes the limit is ended, and the next alert of the queue starts. This is a choice open to the leader.
- One log line for each alert, on the standard output: `started` (with the identity, when its run starts), `repeat`, or `resolved`. A line for the end of a run (ended, time limit, failure to start) is allowed; the plan names its form. No line holds a token.
- The path of the Claude Code command is a setting (default `claude`), so the tests replace it with a fake Claude Code. The access to the runs is an interface that the tests can replace, like the interface `Lab` of `lab/scenarios.ts`. No test starts the real Claude Code.
- The settings of the program come from flags or from the environment and `lab/.env`, the way `lab/scenarios.ts` reads them. `lab/example.env` names each new setting with a comment (`ONEKNOCK_TOKEN` with a `change-me` value and a comment that it is a token of the sender `agent`, or one of `ONEKNOCK_TOKENS`; the time limit of a run; the command of Claude Code), and says that the program uses the Claude Code account of the engineer: the login of Claude Code on the host, and that each run counts on that account.
- The scenario command `lab/scenarios.ts` gets one option (a flag and a setting) that names the agent of the run, for example `claude-code`. With it, the result file writes that agent in the field `agent` with a note that an agent investigated each alert; without it, the result file stays as today, with `agent: "none"` and its note. The command keeps its other behaviour.
- The documents: the README section "Start the lab" (step 3 and a step to start `node lab/agent.ts`), the section "Run the lab scenarios", the row "oneknock lab" of `docs/architecture.md` (the program, its tools, its time limit, the queue, the address it binds, and the choices with their reasons), and the lab item of `docs/product.md` where a sentence becomes stale (the files of `lab/` are a code path of the contract).

## Out of scope

- The model that judges the result: the work item #161. The lab configuration `lab/configuration.json` does not change.
- An agent for a real team, an agent that changes something to repair a fault, and a tool of the run that writes.
- A start of the program inside a compose file of the lab: `lab/compose.yaml`, `lab/compose.oneknock.yaml`, `lab/alertmanager.yml`, the root `compose.yaml` and the `Dockerfile` do not change.
- A change of the code of oneknock: `src/**` does not change. The hooks, the endpoint `/claude-code` and the matching of the prompt stay as they are.
- A new or changed lab scenario, and a new or changed scenario of the product test.
- The publication of the result of the lab scenarios.
- A token check on the address of the program, and a run of more than one agent at the same time.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them: the program uses Node only, with no new package. No file `lab/.env` is written, and no test reads one.

## Acceptance checks

Checks 1 to 9 prove the program: the start of one run for each new firing alert with the identity in its prompt, the hooks and the token, one event at a time, the repeats and the resolved alerts, the allowed tools, the time limit, the log lines, the answer to Alertmanager, and that the tests use a fake Claude Code. Check 10 proves the option of the scenario command. Checks 11 and 12 prove the example file and the documents. Checks 13 to 15 prove that the endpoint, the product test, the lab check and the gates still pass. The manual checks prove the choices of the leader and one real lab run.

## Automatic checks

1. A new firing alert starts one run of the fake Claude Code in headless mode, with a prompt that holds the `fingerprint` of the alert once as a whole word, its labels and its annotations, and no other identity.
   test: `tests/lab/agent.test.ts::a new firing alert starts one run whose prompt holds the identity of its event`
2. The settings file of the run holds the four hooks of the README with the same form, only the address of oneknock changed, and the run gets `ONEKNOCK_TOKEN` and none of `ONEKNOCK_CLAUDE_API_KEY`, `ONEKNOCK_TOKENS`, `LAB_ALERT_TOKEN` and `POSTGRES_PASSWORD` in its environment; the settings file and the working folder are outside the repository.
   test: `tests/lab/agent.test.ts::the run uses the four hooks of the readme with the address of oneknock and the token of the agent`
3. Two new alerts give two runs one after the other: the second starts only after the first ends, in the order of arrival.
   test: `tests/lab/agent.test.ts::the agent works on one event at a time and starts the next alert after the run ends`
4. A repeat of an alert in work, in the queue, or that already had a run starts no run, and a resolved alert starts no run and removes its waiting alert from the queue.
   test: `tests/lab/agent.test.ts::a repeat of an alert and a resolved alert start no run`
5. The arguments of the run name exactly the allowed tools of the plan, each one reads only the lab service or Prometheus on the loopback address, none of them is `Edit`, `Write`, `NotebookEdit` or a free shell, and the permission mode refuses a tool that is not allowed.
   test: `tests/lab/agent.test.ts::the run allows only the tools that read the lab and no tool that changes a file or a service`
6. A run that passes its time limit is ended and the next alert starts; a time limit at or above the time limit of `lab/configuration.json` stops the program at the start with exit code 1 and an error that names the setting.
   test: `tests/lab/agent.test.ts::a run that passes its time limit is ended and the next alert starts`
   test: `tests/lab/agent.test.ts::a time limit at or above the time limit of oneknock is refused`
7. Each alert gives one log line, `started`, `repeat` or `resolved`, with its identity, and no line holds a token.
   test: `tests/lab/agent.test.ts::each alert gives one log line: started, a repeat, or resolved`
8. The program, started as a process with the fake Claude Code as its command, answers a call of Alertmanager over HTTP with 200 before the run ends, answers a body that is not in the format with 400, and starts the fake once.
   test: `tests/lab/agent.test.ts::the program answers alertmanager at once and starts the fake claude code`
9. No test starts the real Claude Code: each test of the program names the fake as the command.
   test: `tests/lab/agent.test.ts::the tests start the fake claude code and never the real one`
10. The scenario command writes the agent of the run when the option names one, and keeps `agent: "none"` and its note without it.
    test: `tests/lab/scenarios.test.ts::the result file names the agent of the run when the run has one`
    test: `tests/lab/scenarios.test.ts::the result file says the run had no agent and the wait for the action ends at its limit`
11. `lab/example.env` names `ONEKNOCK_TOKEN` with a `change-me` value, the time limit of a run and the command of Claude Code, each with a comment, says that the program uses the Claude Code account of the engineer, and keeps `LAB_AGENT_URL` at port 9000, path `/alerts`.
    test: `tests/lab/files.test.ts::the example env file names the settings of the agent and the claude code account of the engineer`
    test: `tests/lab/files.test.ts::the example env file names the model key with a change-me value and the lab configuration`
12. The README section "Start the lab" says how to start `node lab/agent.ts`, that it uses the Claude Code account of the engineer, its allowed tools and its time limit; the row "oneknock lab" of `docs/architecture.md` names the program, its tools, its time limit and the queue.
    test: `tests/lab/documents.test.ts::the documents say how to start the agent of the lab, its tools and its time limit`
13. The hooks of the README still fit the endpoint, and a run of an agent on Claude Code still gives a knock with its steps. The product test passes; its scenarios `19-claude-code-run-gives-a-knock.json` and `21-claude-code-prompt-with-two-events-gets-no-match.json` show the path that a run of the lab agent takes: a prompt with the identity of one open event joins the run to the event, and its stop gives a judgement.
    test: `tests/http/claude-code.test.ts::the hook settings of the README fit the endpoint`
    command: `node product-test/run.ts`
14. The lab check still passes with no agent: the five parts start and Alertmanager reaches oneknock. It needs Docker, and it starts no Claude Code.
    command: `node lab/check.ts`
15. The quality gate and the contract checks pass.
    command: `charter-gate quality --contract charter.toml`
    command: `charter-check all charter.toml`

## Manual checks

16. The leader decides the allowed tools of the run and the time limit of one run from the proposals of the plan, and the change request holds the decided values. who: the leader. Not automatic: it is a choice of the product.
17. One lab run with the real Claude Code: the engineer starts the lab and `node lab/agent.ts`, runs `node lab/scenarios.ts lab/scenarios <result file>` with the option of the agent, and reads that each alert gives one run, that oneknock records the steps and the result of each run, and that each event ends with a knock or a quiet message from the result, not from the time limit. who: the engineer who runs the lab. Not automatic: it needs the Claude Code account of the engineer and a real model key, and it spends money.
