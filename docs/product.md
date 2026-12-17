# oneknock

oneknock judges when a person is needed in human-in-the-loop scenarios, and then it knocks. A knock is
a push to the person to act now. oneknock serves a human-agent team. In such a team, agents do part of
the work, and a person must be brought in exactly when needed. On-call is the first use case. There an
agent investigates each alert, and oneknock judges whether the engineer on call is needed.

In a human-agent team, a person owns each result. One CTO with three agents is such a team. The first
user is the engineer on call, and the problem is to get alerted only when needed.

oneknock does not start the agent and does not investigate. The monitoring of the team sends oneknock a
copy of each alert. The agent that investigates sends oneknock its steps while it runs, and its result
at the end. oneknock judges when the alert arrives, when the result arrives, and when the time limit
passes. A severe alert gets a knock at once, and full downtime is such an alert. Any other alert waits
for the result of the agent. A result gets a knock, or it gets one message with the evidence, and the
message wakes nobody. A repeat of the same alert sends no second message. When the time limit passes
with no result, oneknock knocks. Each knock carries what the agent found until that moment. A push
through a channel with no encryption carries a short text with no evidence. oneknock records each
judgement with its evidence and the cost of its model calls. A team sets a limit on that cost per day.
At the limit oneknock calls no model, and it knocks. The limit is the setting `costLimitPerDay` of the
configuration, in US dollars; a day is a day in UTC, and with no setting there is no limit. The sum of the day
comes from the record when a database is set, so it survives a restart; with no database it lives in memory and a restart starts it at zero.

With a database (`ONEKNOCK_DATABASE_URL`), the record store holds one row for each judgement, at each of the three
moments: the arrival of an event, a result, and the time limit. A row holds every input of the judgement: the values of
the event, the text of the result, the steps, the knowledge as the model got it (each file, its path and its text, in the
order the model got them), and the rules, the model (its kind and its options, never a key or a password), the
instruction and the threshold that were in force. It holds the outcome too: the rule or the number that decided, the
full output of the model, the exact model that answered, the cost of the call, the action (a knock, a quiet message, or
none) and the time. A judgement that sends no message is a row too, with its reason: a repeat of an open event, an event
that was closed, an event that no rule matches, a result of an unknown event, a second result. A model that is not called
leaves its values empty, and the row says why with its rule; a failed call that cost something keeps its cost. A failed
push does not remove the row: it holds the action that was asked. Each row holds its team. What can stand in a row: the
record keeps the text of log lines, the steps and the text of the result as the agent gave them, and the values of the
event as the detector gave them, with no cleaning, so customer data that stands in them stands in the record. The record
holds no key and no password. The record also holds what did not lead to a normal judgement, in four kinds of rows: each
rejected call (the time, the method, the path and the reason, never a token and never the body; the row has no team,
because the sender is not known), each call of an agent that names an event that oneknock does not know, each late
result (a result after the knock of the time limit or after the close of the event, with its text), and each try of a
push (the message, the number of the try, the answer of the channel, "accepted" or "failed", and the time). The time
that a row is kept and a way to read the record come later. With no database oneknock records nothing.

A channel answers "accepted" or "failed". When a push fails, oneknock tries it again: the setting `channelTries` of the
configuration sets the number of tries for one message (default 3; one means no second try), `channelWaitMs` the wait between two tries (default 1000 milliseconds), and
`channelTimeLimitMs` the time limit of one write (default 10000 milliseconds; a write that passes it counts as failed).
A message that was accepted is never sent a second time. A write that passes its time limit is dropped, and
oneknock tells the channel to stop it: the recording channel then writes no line, and a push to a phone ends its
request. A push that the server already took before the limit can still arrive, so such a message may appear
twice. The answer to the sender of an event waits for the tries, up to
`channelTries` times (`channelTimeLimitMs` plus `channelWaitMs`), about 32 seconds with the defaults; a sender
with a shorter time limit may send the event again. After the last failed try the message is not sent, and
the event is judged again at its repeat, at the next check of the time limit, or at the next result. Each failed
try gives one line to the error output.

