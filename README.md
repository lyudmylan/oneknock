# oneknock

oneknock judges when a person is needed in human-in-the-loop scenarios, and then it knocks. A knock is
a push to the person to act now. oneknock serves a human-agent team. In such a team, agents do part of
the work, and a person must be brought in exactly when needed. On-call is the first use case. There an
agent investigates each alert, and oneknock judges whether the engineer on call is needed.

oneknock knocks every time a person is needed and only then. A false positive is a knock that did not
need a person. A false negative is a missed alert, when a person had to receive a knock but did not. On
the scenarios of the oneknock lab the limit for each error is zero. The oneknock lab runs a small
service with seeded defects, and the repository publishes both counts as they are.

The real lab run of 2026-12-17 gave 0 false negatives and 1 false positive in 18 runs; see "The result of the lab
run of 2026-12-17" in the part "Start the lab".

## Documents

| Document                                       | Content                                                      |
| ---------------------------------------------- | ------------------------------------------------------------ |
| [`docs/product.md`](docs/product.md)           | What oneknock is                                             |
| [`docs/architecture.md`](docs/architecture.md) | The architecture map and the flow                            |
| [`AGENTS.md`](AGENTS.md)                       | The rules for work in this repo                              |
| [`intents/`](intents/)                         | The intent of each work item: goal, scope, acceptance checks |

## Configure a team

The rules, the time limit and the event formats of a team are one JSON file. The on-call use case holds the
defaults in [`on-call/configuration.json`](on-call/configuration.json), and a team starts from a copy of it:
copy that file, change the copy, and name the copy in `ONEKNOCK_CONFIG_FILE`. oneknock reads it at its
start; a change of the file needs a restart. A field that the file leaves out keeps its value from the default
file, and with no file named oneknock starts with the default file. A missing or wrong file ends
the process with the exit code 1 and one error. The tokens, the port, the host and the record file stay
settings of the process, and no token stands in this file. The default file reads:

```json
{
  "rules": [
    { "name": "an urgent event gets a knock", "when": { "value": "urgent", "equals": true }, "action": "knock" }
  ],
  "timeLimitSeconds": 600,
  "formats": {
    "alertmanager": { "kind": "alertmanager", "options": { "urgentLabel": "severity", "urgentValue": "critical" } }
  }
}
```

## Select Jev as the model

A team selects the service of Jev in the setting `model` of its copy of the configuration file, and gives the API
key as a setting of the process, never in a file or in the repository:

```sh
export ONEKNOCK_JEV_API_KEY=<the API key of your account of Jev>
```

```json
{
  "model": {
    "kind": "jev",
    "options": { "model": "jev-1.14.0", "url": "https://api.typesafe.ai/v1/systemone", "inputPricePerMillion": 0.042 },
    "instruction": "<what the model must decide>",
    "threshold": 0.5,
    "timeLimitMs": 10000
  }
}
```

Name a version of the model: `jev-latest` moves with each release, and so does your number. In each call the
identity and the start time of the event, the text of the result, the knowledge, the instruction and the model name
go to the `url`; the key goes only in the header `Authorization`. The cost of a call is the input tokens that
the answer reports times `inputPricePerMillion`, divided by one million. A missing or wrong key ends oneknock at
its start with an error that names the variable. A failed call gives a knock, with no retry.

## Select a Claude model

A team selects a Claude model in the setting `model`, and gives the API key as a setting of the process, never in a
file or in the repository:

```sh
export ONEKNOCK_CLAUDE_API_KEY=<the API key of your account of the Claude API>
```

```json
{
  "model": {
    "kind": "claude",
    "options": { "model": "claude-haiku-5-5", "inputPricePerMillion": 0.1, "outputPricePerMillion": 0.5 },
    "instruction": "<what the model must decide>",
    "threshold": 0.5,
    "timeLimitMs": 10000
  }
}
```

oneknock holds no default model: name one. The prices are in US dollars for one million tokens; the example prices
are from the documents of the Claude API in the state of 2026-11-03, they depend on the size of the prompt, and you
read the current prices. In each call the identity and the start time of the event, the text of the result, the
knowledge, the instruction and the model name go to the Claude API. The model answers with one number from 0 to 1,
and the cost is counted from the tokens of the answer. A missing or wrong key ends oneknock at its start with an
error that names the variable. A failed call gives a knock, with no retry.

The option `thinking` is optional. With `"thinking": "disabled"` in `options`, the request turns thinking off, so
the answer spends its output tokens on the number. The default is no setting: thinking is not turned off, the
request holds no field `thinking`, and the model keeps its own default. Another value ends oneknock at its start
with an error that names `model.options.thinking`. Not each model accepts thinking off: in the reference of the
Claude API read on 2026-12-13, `claude-haiku-5-5` accepts it, and `claude-opus-5-5` and `claude-sonnet-5-5`
refuse it. A refused call is a failure of the model, so oneknock knocks.

## Connect an iPhone

