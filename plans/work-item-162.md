# Plan: in a lab run, an agent on Claude Code investigates each alert (#162)

Intent: `intents/work-item-162.md`, checks 1 to 17.

## Steps

1. Add `lab/agent.ts`, started with `node lab/agent.ts [flags]`. It reads its settings the way `lab/scenarios.ts`
   does (a flag overrides the environment, which overrides `lab/.env`, which overrides the default). The env file
   is `--lab-env-file` (default `lab/.env`), not `--env-file`: Node reads a flag `--env-file` itself, also after the
   name of the script, and ends with exit code 9 when the file is missing.
   - `--agent-url` / `LAB_AGENT_URL` (default `http://host.docker.internal:9000/alerts`): the program takes the port
     and the path from it.
   - `--listen-host` / `LAB_AGENT_LISTEN_HOST` (default `0.0.0.0`): the address that the program binds.
   - `--oneknock-url` / `LAB_ONEKNOCK_URL` (default `http://127.0.0.1:` and `ONEKNOCK_PORT`, else 8080): the hooks
     go to this address and the path `/claude-code`.
   - `ONEKNOCK_TOKEN` (environment or `lab/.env`): the token of the agent; with none, the program refuses to start
     with exit code 1 and an error that names the setting and holds no value.
   - `--time-limit-seconds` / `LAB_AGENT_TIME_LIMIT_SECONDS` (default 240).
   - `--claude-command` / `LAB_CLAUDE_COMMAND` (default `claude`).
   - `--configuration` (default `lab/configuration.json`): the program reads `timeLimitSeconds` from it and refuses
     to start, with exit code 1 and an error that names `LAB_AGENT_TIME_LIMIT_SECONDS`, when the limit of one run
     is not below it.
   - `LAB_SERVICE_PORT` (default 8000) and `LAB_PROMETHEUS_PORT` (default 9090): the two addresses that the run may
     read, `http://127.0.0.1:<port>`.
2. The HTTP part: `POST <path>` with a body in the webhook format of Alertmanager (an object, `version` `"4"`,
   `alerts` a list; each alert with `status` `firing` or `resolved`, a non-empty `fingerprint` and `startsAt`, an
   object `labels`, and `annotations` an object when present) gets 200 at once; any other body gets 400, another
   path 404, another method 405. The answer never waits for a run.
3. The queue (`AgentQueue`): the key of an alert is its `fingerprint` and `startsAt`. A firing alert whose key is in
   work, in the queue or already had a run gives the log line `repeat`; a new one goes to the end of the queue, and
   starts at once when no run is in work, before the next alert of the same call is read. A
   resolved alert gives `resolved` and removes a waiting alert of the same key from the queue. One run at a time:
   when a run ends, the next alert of the queue starts, and its line `started` comes at that moment.
4. The access to the runs is the interface `Runs` (`start(request) → { ended, stop }`), like `Lab` of
   `lab/scenarios.ts`. The real one, `processRuns`, spawns the command of the setting with no shell:
   `<command> -p <prompt> --settings <file> --permission-mode dontAsk --allowedTools <tools> --disallowedTools <tools>
   --strict-mcp-config --setting-sources project`, in a new working folder under the temporary folder of the
   system, removed after the run. The settings file is written once, at the start, in a temporary folder of its own,
   and removed at the end; nothing is written under `.claude/` or in the repository.
5. The settings file holds the four hooks of the README (`UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`,
   `Stop`) with the same form, only the address changed to `<oneknock url>/claude-code`.
6. The environment of the run is the environment of the program with `ONEKNOCK_TOKEN` set, and without each
   `ONEKNOCK_*` other than `ONEKNOCK_TOKEN`, each `LAB_*` and each `POSTGRES_*` (so with none of
   `ONEKNOCK_CLAUDE_API_KEY`, `ONEKNOCK_TOKENS`, `LAB_ALERT_TOKEN`, `POSTGRES_PASSWORD`). The values of `lab/.env`
   never go into the environment of the run, apart from the token.
7. The prompt: the `fingerprint` once, as a whole word, the labels and the annotations as JSON, how to call the
   reader of the lab, and what the result must say (what users of the service get now, and whether the fault
   stopped; an unclear result says so). It names no other identity, no scenario, no seeded defect.
8. The time limit: a run that passes it gets SIGTERM, and SIGKILL 5 seconds later; the next alert starts when the
   process has ended. On SIGINT or SIGTERM the program stops the queue (an alert after the stop starts no run), ends
   the run in work the same way, waits for it, and removes the settings folder.
9. The log lines on the standard output, each with the identity, `<fingerprint> <startsAt>`:
   `started <id>`, `repeat <id>`, `resolved <id>`, and for the end of a run `ended <id> exit <code>`,
   `time limit <id> after <n> seconds`, `failed to start <id>: <reason>`. No line holds a token or the prompt.
10. Add `lab/read-lab.ts`, the one command that the run may use: `node <repo>/lab/read-lab.ts <base> <path>`. It
    sends one GET to `<base><path>` with a time limit of 10 seconds and prints the status and at most 20000
    characters of the body. It refuses (exit code 2) a base that is not `http://127.0.0.1:<port>`, a path that does
    not start with `/`, and any other number of arguments.
11. `lab/scenarios.ts`: a new option `--agent` / `LAB_AGENT` (a name of lowercase letters, digits and `-`, not
    `none`). With it, the result file has `agent: "<name>"` and a note that an agent investigated each alert of the
    run; without it, `agent: "none"` and the note of today.
