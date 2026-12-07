# Architecture map

The parts of oneknock, how they connect, and why each part is built this way. Each change request that
adds a part adds a row. [`product.md`](product.md) says what oneknock is.

The core of oneknock serves more than one use case, so this document uses generic words. The section
[The on-call use case](#the-on-call-use-case) shows the same flow in the words of on-call.

## Terminology

- An event is something that happened and that can need a person. In on-call an event is an alert.
- The detector is the system that watches another system and raises events. In on-call the detector is
  the monitoring of the team.
- The agent of the team is the agent that works on an event. A step is one tool call of that agent with
  its output. The result is the last message of the agent, when its work on the event ends.
- The person in the loop is the person who gets the knock. The rest of this document says "the person".
- A team is the client of oneknock. It is a human-agent team with its own configuration, its own tokens
  and its own data.
- A knock is a push to the person to act now. A quiet message is a push that wakes nobody.
- The oneknock lab is the installation where a use case is measured against scenarios with a known
  answer.

## The flow

```mermaid
flowchart LR
  subgraph team[A team]
    D[Detector]
    A[Agent of the team]
    CA[Coding agent<br/>setup agent, knowledge agent]
  end
  subgraph ok[oneknock]
    H[HTTP endpoint]
    M[MCP server]
    C[Core<br/>judges]
    S[(Record store)]
    K[Knowledge store]
    CH[Channel]
  end
  D -->|event| H
  D -->|the same event| A
  A -->|steps and result| H
  CA -->|setup tools| M
  CA -->|writes, an engineer reviews| K
  H --> C
  M --> C
  C --- S
  K --> C
  C -->|knock or quiet message| CH
  CH --> P[Phone of the person]
```

The detector raises an event and sends it to the agent of the team and to oneknock. oneknock does not
start the agent. The agent sends its steps and its result to oneknock. Each sender has its own token,
and each token belongs to one team. oneknock rejects a call with no valid token and records the
rejected call.

The core judges at three moments: when the event arrives, when the result arrives, and when the time
limit passes. Rules decide the clear cases, and no model takes part in a rule. An urgent event is such
a case, and it gets a knock at once. For the other results a model reads the event, the result, and the
knowledge about the services of the team. The model returns a confidence number, and a threshold turns
the number into a knock or a quiet message. The channel sends the knock or the quiet message to the
phone of the person. The first version uses the steps only for the content of a knock. A later version
also checks the result against the steps.

The rules, the model with its instruction and its threshold, and the time limit are configuration. A
use case is a set of defaults for them. The configuration of a team starts as a copy of the defaults of
its use case, and the team changes its own copy. The core holds only the code that reads the
configuration and applies it. The code of the core does not include specifics of a use case, and a test
checks this; a second test checks the same values for the rest of `src/`. Today the on-call use case holds one
thing: its default configuration file, `on-call/configuration.json`.

A team connects its detector and its agent to oneknock once, at setup. The setup agent and the
knowledge agent are two skills. An engineer of the team runs them in a coding agent, the tool that the
engineer uses to write code, inside the repository of the team. The setup agent writes the
configuration, and the knowledge agent writes the knowledge. The engineer reviews and applies the
result. The two skills reach oneknock through its MCP server. MCP is the standard way for an agent to
call the tools of a service. The two skills work at setup only. At run time oneknock runs its code and
one model call per judgement.

The setup agent, the knowledge agent and the MCP server belong to the first version. In the first
version the team is the oneknock lab, and the engineer who runs the lab is its person.

## How the core behaves

- The detector gives each event an identity. Two events are the same when they have the same identity
  and the same start time. An event stays open until the detector says that it is closed. A repeat of
  an open event starts no new judgement and no new message. An event that was closed starts nothing
  again. An event whose message failed is judged again at its repeat.
- The knock at the time limit goes to an open event that has no knock. An event that got a knock at its
  arrival gets no second knock at the time limit. A result ends the wait: an event with a result gets no
  knock at the time limit. A result for an event that has its knock gets a quiet message and no second
  knock. A second result for one event starts nothing. A result that no rule decides goes to the model:
  a number at the threshold or above gives a knock, a number below it gives a quiet message that names the number and the threshold, and a failure of the model (an error, a call over its time limit, an output with no number from 0 to 1) gives a knock with the reason. With no model in the configuration, such a result gets a knock. A knock that comes from a result holds the steps of its event, in
  the order of their arrival (the Channel row says when `steps` is absent). A step for an event that is not known starts nothing. A knock at the time
  limit holds the steps of its event too, in the order of their arrival, as they came, with the same
  rule as a knock from a result. A step that arrives after the knock starts no new message.
- Each call of the agent names its event with the identity and the start time. The agent works on one
  event at a time in one run. oneknock records a call that names an event it does not know, and that
  call starts nothing. An agent on Claude Code names no event in its tool calls: its hooks send the
  prompt, which holds the identity of an open event, and the calls of the same session belong to that
  event. A run whose prompt names no open event starts nothing, and the time limit gives the knock.
- A result that arrives late gets a quiet message and no knock. A result is late when the time limit
  already caused a knock, or when the event is already closed. The record keeps the late result.
- The time limit starts when the event arrives at oneknock. It is a setting of the team, with a
  default. The default comes from a measurement of the agent in the oneknock lab.
- A team sets a limit on the cost of model calls per day. At the limit oneknock calls no model. It
  knocks, with the evidence and the reason. The limit is the setting `costLimitPerDay`; a day is a day in UTC. The sum of the day lives in memory until the record store exists, so a restart starts it at zero.
- A channel answers "accepted" or "failed". oneknock tries a failed push again, and the number of tries
  is a setting. The record holds each try.
- The record holds every input of a judgement, the full output of the model, and the cost of the model
  call. A replay reads the stored output and applies the rules and the threshold again, with no model
  call. A changed model or a changed instruction needs a new call. That is an evaluation, and it is not
  a replay.

## Where oneknock runs and where the data goes

oneknock has two ways to run. In the self-hosted way a team installs oneknock in its own environment,
and its data stays there. In the hosted way one installation serves many teams. The first version is
the self-hosted way. One Docker Compose file is the installation, and it holds oneknock and PostgreSQL.
The hosted way comes later. Each stored row holds its team from the first version, and a team reads its
own rows only.

oneknock stores events, steps, results and the knowledge about the services of a team. Steps and
results can hold log lines and customer data. The data leaves oneknock at two points: the model call
and the push to the phone. A team chooses its model and its channel in the configuration. oneknock
calls the model with an API key of the team, and keys stay outside the repository.

A channel protects the content of a push from each server outside the team. The first version has one
kind of channel, a push to a phone, and it ships two free push apps for it. Bark serves an iPhone, and
oneknock encrypts each push with a key that only the phone holds. ntfy serves an Android phone. ntfy
has no such encryption, so a push through ntfy carries a short text with no evidence.

## Parts

| Part | What it does, and why it is built this way | Where | Since |
|---|---|---|---|
| Core | Judges at the event, at the result and at the time limit. Reads the configuration and applies it. Its code does not include specifics of a use case | `src/core/` holds the judgement at the event with rules, and the interface `EventStore` in `src/core/event-store.ts`, through which it keeps the state of the events, with the time of their arrival and whether they got a knock. `src/core/time-limit.ts` holds the judgement at the time limit: an open event with no knock and no result gets one knock, and the store marks it before the send, so two checks give one knock. `src/core/result.ts` holds the judgement at the result: the store marks the event as having its result first, so two calls give one message. A marked-as-inconclusive result gets a knock. A result that no rule decides goes to the model of the configuration (a number at the threshold or above gives a knock, a number below it a quiet message, a failure of the model a knock), and it gets a knock only when no model is set. Before it calls the model, `callModel` reads the `KnowledgeSource` of the setting; a read that throws is a failure of the model, with the reason `the knowledge was not read: <reason>`, and the model is not called. Before the read of the knowledge and the call, a result at the cost limit of the day gets a knock with its reason and calls no model (see the row Model). A result for a closed event or for an event with its knock gets a quiet message, and an unknown event or a second result starts nothing. A failed message unmarks the result, so the next call judges it again. A knock that comes from a result holds the steps of its event, read from the store after the result is marked, with no value `steps` when the event has no step. A knock at the time limit holds the steps of its event the same way, read after the event is marked as knocked, and has no value `steps` when the event has no step; when the read fails, the core unmarks the event and puts the message in `failed`, so the next check sends the knock. `src/core/step.ts` holds the type `Step` and `recordStep`, which stores a step and gives back whether the event is known; it judges nothing and starts nothing. The rest is planned | |
| HTTP endpoint | Accepts the calls with events, steps and results, checks the token and the input, and passes them to the core. It is thin and sits outside the core, so the hosted way can run it as a service | `src/http/` holds `POST /events`, which checks the four values of an event and passes them to the core, and `POST /events/<name>`, which reads the body with the format of this name from the options and gives each event to the core in order with one time of arrival for the call. The answer is 200 with `messages` and `faulty`; 400 with `{"error": "<reason>"}`, where the reason comes from the format and holds no value of the body, and nothing is judged (the same reason follows the path in one line to `writeError`); 404 for a name that the map does not hold; 405 for a method other than POST; 500 when the channel fails, after the other events are judged. A refused call and each faulty item give one line to `writeError`, which is the error output by default. `POST /results` takes a result in a plain form: a JSON object with `identity`, `startTime` and `text` (text that is not empty) and `inconclusive` (true or false). The answer is 200 with `{"message": <level>}`, or null when no message was sent; 400 with an error that names the wrong value, and nothing is judged; 405 for a method other than POST; 413 for a body over the limit; 500 when the channel fails. A result for an event that is not known gives one line to `writeError`. `POST /steps` takes a step in a plain form: a JSON object with `identity`, `startTime` and `call` (text that is not empty) and `output` (text, which may be empty). The answer is 200 with `{"known": true}` when the step is stored, and 200 with `{"known": false}` for an event that is not known, with nothing stored and one line to `writeError`; 400 with an error that names the wrong value; 405 for a method other than POST; 413 for a body over the limit. `POST /claude-code` takes the calls of four hooks of Claude Code, `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure` and `Stop`, and reads the value `hook_event_name` for the kind (the reading is `src/format/claude-code.ts`, the handler is `src/http/claude-code.ts`, and the core holds no term of Claude Code). A prompt that holds the identity of an open event, found with `EventStore.openEvents` (the identity must stand whole in the prompt, with no letter or digit of any script, `_` or `-` on either side, so `event-1é` and `xevent-1` do not match `event-1`, while a full stop ends an identity; a prompt that holds the identities of two or more open events matches none (one identity with two start times is one event: the last stored wins; a character is read by code point, so a letter outside the basic plane counts too); the start time comes from the store), binds its `session_id` to that event in a map in memory, which a restart empties until the record store exists. A prompt first removes the old binding of its session, so a prompt with no match, or with two or more matches (one line to `writeError`), leaves the session with no event. The map has no bound and only grows until the record store exists. A `Stop` with empty text is dropped with one line to `writeError`. A later `PostToolUse` or `PostToolUseFailure` of that session goes through `recordStep` (`call` is the tool name and its input as JSON, `output` is the response or the error), and `Stop` goes through `judgeResult` with `last_assistant_message` as text and `inconclusive` false, because the agent marks nothing; so the rules for a second and a late result hold. A run with no match starts nothing and gives one line to `writeError`; the time limit gives the knock for each event. A hook call over the limit of 1 MB is refused with 413, so a step with a large output of a tool is not stored, and the run of the agent does not change. Each accepted call, also one with no match, gets 200 with an empty body, because Claude Code reads a JSON object in an answer 2xx as the output of the hook and it can change the run. A body that is not JSON, another `hook_event_name` or a missing `session_id` gets 400; a failed send gets 500, which does not block the run, and the next `Stop` judges again. Each call to each of the five addresses carries a token in the header `Authorization: Bearer <token>`, and the endpoint checks it before the method, the path, the format and the body. A call with no such header, with another scheme, with an empty token or with a token that is not in the list gets 401, with a JSON error that does not name the token and the header `WWW-Authenticate: Bearer`; an address that does not exist gets 401 too, so it tells nothing to a sender with no token. Nothing is judged, stored or sent for such a call. The comparison is on SHA-256 hashes with `crypto.timingSafeEqual`, so its time does not depend on the place of the first different character. Each rejected call gives one line to `writeError`: the method, the path and the reason (`no token` or `unknown token`), never a token. The record of a rejected call in the record store comes with the record store. Choice: one list of tokens in a setting of the process, all of them for the first team, with no token in the repository. Reason: the first code has one team, and a token that stands in a file leaks with the file; the configuration of a team comes later | |
| Start of the process | Starts oneknock as one process with `node src/main.ts`. It reads six settings: `ONEKNOCK_RECORD_FILE`, `ONEKNOCK_TOKENS` (the tokens that oneknock knows, separated by commas; each one is at least 16 characters with no space inside; without a token the process ends with the exit code 1 and an error that names the variable and holds no token), `ONEKNOCK_PORT` (default 8080), `ONEKNOCK_HOST` (default `127.0.0.1`), `ONEKNOCK_CONFIG_FILE` (the path of the configuration file of the team; see below) and `ONEKNOCK_STOP_WAIT_MS` (a whole number of milliseconds, default 5000; the limit of the wait at the stop, which a test sets small). The configuration lives in one JSON file, which `src/configuration.ts` reads and checks at the start: `rules` (each one a name, one condition `when` with `value` and `equals`, and an action), `timeLimitSeconds` (1 to 86400, default 600; the default holds until the lab measures the agent), `channelTries` (the number of tries for one message, a whole number from 1 to 100, default 3; one means no second try), `channelWaitMs` (the wait between two tries, 0 to 3600000, default 1000) and `channelTimeLimitMs` (the time limit of one write of the channel, 1 to 3600000, default 10000; a write that passes it counts as failed; decision of 2026-12-03 in the group #10), `model` (optional; `kind`, `options`, `instruction`, `threshold` from 0 to 1 and `timeLimitMs` from 1 to 600000, the time limit of one call; the one kind is `stored`, with the option `file`, a path read relative to the working directory of the process, so oneknock starts from the folder that the path expects; the default file holds no model, the lab chooses it), `knowledge` (optional; `folder`, read relative to the working directory of the process like the file of the `stored` model, and `limitBytes`, a whole number of at least 1; the default file holds none, and with none the model gets an empty list), `costLimitPerDay` (optional; a number of US dollars above 0; the default file holds none, and with none there is no limit; the sum of the day lives in memory, so a restart starts it at zero) and `formats` (a name to an object with `kind` and `options`; the one kind is `alertmanager`, with `urgentLabel` and `urgentValue`). A field that the file leaves out keeps the value of the default file `on-call/configuration.json`, and with no file named all of them do. The file is checked with the same check as the file of a team, and each call to read it gives a new copy. A file that is missing, that is no JSON, or that holds a wrong or an unknown field ends the process with the exit code 1 and one error that names the field and holds no content of the file. The tokens, the port, the host, the record file and the stop wait stay settings of the process, because they belong to the installation and a token never stands in a file of the repository. A restart reads the file again. Choice: JSON. Reason: Node reads it with no package. The core reads no file; `src/main.ts` passes it the rules, the formats and the model setting as data. It checks the time limits each second. At SIGTERM or SIGINT it waits for the check that runs, for at most that limit, and then exits with the code 0. The gap of a channel write that blocks for good on a named pipe is closed: the recording channel opens its file with no blocking, so a pipe with no reader fails at once and holds no thread of the process, and the wrapper `RetryChannel` gives each write a time limit, so the process ends at its stop with the exit code 0 also then. Reason: the time limits are in the store, so no timer holds state. Choice: Node runs the TypeScript files as they are, with no build step. Reason: one command starts oneknock with nothing to build first | `src/main.ts`, `src/settings.ts`, `src/configuration.ts` and `src/time-limit-checks.ts`. `src/configuration.ts` builds the path of the default file from its own location; no file under `src/` holds a value of the on-call use case | |
| Test of the product | Starts oneknock as a process, sends the events of a scenario to its HTTP endpoint, and compares the messages of the recording channel with the known answer of the scenario. Run it with `node product-test/run.ts`; `pnpm test` does not run it. The contract names this command as its product test, so the job `product` of each change request runs it. Choice: one process of oneknock for each scenario, with port 0 and its own record file. Reason: no scenario sees the events or the open events of another one, so the order of the scenarios changes no result. A scenario holds `events` or `steps`, not both. `steps` is a list in order: a call, with `path` and `body`, or a wait, with `waitMs`; each call must get the answer 200. The runner makes a token at run time for each process, gives it in `ONEKNOCK_TOKENS`, and sends each call with it. A scenario can hold five optional values: `settings`, names and values added to the environment of its process, `configuration`, the configuration file of its process as data (the runner writes it as JSON in its own folder and names it in `ONEKNOCK_CONFIG_FILE`), `waitMs`, the wait after the last event or step before the messages are read, `path`, the address of the calls of its `events` (without it, `/events`), and `token`, the text to send in place of the token of the runner, or `null` to send no `Authorization` header; the calls of such a scenario are expected to get 401 | `product-test/` holds the runner, and `product-test/scenarios/` holds one JSON file for each scenario. A new scenario is a new file |  |
| Event format | A map from the format of one detector to the four values that the core needs: the state of the event, its identity, its start time, and whether it is urgent. A map is configuration, so a new detector needs no change in the core. Choice: a faulty alert does not stop the judgement of the other alerts of its group. Reason: a refused group would lose the knock of a right alert | `src/format/event-format.ts` holds the interface `EventFormat`; its `read` gives, for a call that is not in the format, an object with the reason as text; and `src/format/alertmanager.ts` holds the format of Alertmanager. The first map, the format `alertmanager` with the label `severity` and the value `critical` for urgent, is data in the default file `on-call/configuration.json`, and a file of a team can replace it; the code holds no value of it | |
| Result input | One interface, "a result arrived", with one way per kind of agent as configuration. Agents differ in how they send a result, and the core does not see the difference | The plain form exists: `POST /results` in `src/http/endpoint.ts`; the steps have the same form in `POST /steps`. The way of each kind of agent to send its result and its steps is planned. The first way is built: the agent on Claude Code connects by HTTP hooks, `POST /claude-code` (see the HTTP endpoint row) | |
| Model | Calls the model that the configuration selects. One setting, `model`, holds the model, its instruction, its threshold and the time limit of one call, because a threshold is valid for one model only. The interface `Model` is `src/core/model.ts`: its input is the identity, the start time and the text of the result, and the knowledge about the services of the team (a list of files, each with its path and its text; the source is set in the setting `knowledge` and read at each call, and the core reads no file; the setting `knowledge` has no effect without `model`, and the read of the knowledge runs inside the time limit of the call), and its output is a number from 0 to 1, the full output and the cost, or a failure with its reason and, when the call still cost something, its cost. The setting `costLimitPerDay` (optional; US dollars, finite and above 0; the default file holds none, and with none there is no limit; it has no effect without `model`) limits the cost of the calls per day: the interface `CostSum` in `src/core/cost.ts` holds the sum for each day in UTC, and the core holds no clock, so the caller gives the time of the judgement. `judgeResult` checks the sum before it reads the knowledge or calls the model; at the limit or above it the model is not called and the result gets a knock with the reason `the limit of the cost of the day is reached`, with the text of the result and the steps. After a call, with a number or with a failure that reports a cost, the core adds the cost to the sum, so one call may carry the sum above the limit and the next result gets the knock. A rule, an inconclusive result, and an event that closed or got its knock call no model, and the limit changes none of them. The sum lives in memory (`src/cost/memory.ts`) until the record store exists, so a restart starts it at zero. The check and the add are two steps, so results that arrive in parallel can all pass the check before one call returns, and the overspend is then not bounded by one call; a failure of `add` leaves `judgeResult` as an error, the result is unmarked, and the next call judges it again, and calls the model again. The core calls the `Model` in `judgeResult` and holds no kind. Choice: a failure of the model gives a knock. Reason: with no judgement of a model, oneknock knocks. The kind `stored` (`src/model/stored.ts`) reads its outputs from a JSON file that maps an identity to a number, an output and a cost; the tests and the product test use it, and no test calls a model over the network. Choice: a model of the kind `claude` calls the Claude API through the official package `@anthropic-ai/sdk`. Reason: the documents of the Claude API say that a project in TypeScript calls the API through this package and not through plain HTTP calls. The package file names one exact version | `src/core/model.ts` holds the interface, `src/core/cost.ts` the sum of the cost, `src/cost/` its implementation in memory, and `src/model/` holds the kind `stored`; `src/configuration.ts` builds the model from the file. A model over the network is planned | |
| Record store | PostgreSQL. Holds the record and the open events. A database server lets the open events survive a restart and keeps the hosted way possible. Choice: the package `pg` is the client. Reason: it is the long-standing client for PostgreSQL in Node, and it is plain JavaScript with no build step. The package file names one exact version | `src/store/memory.ts` holds the events in memory until the record store exists, with the steps of each event in the order of their arrival. The events and the steps do not survive a restart until then | |
| Knowledge store | Markdown files in git about the services of a team, in the [Open Knowledge Format](https://github.com/open-knowledge-format/open-knowledge-format), version 0.3 (the older address under the cloud provider is deprecated and holds version 0.2). An engineer of the team reviews each change. The configuration names the folder in the setting `knowledge`, with the limit of the size in bytes. `src/knowledge/folder.ts` reads the folder again at each judgement of a model: each file `.md` of the folder and of the folders under it, except `index.md` and `log.md`, which the format reserves, sorted by path, with its path and its text as it is. It reads no key of the front matter, so oneknock needs no package for YAML, and it checks no rule of the format. Knowledge over the limit, a folder that cannot be read, or a file that cannot be read is a failure of the model, and it gives a knock with the reason. Choice: all files go to the model, with a limit of the size, and no model chooses the files. Reason: the choice by relevance is a second judgement that can fail with no evidence. Open point: how the files reach a hosted oneknock | `src/knowledge/folder.ts` reads it; the interface `KnowledgeSource` is in `src/core/model.ts`. The knowledge agent that writes it is planned | |
| Channel | An interface with two levels: a knock is the highest, and a quiet message is the lowest. A configuration selects the channel. More channels can come later, such as PagerDuty, Slack or Telegram. The recording channel writes to a file until the record store exists | `src/core/channel.ts` holds the interface; a message has an optional value `text`, which holds the text of the result for a message that comes from a result, and an optional value `steps`, which holds the steps of the event in a knock that comes from a result or from the time limit, only when the event has a step. `src/channel/` holds the recording channel. The push to a phone is `BarkChannel` in `src/channel/bark.ts`, which `src/main.ts` builds when `channel.kind` is `bark`. The setting `channel` of the configuration file is optional: `kind` is `recording`, the default, or `bark`; for `bark` the optional `server` is an address that starts with http:// or https:// and holds no query, no fragment and no credentials, default `https://api.day.app`; the default file holds the recording channel. For the kind `bark` the process also reads two settings, `ONEKNOCK_BARK_DEVICE_KEY` (the device key of the phone) and `ONEKNOCK_BARK_KEY` (the key of the encryption, 16 bytes); a missing or wrong value ends the process with the exit code 1 and an error that names the variable and holds no value, and neither stands in the configuration file. Choices: a knock is a push of the level `critical` with `call` 1, and a quiet message is `passive`; both have the group `oneknock`. The content is encrypted in the way that the documents of Bark describe, AES-128-CBC with PKCS7 padding (the padding of Node), the key of the phone and a new IV of 16 random letters and digits for each push, with `node:crypto` and no package. The plain content is a JSON object with `title`, `body`, `level`, `group` and `call`, and the body sent to the server holds in plain text only `device_key`, `ciphertext` (Base64) and `iv`, so the server sees no text of the result, no step and no identity. The level stands inside the encrypted part only; the documents leave open whether it must stand outside too, and the manual check on a phone confirms the choice. The push is a `POST` to `<server>/push`. The limit of the size is the constant `MAX_PLAIN_BYTES`, 2500 bytes of the plain JSON, which Base64 grows to about 3340 bytes, under the 4096 bytes of a push of the phone system; the documents of Bark give none. A push over the limit is cut: the steps first (whole steps, in the order of arrival), then the text, and as the last resort the whole body; the title says `(cut)` and the body says what is left out, so a knock is never failed because of its size. A status 2xx is "accepted"; each other status and each network error is "failed"; the channel holds no try and no timer, and `RetryChannel` wraps it as it wraps the recording channel. The body of an answer is not read. Reason: the core serves each use case, so the format of a push stays outside it, and the phone alone holds the key. A channel answers "accepted" or "failed", and a write that throws is "failed". Choice: the tries live in a wrapper, `RetryChannel` in `src/channel/retry.ts`, which `src/main.ts` builds from `channelTries`, `channelWaitMs` and `channelTimeLimitMs`; the core holds no timer for them and sees one message and one answer. Reason: the core serves each use case and knows no setting of a team. oneknock tries a failed write up to `channelTries` times (default 3), with the wait `channelWaitMs` between two tries and none after the last; a message that was accepted is never sent a second time, and a late answer of a write that passed its limit starts no try. A write that passed its limit is dropped, not cancelled: a write that already started can still land, so one message may appear twice in the record. Each failed try gives one line to the error output (the number of the try, the number of tries, the identity of the event and the reason, no text of the result) until the record store holds each try. After the last failed try the answer is "failed", and the rules of today hold: the core unmarks the event or the result, and the event is judged again at its repeat, at the next check of the time limit, or at the next result | |
| MCP server | Gives the setup agent its tools: ask for a token, send a test event, read a judgement. A tool for the result of an agent comes later. Choice: the package `@modelcontextprotocol/server` of the official TypeScript SDK speaks the protocol. Reason: the protocol changes with each of its versions, and the SDK follows it; the server package alone brings its core package and `zod`, as the lock file shows | planned | |
| Setup agent | A skill. Writes the configuration for the detector and the agent of a team, with the values that the team decides. Calls the knowledge agent the first time. Its result arrives as a normal change that an engineer reviews | planned | |
| Knowledge agent | A skill. Builds and maintains the knowledge about the services of a team. Open point: what starts it again when the services of the team change | planned | |
| Use case | A set of defaults: the default rules, the default model with its instruction and its threshold, and the template of the rules by which the detector raises events. The first use case is on-call. Built today: its folder `on-call/` with the default configuration file (the rule, the format of Alertmanager and the time limit). Planned: the default model, the template of the rules, the lab scenarios and the results | partly built | |
| oneknock lab | The installation where the on-call use case is measured. See the next section | planned | |

## The on-call use case

In on-call the detector is the monitoring of the team, and an event is an alert. The agent of the team
is the agent that investigates the alert. The person in the loop is the engineer on call. An urgent
event is a severe alert.

The first event format is the format of Alertmanager. Alertmanager is the open source part of the
Prometheus project that sends alerts. It gives each alert a fingerprint, and the fingerprint is the
identity of the event. It sends a firing alert again after a set time, and it sends one more call when
the alert is resolved. The setup agent writes the lines for the configuration file of Alertmanager,
with the address and the token of oneknock, and an engineer of the team applies them.

The first way for the result is the HTTP hooks of Claude Code. A hook is a call that Claude Code sends
by itself at a fixed moment. oneknock uses three moments: when the run gets its prompt, which names the
event, after each tool call of the agent, and when the agent ends its work. The model cannot skip the call, and the agent needs only configuration. This way
serves an agent that is built on Claude Code. An agent that is built in another way needs another way
to send its result.

The first candidate for the model is Jev, a decision model that returns a probability for each option.
The probability of the option "a person is needed" is the confidence number. A Claude model that writes
its own confidence number is the comparison. The choice is open until the oneknock lab compares them.

The oneknock lab runs the lab scenarios of the on-call use case. One Docker Compose file names its five
lab parts and their versions. Two of them are the installation, oneknock and PostgreSQL. The other
three are the lab service, Prometheus and Alertmanager. One file gives the same run on another
computer, and each lab part can stop alone. Prometheus reads the measurements of the lab service, and
its alert rules are the template of the rules for the detector. Alertmanager sends each alert to two
destinations: oneknock and the agent that investigates. The agent is a separate product and is not a
part of this repository. It runs outside the compose file, with the login of the engineer who runs it,
and it accepts the call of Alertmanager itself. In a lab run a recording channel takes the place of the
phone. It sends no push, and it writes each knock and each quiet message to the record.