The push to a phone goes through the app Bark on an iPhone. The setting `channel` of the configuration selects it
(`{ "kind": "bark" }`, with the optional `server` (no query, no fragment, no credentials), default `https://api.day.app`); the default is the recording
channel. The device key of the phone and the key of the encryption are settings of the process,
`ONEKNOCK_BARK_DEVICE_KEY` and `ONEKNOCK_BARK_KEY` (16 bytes), and never stand in the file. A knock is a push of
the level `critical`, with `call` set to `1`, and a quiet message is a push of the level `passive`; both
carry the group `oneknock`. The content is encrypted with AES-128-CBC and the key of the phone, with a new random IV for each push:
the title, the text of the agent and its steps, the level and the group are inside, and the body that
the Bark server gets holds in plain text only the device key, the `ciphertext` and the `iv`. So the server sees no
text of the result and no step. A push has a limit of 2500 bytes of its content before the encryption, because the
documents of Bark give none and a push of the phone system holds 4096 bytes. When the evidence is over the limit it is cut: the
steps first, then the text. The title then says `(cut)`, and the body says what is left out. A knock is never
failed because of its size. A status 2xx is "accepted"; each other status and each network error is "failed", and
the tries above apply. The level stands inside the encrypted part only, and the form of the IV and the padding
follow the documents of Bark as far as they go: only a real phone can confirm them.

The push to an Android phone goes through the app ntfy. The setting `channel` selects it (`{ "kind": "ntfy" }`, with
the optional `server`, default `https://ntfy.sh`). The topic and the access token are settings of the process,
`ONEKNOCK_NTFY_TOPIC` and `ONEKNOCK_NTFY_TOKEN` (the token is optional), and never stand in the file. ntfy does not
encrypt the content, so the server and the network see each push, and a push holds no evidence: it names the event,
the level and the reason of the judgement, and holds no text of the result and no step; those stay in the record. A
knock is a push of the priority 5, and a quiet message is a push of the priority 2. On the public server the name of
a topic works as a password. A status 2xx is "accepted"; each other status and each network error is "failed", and
the tries above apply. Whether the priority 5 passes the "Do Not Disturb" mode is open: only a real phone shows it.

Rules decide the clear cases: a severe alert, the time limit, and a result that the agent marks
as inconclusive. A model judges the other results and returns a number for its confidence. The model
also reads the knowledge about the services of the team: Markdown files in a folder that the
setting `knowledge` of the configuration names, with a limit for their size. Knowledge over the limit
is a failure of the model, and oneknock knocks. A threshold turns the number into the action: a number at the threshold or above gives a knock, and a
number below it gives a quiet message. When the model fails, oneknock knocks. The team sets the model,
its instruction, its threshold and the time limit of one call in one setting, `model`, of the configuration
file. The setting `costLimitPerDay` has no effect without the setting `model`. The rules and the threshold come with defaults, and each team sets its own.

The model of the kind `jev` calls the service of Jev. The setting `model` selects it: `kind` is `jev`, and `options` holds `model` (the exact name, for example `jev-1.14.0`), `url` (the address of the service, with no query, no fragment and no credentials) and `inputPricePerMillion` (the price in US dollars for one million input tokens, a number of at least 0); `instruction`, `threshold` and `timeLimitMs` stay the fields of the setting. The name `jev-latest` is allowed, but it moves with each release of Jev, so a team that wants a stable number names a version. The API key is a setting of the process, `ONEKNOCK_JEV_API_KEY`, never of the file; without it, or with a space or a control character in it, oneknock ends at its start with the exit code 1 and an error that names the variable and holds no value. In one call, the identity and the start time of the event, the text of the result, the knowledge (the path and the text of each file), the instruction and the model name leave oneknock, to the address of the configuration, and the key goes only in the header `Authorization`. oneknock asks one question of the type `noul`, and the number of its answer, from 0 to 1, is the probability that a person is needed: it is the confidence number. The output of the model is the full answer, with the exact model that answered. The cost of a call is the input tokens of the answer times the price of the configuration, divided by one million; output tokens are free, and the cost has no other source than the `usage` of the answer, so the invoice of Jev is the check. A status outside 2xx, a network error, a call over its time limit, and an answer with no number from 0 to 1 are a failure of the model, and oneknock knocks; there is no retry, so a 429 or a 529 is a knock at once. The documents of Jev limit a request to 64,000 tokens and the state with one question to 32,000 tokens; a longer request is a 400, so a failure and a knock, and oneknock does not count or cut the tokens.