12. `lab/example.env`: `ONEKNOCK_TOKEN=change-me-token-agent` (a token of the sender `agent`, or one of
    `ONEKNOCK_TOKENS`), `LAB_AGENT_TIME_LIMIT_SECONDS=240`, `LAB_CLAUDE_COMMAND=claude`,
    `LAB_AGENT_LISTEN_HOST=0.0.0.0`, each with a comment, and a comment that the program uses the Claude Code
    account of the engineer (the login of Claude Code on the host) and that each run counts on that account.
13. Documents: README "Start the lab" (step 3 and a new step to start `node lab/agent.ts`, a subsection "The agent
    of the lab" with the tools, the time limit, the bind address and that it checks no token), "Run the lab
    scenarios" (the option `--agent` and a `--wait-ms` above the time limit of a run), the row "oneknock lab" of
    `docs/architecture.md`, and the lab item of `docs/product.md`.
14. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`; `node lab/check.ts` where Docker runs.

## The choices open to the leader (check 16)

- Allowed tools. Proposal: exactly two, `Bash(node <repo>/lab/read-lab.ts http://127.0.0.1:<LAB_SERVICE_PORT> *)`
  and `Bash(node <repo>/lab/read-lab.ts http://127.0.0.1:<LAB_PROMETHEUS_PORT> *)`, in the permission mode
  `dontAsk`, which refuses each tool that is not allowed and asks nothing. Disallowed by name as well: `Edit`,
  `Write`, `MultiEdit`, `NotebookEdit`, `Read`, `Glob`, `Grep`, `WebFetch`, `WebSearch`, `Task`, and
  `Bash(*>*)` (an output redirect), `Bash(*<*)`, `Bash(*$(*)`, ``Bash(*`*)`` and `Bash(*;*)` (an input redirect, a
  command substitution and a second command: an alert text can ask for them, so for these the rules do not rest on
  how Claude Code splits a command). `|` and `&` are not refused by name: a query of Prometheus uses them (`&`
  between the parameters of a path, `|` in a regular expression of a label), so for a pipe or `&&` after the reader
  the rules rest on the split of Claude Code below. `--strict-mcp-config` loads no MCP server, and `--setting-sources project` with
  an empty working folder keeps the settings and the allowed tools of the engineer out of the run.
  Reason: a pattern of `curl` cannot hold a run to GET on two addresses, because `curl` takes more addresses, `-o`,
  `-X`, `-d`, `-K` and other flags after the pattern prefix; a reader of our own takes one base and one path, sends
  only GET, and writes nothing, so the pattern only has to fix the base. Claude Code checks each part of a command
  with `&&`, `;` or `|` against the rules, so a second command after the reader is refused.
- Time limit of one run: 240 seconds. Reason: a reading investigation (the alert, a few queries of Prometheus, a few
  requests to the service) takes one to three minutes; 240 seconds is below the 600 seconds of oneknock with room
  for a second alert that waits in the queue (two runs, 480 seconds, still end before the time limit of the second
  event), and for the call of the model.
- Bind address: `0.0.0.0`. Reason: on Linux `host.docker.internal` (the `host-gateway` of `lab/compose.yaml`) is the
  address of the Docker bridge, not the loopback address, so a program on `127.0.0.1` is not reachable from the
  Alertmanager container. The program checks no token, so the documents say to narrow it with
  `LAB_AGENT_LISTEN_HOST` (for example the bridge address) or a firewall on a shared network.

## Files

- New: `lab/agent.ts`, `lab/read-lab.ts`, `tests/lab/agent.test.ts`, `plans/work-item-162.md`
- Changed: `lab/scenarios.ts`, `lab/example.env`, `tests/lab/scenarios.test.ts`, `tests/lab/files.test.ts`,
  `tests/lab/documents.test.ts`, `README.md`, `docs/architecture.md`, `docs/product.md`

## Tests

- `tests/lab/agent.test.ts` (a fake Claude Code: a Node script that writes its arguments, its environment, its
  working folder and the settings file to a record folder, and sleeps or ends on a sign):
  - "a new firing alert starts one run whose prompt holds the identity of its event" (check 1)
  - "the run uses the four hooks of the readme with the address of oneknock and the token of the agent" (check 2)
  - "the agent works on one event at a time and starts the next alert after the run ends" (check 3)
  - "a repeat of an alert and a resolved alert start no run" (check 4)
  - "the run allows only the tools that read the lab and no tool that changes a file or a service" (check 5; it
    also asserts the tools refused by name, the redirects, the substitutions and `;` among them, and runs
    `lab/read-lab.ts` against a local server and checks that it refuses another address and arguments)
  - "a run that passes its time limit is ended and the next alert starts" (check 6)
  - "a time limit at or above the time limit of oneknock is refused" (check 6)
  - "each alert gives one log line: started, a repeat, or resolved" (check 7)
  - "the program answers alertmanager at once and starts the fake claude code" (check 8, the program as a process)
  - "the tests start the fake claude code and never the real one" (check 9)
  - "a stop ends the run in work, removes its folders, and starts no run for a later alert" (step 8 and the end of
    the program: SIGTERM to the program ends the fake and removes its working folder and the settings folder; after
    `stop()` the queue ignores an alert, so a call on a connection kept open starts no run)
- `tests/lab/scenarios.test.ts`: new "the result file names the agent of the run when the run has one"; the test
  "the result file says the run had no agent and the wait for the action ends at its limit" stays (check 10).
- `tests/lab/files.test.ts`: new "the example env file names the settings of the agent and the claude code account
  of the engineer"; the test of the model key stays (check 11).
- `tests/lab/documents.test.ts`: new "the documents say how to start the agent of the lab, its tools and its time
  limit" (check 12).
- Checks 13 to 15 are existing tests and commands; they do not change.