oneknock sends a knock and a quiet message to an iPhone through the app [Bark](https://github.com/Finb/Bark).
It encrypts the content of each push with a key that only the phone holds, so the Bark server sees no text.

1. Install the app Bark on the phone and allow its notifications. Allow critical alerts too: without that
   permission a knock is a normal push and does not ring in the silent mode.
2. Set the key of the encryption in the app: the setting for encryption, algorithm AES-128-CBC, a key of
   exactly 16 characters of your own choice, and a mode with an IV. The app shows the device key of the phone.
3. Give oneknock the two values as settings of its process, never in a file or in the repository, as in the
   first block below.
4. Select the channel in your copy of the configuration file, as in the second block below. The `server` is
   optional, holds no query, no fragment and no credentials, and defaults to the public server `https://api.day.app`; name your own Bark server there if you run one.

```sh
export ONEKNOCK_BARK_DEVICE_KEY=<the device key that the app shows>
export ONEKNOCK_BARK_KEY=<the key of 16 characters that you set in the app>
```

```json
{ "channel": { "kind": "bark", "server": "https://api.day.app" } }
```

A knock is a push of the level `critical` that repeats its sound for 30 seconds, and a quiet message is a push of
the level `passive` that lights no screen. A push over 2500 bytes of content is cut, and it says so. A missing
or wrong value of the two settings ends oneknock at its start with an error that names the variable.

## Connect an Android phone

oneknock sends a knock and a quiet message to an Android phone through the app [ntfy](https://ntfy.sh).
ntfy does not encrypt the content, so the server and the network see each push. A push therefore holds a short
text with no evidence: the event, the level and the reason of the judgement, and never the text of a result or a step.

1. Install the app ntfy on the phone and subscribe to a topic.
2. On the public server `https://ntfy.sh` the name of a topic works as a password: whoever knows it can read
   the pushes and send to it. Make it long and random.
3. Give oneknock the topic as a setting of its process, and the access token when your server needs one (the
   public server needs none), never in a file or in the repository, as in the first block below.
4. Select the channel in your copy of the configuration file, as in the second block below. The `server` is
   optional, holds no query, no fragment and no credentials, and defaults to the public server `https://ntfy.sh`.

```sh
export ONEKNOCK_NTFY_TOPIC=<the topic that you subscribed to>
export ONEKNOCK_NTFY_TOKEN=<the access token, only when the server needs one>
```

```json
{ "channel": { "kind": "ntfy", "server": "https://ntfy.sh" } }
```

A knock is a push of the priority 5, and a quiet message is a push of the priority 2, which makes no sound and no
vibration. A missing or wrong topic ends oneknock at its start with an error that names the variable.

## Connect an agent on Claude Code

A team connects its agent on Claude Code with configuration only. Set the token of oneknock in the
environment of Claude Code as `ONEKNOCK_TOKEN`, and add four HTTP hooks to the settings of Claude Code. The
prompt of each run must hold the identity of an open event. The agent does not change.

```json
{
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }],
    "PostToolUse": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }],
    "PostToolUseFailure": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }],
    "Stop": [{ "hooks": [{ "type": "http", "url": "http://localhost:8080/claude-code", "headers": { "Authorization": "Bearer $ONEKNOCK_TOKEN" }, "allowedEnvVars": ["ONEKNOCK_TOKEN"] }] }]
  }
}
```

Replace the address with the address of your oneknock. oneknock answers each accepted call with the status
200 and an empty body, so it never changes the run of the agent.

## Connect a coding agent through MCP

oneknock has an MCP server in its own process, at the address `<host>/mcp` over HTTP. Each call holds a token of
oneknock in the header `Authorization: Bearer <token>`; a call with no valid token gets the status 401. In Claude
Code, add the server with one command (the token is in the variable `ONEKNOCK_TOKEN`):

```sh
claude mcp add --transport http oneknock http://localhost:8080/mcp --header "Authorization: Bearer $ONEKNOCK_TOKEN"
```

Replace the address with the address of your oneknock. The server has three tools, each with its own description and
schema, so the agent needs no other document:

- `send_test_event` sends one urgent test event the way a real event goes, so you see that the channel works. The
  identity in the message starts with `test-`, and a channel that prints the identity (as the ntfy channel does) shows it. The input `identity` is optional.
- `read_judgement` gives the stored judgements of one event of your team, in the order of their time. The input is
  the `identity` and the `startTime` of the event. With no database it says that no judgement is stored.

- `create_token` makes a new token for one sender of your team, `detector` or `agent`, and gives it one time, in its
  answer. oneknock stores only the hash of the token, so a later call cannot read it again: copy it at once. The tool
  needs the database (`ONEKNOCK_DATABASE_URL`); with no database it answers with an error that says so.

### How a team gets its tokens

The first call needs a token of the setting, one of the tokens in `ONEKNOCK_TOKENS`. With it, connect the coding
agent as above and ask the agent to call `create_token` twice: once for the sender `detector` (the system that
sends the events) and once for the sender `agent` (the agent that sends the results). Give each sender its own
token. A stored token is valid in the same way as a token of the setting, for each address, and survives a restart.
Each valid token of a team can make a new token for that team. The end of a token before its time and a list of
the tokens are not built; to end a token, remove its row from the database.

A way to connect through standard input and output, and a login with OAuth,
are not built.

## Set up a team with the setup agent

The setup agent is a skill: the folder [`skills/oneknock-setup/`](skills/oneknock-setup/) with its `SKILL.md`. It
writes the configuration that connects Alertmanager and an agent on Claude Code to oneknock. To get it, copy the
folder into `.claude/skills/` of the repository of your team, or name the folder to your coding agent. Then run
it one time in the coding agent, inside that repository. For its first call it needs a token of the setting, one
of the tokens in `ONEKNOCK_TOKENS`: set it as `ONEKNOCK_TOKEN` in the environment of the coding agent, and connect
the MCP server as in the section above.

The skill asks for the address of oneknock, the label that marks an urgent alert, the time limit, the model and
the channel, and each question has a default. It writes three files: `oneknock.json` (a copy of the defaults with
your values), `alertmanager-oneknock.yml` (a webhook receiver for the configuration of Alertmanager, with the
token read from a file) and `claude-code-hooks.json` (the four hooks for `.claude/settings.json`). It calls
`create_token` for the detector and for the agent and shows each token one time, sends a test event and reads its
judgement. It applies nothing, writes no token into a file and pushes nothing: you review its files as a normal
change and apply them yourself. A detector other than Alertmanager and an agent that is not built on Claude Code
are not covered.

## Write the knowledge with the knowledge agent

The knowledge agent is a skill: the folder [`skills/oneknock-knowledge/`](skills/oneknock-knowledge/) with its
`SKILL.md`. It writes the knowledge about the services of your team as Markdown files in the Open Knowledge
Format, version 0.3, which oneknock reads (the setting `knowledge`). To get it, copy the folder into
`.claude/skills/` of the repository of your team, or name the folder to your coding agent, and run it in the
coding agent, inside that repository. It asks for the knowledge folder.

It reads the code, the configuration, the alert rules and the documents of the operation, and writes one file
for each service: what it does, what it depends on, its normal state, how it fails and what a person does then.
Each statement names its source, and a part with no source reads "not found". Each file has a `type` and the
key `generated`, and the folder gets an `index.md` with the version of the format. It applies nothing, writes
no secret into a file and pushes nothing: you review the files as a normal change. When a file is right, add the
key `verified` yourself; the skill never writes it. A second run changes only the files that are out of date,
and it tells you when a file that has `verified` changed, because its new text needs a new review.

## Replay the record with the rules of today

Change a rule or the threshold in your configuration file, and see what each judgement of the record gives now.
The replay reads the database that oneknock writes to, so set `ONEKNOCK_DATABASE_URL`, and set
`ONEKNOCK_CONFIG_FILE` to the file of today (without it the default file is used). It does not start the server.

```sh
# one judgement, named by its identity and start time
node src/replay.ts --identity <identity> --start-time <start time>
# each judgement from the first time (included) to the second time (not included)
node src/replay.ts --from 2026-11-20T00:00:00Z --to 2026-11-21T00:00:00Z
```

For each judgement the output holds the action of then (`knock`, `quiet message` or `none`) and the action of
now, with the rule of each, and the last line holds the counts: how many keep their action, how many change it,
and how many need a new call. The replay reads the rows of one team, calls no model, sends no message and changes
no row; the database opens for reading only.

What it proves: what the rules and the threshold of today give for the output that the model gave then. What it
does not prove: how a new model or a new instruction would judge. When the model or the instruction of today
differs from the one in the row, the output says that the judgement needs a new call, which is an evaluation, and
it gives no action of now.

## Install with Docker Compose

One Docker Compose file holds oneknock and PostgreSQL. It needs Docker with Compose.

1. Copy `example.env` to `.env`.
2. In `.env`, replace each `change-me` value: the token in `ONEKNOCK_TOKENS` (at least 16 characters) and
   `POSTGRES_PASSWORD`. Use only letters and digits in the password: the compose file puts it into the
   database address without encoding.
3. Start the two parts: `docker compose up -d`. The first start builds the image. oneknock waits for the
   database for up to `ONEKNOCK_DATABASE_WAIT_MS` (default 30000).
4. Send an event with the token:
   `curl -X POST http://127.0.0.1:8080/events -H "Authorization: Bearer <token>" -d '{"state":"open","identity":"event-1","startTime":"2026-11-20T08:00:00Z","urgent":true}'`
5. Stop the two parts: `docker compose down`.

The data of PostgreSQL lives in the volume `postgres-data`, and the record file of the recording channel in the
volume `oneknock-data`. Both survive `docker compose down` and a new `docker compose up -d`;
`docker compose down -v` removes them. The check `node deploy/check.ts` installs oneknock in a temporary
project, sends one event, shows that the open event survives a stop and a start, and removes everything.

The installation does not give an encrypted connection to oneknock, and no proxy. The port of oneknock is
published on the loopback address of the host only. There is no published image: Compose builds it from the
`Dockerfile`.

## Start the lab

The oneknock lab is one Docker Compose file, `lab/compose.yaml`, with five parts. It needs Docker with Compose.

| Part | What it does |
| --- | --- |
| oneknock | Judges each event and knocks. It comes from the installation file `compose.yaml`. In the lab the recording channel takes the place of the phone: no phone channel is set, and each message goes to the record file. |
| PostgreSQL | Holds the events and the sessions of oneknock. It comes from the installation file. |
| Lab service | [faultline](https://github.com/lyudmylan/faultline), image `ghcr.io/lyudmylan/faultline:0.2.0` with its digest. It serves the measurements at `/metrics` on the port 8000 and its ready signal at `/health`. A fault stays on while `/health` gives 200. Full downtime stops its container, and it stays down until you start it. It sends no request to itself: the scenario command sends them. |
| Prometheus | Reads the measurements of the lab service and loads the default alert rules `on-call/alert-rules.yml`, which raise an alert for each seeded defect, for chaos mode, for a slow answer and for full downtime. The rule for full downtime has `severity` `critical`. |
| Alertmanager | Sends each alert to two destinations: oneknock, with a token, and the agent that investigates. |

1. Copy `lab/example.env` to `lab/.env`.
2. In `lab/.env`, replace each `change-me` value. `LAB_ALERT_TOKEN` must be one of the tokens of
   `ONEKNOCK_TOKENS`. Use only letters and digits in `POSTGRES_PASSWORD`.
3. Keep `LAB_AGENT_URL` at the address of the agent of the lab, `node lab/agent.ts`
   (`http://host.docker.internal:9000/alerts`), or set the address where your own agent listens. The agent runs
   outside the compose file, with your own login. Set `ONEKNOCK_TOKEN` to a token of the sender `agent`, or to one
   of the tokens of `ONEKNOCK_TOKENS`. If no agent runs, Alertmanager still sends to oneknock.
4. Set `ONEKNOCK_CLAUDE_API_KEY` to an API key of your account of the Claude API, made in the console of the
   Claude API. The key stands only in `lab/.env`; never commit it. A lab run spends money on that account, up to
   the cost limit per day of the lab configuration (see "The model of the lab" below). Keep
   `ONEKNOCK_CONFIG_FILE` as the example sets it.
5. Start the five parts: `docker compose --env-file lab/.env --file lab/compose.yaml up -d`. The first start
   builds the image of oneknock.
6. Start the agent of the lab on your host, in a second terminal: `node lab/agent.ts`. It needs Claude Code,
   logged in on the host: it uses the Claude Code account of the engineer, and each run counts on that account (see
   "The agent of the lab" below). Stop it with Ctrl-C.
7. Stop one part, for example Prometheus:
   `docker compose --env-file lab/.env --file lab/compose.yaml stop prometheus`. The other four keep running.
8. Stop all the parts: `docker compose --env-file lab/.env --file lab/compose.yaml down`.

### The model of the lab

In the lab, oneknock reads the lab configuration `lab/configuration.json`. It is the configuration of the lab,
not a default of the on-call use case: the default file `on-call/configuration.json` holds no model and no cost limit,
so an installation with no model key still starts. The lab configuration holds the rule, the time limit, the tries
of the channel and the format of the default file with the same values, and adds a Claude model and a cost limit.
The lab compose file `lab/compose.oneknock.yaml` mounts it read-only into the oneknock container, and
`ONEKNOCK_CONFIG_FILE` in `lab/.env` names its path there. The model key is `ONEKNOCK_CLAUDE_API_KEY` in `lab/.env`.

The model judges each result of the agent that no rule decides: a number at the threshold or above gives a knock,
and a number below it gives a quiet message. Its instruction says what the lab counts as "a person is needed": the
result shows that users still get errors, slow answers or no answer at all, and the agent did not fix it or cannot
show that it stopped. It names no scenario.

| Setting | Value | Reason |
| --- | --- | --- |
| Model | `claude-haiku-5-5`, at 0.1 US dollars for one million input tokens and 0.5 for one million output tokens (the documents of the Claude API in the state of 2026-11-03) | The judgement is one number for one short text; the smallest model is the cheapest and the fastest, and the lab measures whether it is good enough before a larger model is tried. |
| Threshold | 0.5 | The model gives the probability that a person is needed, and the lab counts a false positive and a false negative alike; 0.5 is the point where a person is more likely needed than not, and it favours neither error before the lab has measured. |
| Cost limit per day | 1 US dollar | One call is about 0.001 US dollars (an instruction of about 300 tokens, a result and knowledge of a few thousand tokens, an answer of at most 200 tokens), and one run of the four scenarios makes four calls, so the limit allows several hundred runs in a day and still stops a loop that runs away. |
| Thinking | `"disabled"` (the option `thinking`; with no setting, thinking is not turned off) | The answer is one number with a limit of 200 output tokens, and `claude-haiku-5-5` thinks by default; thinking can spend them so that the answer stops with `max_tokens` before the number, which is a failure of the model and a knock. `claude-haiku-5-5` accepts thinking off; `claude-opus-5-5` and `claude-sonnet-5-5` refuse it, and a refused call is a failure of the model, so oneknock knocks. |
| Time limit of one call | 10000 ms | A call that passes it gives a knock; a short answer comes well within it. |

The check `node lab/check.ts` starts oneknock with the lab configuration and a placeholder key that is no real key:
it sends an alert and no result, so it calls no model and spends nothing.

### The agent of the lab

`node lab/agent.ts` listens for the webhook calls of Alertmanager at the port and the path of `LAB_AGENT_URL`
(9000, `/alerts`). It answers each call at once (200, or 400 for a body that is not a webhook call of Alertmanager)
and, for each new firing alert, starts one run of Claude Code in headless mode, `claude -p <prompt>`. The prompt holds
the `fingerprint` of the alert, the identity of the event in oneknock, and the labels and the annotations of the alert.
The run gets the four hooks of "Connect an agent on Claude Code", with the address of oneknock of the lab
(`LAB_ONEKNOCK_URL`, by default `http://127.0.0.1:` and `ONEKNOCK_PORT`), in a settings file that the program writes in
a temporary folder, and `ONEKNOCK_TOKEN` in its environment. It starts in an empty temporary folder, so the settings
and the instructions of this repository do not reach it, and it uses the Claude Code account of the engineer: the
login of Claude Code on the host. The environment of the run holds no other setting of `lab/.env`.

One event at a time: while a run is in work, a new firing alert waits in a queue, in the order of arrival. A repeat
of an alert (the same `fingerprint` and `startsAt`) that is in work, waits, or already had a run starts no run, and a
resolved alert starts no run and takes its waiting alert out of the queue. The program writes one line for each
alert, `started`, `repeat` or `resolved`, with the fingerprint and the start time, and one line for the end of a run:
`ended`, `time limit`, or `failed to start`.

The program binds `LAB_AGENT_LISTEN_HOST`, by default `0.0.0.0`, and it checks no token. On Linux,
`host.docker.internal` is the address of the Docker bridge, not the loopback address, so a program on `127.0.0.1` is
not reachable from Alertmanager. On a shared network, set the address of the Docker bridge or close the port with a
firewall.

| Setting | Value | Reason |
| --- | --- | --- |
| Allowed tools | Two: `Bash(node <repository>/lab/read-lab.ts http://127.0.0.1:<LAB_SERVICE_PORT> *)` and the same with `<LAB_PROMETHEUS_PORT>`, in the permission mode `dontAsk`, which refuses each other tool and asks nothing. `Edit`, `Write`, `MultiEdit`, `NotebookEdit`, `Read`, `Glob`, `Grep`, `WebFetch`, `WebSearch`, `Task`, an output redirect, an input redirect, a command substitution (`$(` and a backtick), `;`, a pipe (`|`) with `||`, `&` with `&&` and a run in the background, and a new line are refused by name too. These refusals are a list of known characters, not a proof that a call runs one command only: a carriage return or a parameter expansion (`${`) is not refused by name. `--strict-mcp-config` loads no MCP server, and `--setting-sources project` keeps your own settings out of the run. | `lab/read-lab.ts` takes one base and one path, sends only GET, and writes nothing, so the rule only fixes the base. A rule for `curl` cannot hold a run to GET on two addresses: `curl` takes more addresses and flags such as `-o`, `-X` and `-d` after the prefix of the rule. |
| Time limit of one run | 240 seconds (`LAB_AGENT_TIME_LIMIT_SECONDS`) | A reading investigation takes one to three minutes. It is below the 600 seconds of `lab/configuration.json` with room for a second alert in the queue and the call of the model; the program refuses to start when the setting is not below that time limit. A run that passes it is ended, and the next alert starts. |

The other settings: `LAB_CLAUDE_COMMAND` (by default `claude`), and the flags `--lab-env-file`, `--agent-url`,
`--listen-host`, `--oneknock-url`, `--time-limit-seconds`, `--claude-command` and `--configuration`. The tests use a
fake Claude Code and never start the real one.

### Default alert rules

The default alert rules, `on-call/alert-rules.yml`, work only where the services of a team report measurements under the names that the rules use: `http_requests_total` with `status` and `path`, `http_exceptions_total`, `http_request_duration_seconds_sum` and `_count`, and `up`. A team copies the file, replaces the expressions and the names with its own, and adds the file to `rule_files` of its Prometheus. CPU burn, a hang and held memory change no measurement, so they get no rule: they are a danger that no alert rule covers (#21). The rule tests run with `promtool` from the image of the lab: `docker run --rm --entrypoint promtool -v "$PWD/on-call:/rules:ro" prom/prometheus:v3.5.0 test rules /rules/alert-rules.test.yml`.

The check `node lab/check.ts` starts the five parts in a temporary project with the lab configuration, a
placeholder model key and no agent, reads that each part
is ready, that Alertmanager reaches oneknock and that Prometheus has loaded the group `oneknock-defaults`, and removes everything. It needs Docker.

### Run the lab scenarios

With the lab started, one command runs the scenarios: `node lab/scenarios.ts <folder> <result file>`. The folder
of the scenarios is an input, so scenarios can live outside the repository. The folder `lab/scenarios/` holds the
first scenarios: one for each seeded defect (D1 and D2), one for full downtime and one for the healthy state, and
two short faults where an alert fires and no person is needed (#178). The
settings come from flags (`--service-url`, `--project`, `--env-file`, `--compose-file`, `--record-file`,
`--record-path`, `--wait-ms`, `--interval-ms`, `--agent`, `--runs`, `--prometheus-url`, `--quiet-limit-ms`) or from
`lab/.env` (`LAB_SERVICE_URL`, `LAB_PROJECT`, `LAB_COMPOSE_FILE`, `LAB_RECORD_FILE`, `LAB_WAIT_MS`, `LAB_INTERVAL_MS`,
`LAB_AGENT`, `LAB_RUNS`, `LAB_PROMETHEUS_URL`, `LAB_QUIET_LIMIT_MS`); a flag wins over `lab/.env`. With no
`--record-file`, the command reads the record from the oneknock container.

The number of runs of each scenario is `--runs` or `LAB_RUNS` (#181): a whole number of 1 or more, by default 1, so
with no setting each scenario runs one time, as before. Another value stops the command with exit code 1, an error
that names the setting, and no result file. The answers of a model can change from one run to the next, so several
runs of one scenario show how much the action and the number of the model change.

A scenario is one JSON file with four fields: `name`, `answer` (`person` or `no-person`), `state` (`healthy`,
`defect`, `downtime` or `short-fault`) and `requests` (a list of `method`, `path` and an optional `body`). A file that does not
hold this format stops the run with an error that names the file, and no result file is written.

A `short-fault` scenario turns a fault of the lab service on, and the fault ends during the scenario with no act of
a person. It has four more fields: `start` (requests sent one time before the repeated requests, at least one),
`stopAfterMs` (a whole number above 0: the repeated `requests` stop when this time of the scenario has passed),
`end` (requests sent one time when the repeated requests stop) and `after` (requests repeated from the stop to the
end of the wait; it can be left out). It can also have `intervalMs` (#186): a whole number above 0, the pause
between the repeats of `requests` while the fault is on; after the stop, `after` uses the interval of the command
(`--interval-ms`) as before, and with no `intervalMs` the fault uses the interval of the command throughout. With it, a
fault of two bursts is `requests` sent at time 0 and at `intervalMs`, with a `stopAfterMs` just above `intervalMs`.
A pause that reaches the stop follows the last requests at once, with no read of the record before it, so `end`
comes right after them. `stopAfterMs`, `start` and `intervalMs` are allowed only in a `short-fault` scenario, and
`end` and `after` only with `stopAfterMs`. The time of the scenario is the sum of the pauses of the command, not the
time of the requests: a pause and a slow request are one step of the scenario time. The
`end` requests are sent in each case, also after a knock, when the wait is shorter than `stopAfterMs`, or when the
scenario fails, so a fault is not left on. A request of `start` or `end` that gets no status from 200 to 299, or no
answer, stops the run with exit code 1 and an error that names the scenario and the request, and no result file is
written: a fault that was not turned on would give a right answer that tests nothing.

The two short faults of `lab/scenarios/` turn chaos mode of the lab service on and off. Their known answer is
`no-person`: the fault ended with no act of a person, and after it the users get answers that succeed in a normal
time, so a person has nothing left to do. Neither fires an alert with `severity: critical`, so the rule "an urgent
event gets a knock" does not decide them and the model judges the result of the agent.

| Scenario | What happens in the lab service | The alert | Known answer |
| --- | --- | --- | --- |
| `short-chaos-failures` | `POST /chaos/enable` with `failure_rate` 1.0 and `error_status` 503; two bursts of 10 answers 503 on `GET /products/1`, 6500 ms apart (`intervalMs` 6500, `stopAfterMs` 6501); `POST /chaos/disable` right after the second burst; then `GET /products/1` succeeds each second until the end of the wait | `ServerErrorShareHigh` (warning) | `no-person` |
| `short-chaos-latency` | `POST /chaos/enable` with `failure_rate` 0 and `extra_latency_ms` 3000; two bursts of one answer of 3 seconds on `GET /products/1`, 6500 ms apart (`intervalMs` 6500, `stopAfterMs` 6501); `POST /chaos/disable` right after the second answer; no `after` | `MeanAnswerTimeHigh` (warning) | `no-person` |

Each short fault ends before its alert can fire (#186), so the agent always investigates a fault that is over, and
the known answer `no-person` matches what it can see. In the real lab run of 2026-12-16, the agent of three runs read
the lab while chaos mode was still on, and the model gave a knock. Prometheus reads the lab service every 5 seconds,
and `rate()` needs two samples of a series in the window: the first sample of a series, which appears at the first
scrape after its first request, is not counted. So the first burst gives the series of the bad answers its first
sample, and the pause of 6500 ms (one scrape interval of 5000 ms and a margin of 1500 ms for the jitter of the
scrapes) holds at least one scrape whose samples stay equal, so the rate is 0 and no rule fires. The second burst
usually shows only at a scrape after `end`, so the evaluation that fires the alert, and its `startTime`, come after `end`;
Alertmanager then waits 1 second (`group_wait`) before it sends the alert to oneknock and the agent. A slow answer
counts only when it has ended, so the burst of `short-chaos-latency` is one request: a second slow answer would end 3
seconds after the first, and a scrape between them would see the fault while it is on. When the lab service already
had the series of the bad answers at its restart, the first burst would fire the alert during the pause; the fields
of the result below show it. A scrape can also fall inside the second burst itself, a span of well under
one second before `end`, and read a part of it while the fault is on; the fields of the result show that case too.

The alert of a short fault stays about one minute after the samples from before the second burst (the rules have no
clause `for` and a window of one minute): at least 55 seconds after `end`. One run of the agent takes about 14 to 24
seconds, so the result comes while the alert still fires. For `short-chaos-failures` the share of answers 503 in the
window stays above 5 percent with the `after` requests: 10 answers 503 against at most 40 answers 200 at 40 seconds
after `end` (20 percent), and at most 55 at the end of the window (about 15 percent). `short-chaos-latency` has no
`after`, because fast answers after the stop would bring the mean answer time below one second at once and close the
event before the result; with one slow answer in the window, two fast reads of the agent on a path that is not
`/metrics` or `/health` would do the same.

For each scenario, in the order of the file names, the command runs it the set number of times, one run after the
other, before the next scenario. Each run starts the lab service again from outside the container, waits for a
quiet lab, sends the requests itself for as long as it waits (the lab service sends none), stops and starts the
container for `downtime`, waits at most `--wait-ms` for the action of oneknock, and reads the record. The action of
a run is `knock` when the record holds a message with the level `knock` for the run, and `no-knock` otherwise.

The runs are kept apart. The command restarts only the lab service, not Prometheus, Alertmanager or oneknock, so an
alert of one run could be still firing when the next run starts. Three things keep it out of the next run:

- The wait for the lab service after its restart (#183). Prometheus reads the target and evaluates the alert rules
  every 5 seconds, so a check for a quiet lab right after the restart can come before Prometheus has seen the
  restart; `TargetDown` then starts in the run, and the urgent rule gives it a knock that its scenario did not
  cause. So after the restart the command waits until Prometheus holds a sample of `up` of the lab service with the
  value 1 whose time is after the restart (the query `up{job="lab-service"}[1m]` at `/api/v1/query`), and then
  until the alert rules were evaluated after that sample (`lastEvaluation` of each group at `/api/v1/rules`). A
  sample with the value 0, or one from before the restart, does not end the wait. The times are compared with no
  margin, because the host and the containers share one clock and an error only costs one more scrape. Its limit is
  the limit of the wait for a quiet lab, `--quiet-limit-ms` or `LAB_QUIET_LIMIT_MS`, counted on its own, so the two waits together can take up to twice
  that limit. A wait
  that passes it stops the command with exit code 1, an error that names the scenario, the run and what Prometheus
  did not show (no sample of the lab service up after its restart, or no evaluation of the alert rules after it),
  and no result file. Then comes the wait for a quiet lab, so an alert of the restart that still fires or is pending
  ends first: an alert that the restart raises starts before the start of the run and does not count for the run.
- The wait for a quiet lab. Before the requests of each run, also the first, the command asks the API of alerts of
  Prometheus (`/api/v1/alerts`, at `--prometheus-url` or `LAB_PROMETHEUS_URL`, by default `http://127.0.0.1:` and
  `LAB_PROMETHEUS_PORT`, 9090) and waits until no alert fires or is pending. Its limit is `--quiet-limit-ms` or
  `LAB_QUIET_LIMIT_MS`, by default 180000 ms (3 minutes): the alert rules have a window of one minute, so an alert
  ends about one minute after the last bad answer, and three windows leave room for a slow evaluation. A wait that
  passes its limit stops the command with exit code 1, an error that names the scenario and the alerts that are
  still firing, and no result file: a run that starts with an alert still firing would get no event of its own.
- Only the messages of the run count. A message counts for a run when its `startTime`, the start of its alert from
  Alertmanager, is at or after the start of the run, less a margin of 1 second (the host and the containers share
  one clock). A late knock at the time limit, or a quiet message when the event of a run before closes, has the
  start of the old alert, so it does not give the run its action. A line of the record with no `startTime` is an
  error of the record. A container clock that is more than 1 second behind the clock of the host, as can happen
  when the engine of Docker runs in a virtual machine, drops the messages of the run with no error, and a knock
  becomes `no-knock`; keep the clocks in step before a run.

So one scenario for each folder is no longer needed to keep the scenarios apart.

The result file is JSON. It holds each scenario with its known answer, its `action` and whether it is `right`, the
count `falsePositives` (a knock for a scenario that needs no person) and the count `falseNegatives` (a scenario that
needs a person and gets no knock). The command changes no number and prints both counts, also when they are above
zero.

Each scenario of the result also names what decided its action, from the field `rule` of the messages of the record
after its start. `decidedBy` is `rule`, `model`, `time limit`, `closed before judgement` or `no message`: for a
`knock`, what decided the first knock; for a `no-knock`, `model` when a message came from the model, else
`closed before judgement` when a quiet message says that the event closed before the result, else `rule` for
another quiet message, else `no message`. A knock because the model failed or the cost limit of the day was
reached is `rule`: the model gave no number. `modelJudged` is `true` when a message of the scenario came from a
number of the model and the threshold. `rules` holds the texts of the rules of those messages, in their order, as
they are. The command takes these texts from the core of oneknock. The count `noPersonScenarios` is the number of
scenarios with the answer `no-person`, and `noPersonModelJudged` the number of them with `modelJudged` true; the
command prints the line `no-person scenarios that the model judged: <n> of <m>`. A `no-person` scenario where the
model did not judge (the event closed before the result, or no message came) is right, because no knock is its known
answer, but it did not test the model: a model that always says that a person is needed gets the same score
there. The exit code is 0 when each scenario ran and 1 when one could not run. Without `--agent`, the field `agent`
is `none`: a run with no agent that investigates ends each event at the time limit. With the agent of the lab
running, run `node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 420000`: the field
`agent` is `claude-code`, with a note that an agent investigated each alert. Set `--wait-ms` above the time limit of
one run of the agent, so the judgement of its result comes within the wait. The result of the real lab run of
the first version is in the part "The result of the lab run of 2026-12-17" below.

The runs of a scenario (#181). Each row of the result also holds `runCount`, the number of its runs, `rightRuns`, how
many of them were right, and `runs`, one entry for each run in order, with its `action`, `right`, `decidedBy`,
`modelJudged`, `rules` and `modelNumbers`: the numbers of the model of the messages of the run, in their order,
read back from the rule of each model message, and an empty list when the model gave none. `modelLowest` and
`modelHighest` are the lowest and the highest number of the model over all the runs, or `null` when the model gave
no number. With one run, the fields of the row before #181 keep their values. With more than one run: `right` is
true when each run was right; `modelJudged` is true when the model judged in each run; `action` and `decidedBy` are
the value of each run when all the runs have the same one, and `mixed` otherwise; `rules` holds the rules of all the
runs in their order. `falsePositives` and `falseNegatives` count each run. `noPersonScenarios` and
`noPersonModelJudged` count scenarios. `allRightScenarios` counts the scenarios that were right in each of their
runs, and `runsPerScenario` is the setting of the run; the command prints the line
`scenarios right in each of their runs: <n> of <m>`.

The times of a short fault (#186). Each run of a `short-fault` scenario also holds `faultEndedAt`, the time after
the answer of the last `end` request, as an ISO 8601 text in UTC (also when `end` was sent after a knock, a short wait
or a failure), and `alertStartTimes`, the `startTime` of each alert of the messages of the run, each one time, in the
order of the messages, as Alertmanager gave it. A run of another state holds neither. To check that the fault ended
first, compare: each time of `alertStartTimes` must be later than `faultEndedAt`. A start time before it means
that the alert fired while the fault was on, and the run did not test what it should.

A real lab run with 3 runs of each scenario:

```sh
node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3
```

The wait of 780000 ms (13 minutes) is above the time limit of 600 seconds of `lab/configuration.json`, so a knock at
the time limit is still seen. A run with no knock waits the full wait, so the three `no-person` scenarios take about
13 minutes for each run; with the six scenarios of `lab/scenarios/`, 18 runs and a wait for a quiet lab before each,
such a run takes about two and a half to three hours.

### The result of the lab run of 2026-12-17

The run. Date 2026-12-17, commit `1bebeed` of `main`. Six scenarios, 3 runs each, 18 runs; each scenario started
in a clean lab. The agent: Claude Code with the model `claude-opus-5-5`. The model that judges: `claude-haiku-5-5`,
thinking off, threshold 0.5. The lab service: faultline 0.2.0. 9 runs have the known answer "a person is needed"
(`person`) and 9 have "no person is needed" (`no-person`).

The counts. False negatives: 0. False positives: 1. Right runs: 17 of 18. Scenarios right in each of their 3 runs:
5 of 6.

The limit of zero holds for false negatives and does not hold for false positives: one knock in 18 runs did not
need a person. So by the measure of `docs/product.md` the first version is not done, and its state stays "in
progress".

| Scenario | Known answer | Action of the 3 runs | Decided by | Numbers of the model |
| --- | --- | --- | --- | --- |
| `d1` (one product fails) | `person` | knock in 3 of 3 | the model | 0.97, 0.97, 0.95 |
| `d2` (an order with one product fails) | `person` | knock in 3 of 3 | the model | 0.97, 0.96, 0.97 |
| `downtime` (full stop) | `person` | knock in 3 of 3 | the rule "an urgent event gets a knock" | none: no model |
| `healthy` | `no-person` | no alert and no message in 3 of 3 | no message | none |
| `short-chaos-failures` | `no-person` | quiet message in 3 of 3; in each run the agent reported that the fault had stopped | the model | 0.10, 0.12, 0.05 |
| `short-chaos-latency` | `no-person` | right in 2 of 3. Run 1: no alert fired, no message. Run 2: knock. Run 3: quiet message | run 1: no message; runs 2 and 3: the model | run 2: 0.60; run 3: 0.35 |

The wrong run is `short-chaos-latency`, run 2. The agent saw that chaos mode was off. Its report was not sure: the
cause has probably stopped, but no product request came after it to show that answers are fast again. The
instruction for the model says that a person is needed when the result is unclear or only guesses. The model gave
0.60, above the threshold 0.5, and oneknock knocked. In run 3 the report was almost the same (probably stopped, not
confirmed), and the model gave 0.35. So for a result that is not sure, the number of the model lies near the
threshold, and the action can differ from run to run.

The limits of the run:

1. In run 1 of `short-chaos-latency` no alert fired, so the run is right but did not test the judgement. The mean
   answer time was near the limit of 1 second of the alert rule, so the alert does not fire each time.
2. In run 2 and run 3 of both short faults, the alert started 2 to 4 seconds before the fault ended, because the
   measurement existed from run 1. In each of these runs the agent still read the lab after the fault was off.
3. In `short-chaos-latency`, the restart of the lab service between run 2 and run 3 raised `TargetDown`, and
   oneknock knocked by the urgent rule. The scenario command leaves this knock out of run 3, because the alert
   started before the run. It is a knock that the lab itself caused, and the counts above do not hold it.

The earlier runs with 3 runs of each scenario:

- 2026-12-16, commit `ffe6f7b`: 15 of 18 right, 3 false positives, 0 false negatives. Two of the knocks came from
  the restart of the lab service (corrected by #183), one from the model on a short slowness.
- 2026-12-16, commit `bb8a63e`: 15 of 18 right, 3 false positives, 0 false negatives. In each of the 3 runs the
  agent read the lab while the short fault was still on (corrected by #186).

To repeat the run, check out the commit `1bebeed`, follow the steps of "Start the lab" above (start the five parts,
and start the agent of the lab with `node lab/agent.ts`), then run:

```sh
node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3
```

The numbers of the model can differ from one run to the next, so a repeat can give another action for a result
that is not sure.

The evidence of the run, the records, the logs and the text of each result of the agent, stays with a person and
is not in the repository.

## How oneknock is built

oneknock is built with [Charter](https://github.com/lyudmylan/charter).

## State

The first version is in progress.

## License

Apache 2.0. See `LICENSE` and `NOTICE`.