The model of the kind `claude` calls the Claude API through the official package `@anthropic-ai/sdk`. The setting `model` selects it: `kind` is `claude`, and `options` holds `model` (the exact name, for example `claude-haiku-5-5`; a required text, and oneknock holds no default model), `inputPricePerMillion` and `outputPricePerMillion` (the prices in US dollars for one million input tokens and for one million output tokens, each a number of at least 0), and the optional `thinking` (the only value `"disabled"` turns thinking off: the request holds `thinking` with the type `disabled`; any other value ends oneknock at its start with an error that names `model.options.thinking`). The default is no setting: thinking is not turned off, the request holds no field `thinking`, and the model keeps its own default. Not each model accepts thinking off: in the reference of the Claude API read on 2026-12-13, `claude-haiku-5-5` accepts it, and `claude-opus-5-5` and `claude-sonnet-5-5` refuse it. oneknock keeps no list of models, so a refused call is a failure of the model, and oneknock knocks. `instruction`, `threshold` and `timeLimitMs` stay the fields of the setting. The example prices, from the documents of the Claude API in the state of 2026-11-03 (https://platform.claude.com/docs): `claude-haiku-5-5` costs 0.10 and 0.50, and `claude-opus-5-5` costs 4 and 20, for a prompt up to 100,000 tokens. A price depends on the size of the prompt and changes, so the team reads the current prices and sets its own. The API key is a setting of the process, `ONEKNOCK_CLAUDE_API_KEY`, never of the file; without it, or with a space or a control character in it, oneknock ends at its start with the exit code 1 and an error that names the variable and holds no value. In one call, the identity and the start time of the event, the text of the result, the knowledge (the path and the text of each file), the instruction and the model name leave oneknock, to the Claude API, and the key goes only in the header of the request. The instruction is the system prompt; the rest is one message of the user. The model answers in a structured output with one number from 0 to 1, the confidence that a person is needed: it is the confidence number. What returns is the answer, which oneknock keeps whole as the output of the model, with the exact model that answered. The cost of a call is the input tokens of the answer times the input price, plus the output tokens times the output price, each divided by one million; the cost has no other source than the `usage` of the answer, so the invoice of Anthropic is the check. A failure of the model is an error of the package (a status such as 400, 401, 429 or 529, or a connection error), a call over its time limit, a stop reason other than a normal end (among them `refusal` and `max_tokens`), and an answer with no number from 0 to 1; oneknock knocks. The time limit of the setting is the time limit of the client, which does not retry, so a 429 or a 529 is a knock at once. A failure whose answer reports `usage` still reports its cost. oneknock does not count or cut the tokens before a call; the limit of the size of the knowledge is the guard.

The monitoring of the team creates the alerts. The repository holds default alert rules as a
configuration template for that monitoring, and a team replaces them with its own. The default alert
rules work only where the services of the team report measurements under the names that the rules use.

A team connects its monitoring and its agent to oneknock once, at setup. A setup agent writes the
configuration, and a knowledge agent writes the knowledge about the services of the team. An engineer
of the team runs both in a coding agent, and reviews and applies the result.

oneknock knocks every time a person is needed and only then. A false positive is a knock that did not
need a person. A false negative is a missed alert, when a person had to receive a knock but did not. On
the scenarios of the oneknock lab the limit for each error is zero. The oneknock lab runs a small
service with seeded defects, and each scenario has a known answer. In the healthy scenarios the known
answer is "no person is needed". Some scenarios stay unseen while the rules and the threshold are
tuned, and the limit holds for them too. The repository publishes both counts as they are. This is the
claim of the on-call use case, and it holds for the lab scenarios only. oneknock promises no zero on
the services of a team.

The first version holds the on-call use case only, with one agent that investigates. It is done when
oneknock runs every lab scenario from alert to action, the count of each error is zero, and the
repository publishes the result.

The first version leaves out:

- The judgement during the run of the agent, and the check of the result against the steps. The first
  version uses the steps only for the content of a knock. The judgement during the run comes in the
  second version. The check of the result against the steps comes later.
- A second use case.
- Actions that change a system. The agent only reads, and oneknock only judges and knocks.
- Use on the services of a real team. The first version runs on the lab service only.
- A schedule of who is on call, and a next person when nobody answers. The first version knocks one
  person.
- Other channels, such as PagerDuty and Slack. The first version has one channel, a push to a phone.
- A user interface.

## Direction

The goal of the current period is the first version. The second version adds the judgement during the
run of the agent. It covers a danger that no alert rule covers, such as a disk that fills in ten
minutes. A second use case comes later.

## Parts

- The core receives the alert, the steps and the result, judges, sends the knock or the message, and
  records each judgement with its cost. Its code has no on-call term in it and uses nothing from a use
  case, and a test checks this. Its first code judges an event with one rule, and it judges at the time
  limit and at the result with rules, and a result that no rule decides goes to the model of the
  configuration (the kinds `stored`, `jev` and `claude`). It keeps the steps of the agent for each event, and a knock that
  comes from a result, or from the time limit, holds them. The rest is not built yet.
- The MCP server is in the process of oneknock, at the address `/mcp`, and each call holds a token. A coding agent
  of the team calls three tools: `send_test_event` sends a test event, so the person sees that the channel works,
  `read_judgement` reads the stored judgements of one event, and `create_token` makes a token for one sender of the
  team, the detector or the agent, and shows it one time. A token is stored as a hash only, and the tool needs the
  database. The first call needs a token of the settings of the process.
- The installation: a team installs oneknock in its own environment with one Docker Compose file, which holds
  oneknock and PostgreSQL, so the open events survive a restart.
- The replay is a command, `node src/replay.ts`. A person who changes a rule or the threshold runs it to see
  what each judgement of the record gives now. It reads the rows of one team, applies the rules and the
  threshold of today to the saved output of the model, and prints the action of then and the action of now,
  with the counts at the end: kept, changed, and needs a new call. It calls no model, sends no message and
  changes no row. It proves what the rules and the threshold of today give for the output of then. It does
  not prove how a new model or a new instruction would judge: for such a judgement it gives no action of now
  and says that it needs a new call, which is an evaluation.
- The oneknock lab starts with one command: the Docker Compose file `lab/compose.yaml` names its five parts
  and their versions (oneknock, PostgreSQL, the lab service, Prometheus and Alertmanager), and the README says
  how to start it. Alertmanager sends each alert to oneknock and to the agent that investigates, which runs
  outside the file: the agent of the lab, `node lab/agent.ts` on the host of the engineer, starts one run of Claude
  Code in headless mode for each new firing alert, one event at a time, with tools that only read the lab service
  and Prometheus, and the run sends its steps and its result to oneknock through the four hooks of Claude Code. It
  uses the Claude Code account of the engineer. Prometheus loads the default alert rules (see the next item). One command, `node lab/scenarios.ts <folder> <result file>`, runs the lab scenarios from alert to action and writes the count of false positives and the count of false negatives as they are; a scenario is one JSON file with a known answer, and the folder `lab/scenarios/` holds the first four (D1, D2, full downtime, healthy) and two short faults where an alert fires and no person is needed (`short-chaos-failures` and `short-chaos-latency`: chaos mode of the lab service is turned on for a short time and off again, and each short fault ends before its alert can fire, so the agent always investigates a fault that is over; the result names for each run of a short fault the time when it ended and the start time of each alert of the run, so a reader can check that the fault ended first, also in the rare case where a scrape falls inside the short second burst before the end). The result names what decided each action (a rule, the model, the time limit, or an event that closed before a judgement) and how many `no-person` scenarios the model judged, because a `no-person` scenario where the model did not judge is right but does not test the model. Each scenario can run a set number of times in one run of the command (`--runs`, by default 1), because the answers of a model can change from one run to the next: the result shows for each scenario its runs, how many were right, the action, what decided it and the numbers of the model of each run, the lowest and the highest number of the model, and how many scenarios were right in each of their runs. Before each run the command waits until Prometheus has seen the lab service up again after its restart and has evaluated the alert rules after it, because its sample of before becomes stale, and then until no alert fires, so an alert that the restart raises does not count for the run, and a run counts only the messages of its own alerts, so no alert of one run reaches the next. A run with no agent that investigates ends each event at the time limit, and the result file says so; with the option `--agent claude-code`, the result file names the agent that investigated each alert. In the lab, oneknock reads the lab configuration `lab/configuration.json`: the defaults of the on-call use case plus a Claude model (`claude-haiku-5-5`, threshold 0.5, thinking turned off with `"thinking": "disabled"`, because the answer is one number with a limit of 200 output tokens, and thinking can spend them so that the answer stops with `max_tokens` before the number) that judges each result of the agent that no rule decides, and a cost limit of 1 US dollar per day; the key is `ONEKNOCK_CLAUDE_API_KEY` in `lab/.env`. The default file `on-call/configuration.json` holds no model, so an installation with no key still starts. The README says how to run it and how to read the result.
- The on-call use case holds the default rules, the default model with its instruction and its
  threshold, the template of alert rules, the lab scenarios and the results. Today it holds two things: the
  default configuration file `on-call/configuration.json`, with the rule "an urgent event gets a knock",
  the format of Alertmanager and the time limit, and the default alert rules (see the next item). A team
  copies the files and changes the copies. The default model, the template of the rules by which the
  detector raises events are not built yet; the first lab scenarios are in `lab/scenarios/`.
- The default alert rules are the file `on-call/alert-rules.yml`, with four general rules: a share of answers with a status from 500 to 599, a rate of exceptions that no code handled, a mean answer time, and a target that Prometheus cannot read. Together they fire for the two seeded defects of the lab service, for chaos mode, for a slow answer and for full downtime; the healthy state fires none. The rule for a target that cannot be read has `severity` `critical`, so oneknock knocks at once. The default rules work only where the services of a team report measurements under the names that the rules use (`http_requests_total` with `status` and `path`, `http_exceptions_total`, `http_request_duration_seconds_sum` and `_count`, and `up`). A team copies the file, replaces the expressions and the names with its own, and adds the file to `rule_files` of its Prometheus. CPU burn, a hang and held memory change no measurement, so they get no rule: they are a danger that no alert rule covers (#21).
- The setup agent is a skill, the folder `skills/oneknock-setup/`. An engineer runs it one time in a coding
  agent, inside the repository of the team. It asks for the address of oneknock, the label of an urgent alert,
  the time limit, the model and the channel, and it writes three files: the configuration file of oneknock,
  the lines for Alertmanager, and the four HTTP hooks for Claude Code. It gets a token for each sender through
  the MCP server, shows each one time, sends a test event and reads its judgement, and then hands over to the
  knowledge agent. It applies nothing, writes no token into a file and pushes nothing: the engineer reviews its
  result as a normal change.
- The knowledge agent is a skill, the folder `skills/oneknock-knowledge/`. An engineer runs it in a coding
  agent, inside the repository of the team. It reads the code, the configuration, the alert rules and the
  documents of the operation, and writes one Markdown file for each service into the knowledge folder, in the
  Open Knowledge Format, version 0.3. Each statement names its source, and a part with no source reads "not
  found". The files carry the key `generated`; the engineer reviews them and adds `verified`. A second run
  changes only the files that are out of date. It applies nothing and pushes nothing.

The repository holds the first code of the core, an HTTP endpoint for events, steps and results that reads the format of
Alertmanager, a store of events in memory or on PostgreSQL (with the setting `ONEKNOCK_DATABASE_URL`, the open events, their steps and the sessions of the agents survive a restart) and a recording channel today, and oneknock starts as one
process. An agent on Claude Code connects with configuration only: a team adds four HTTP hooks to the
settings of Claude Code (see the README), and oneknock gets the steps and the result of each run at
`POST /claude-code`. The agent does not change, and the answer of oneknock never changes its run. Each call to the endpoint carries a token, and a call with no valid token gets 401 and starts
nothing. The tokens come from a setting of the process, all of them for the first team, and no token
stands in the repository. The rules, the time limit and the event formats of a team are one JSON
configuration file that oneknock reads at its start; with no file named it reads the default file of the
on-call use case (see the README). [`architecture.md`](architecture.md) says how oneknock
is built.
