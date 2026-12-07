# Intent: A knock and a quiet message reach an Android phone through ntfy, with a short text and no evidence

Work item: #105. Approval: a person merges the change request that adds this file.

## Goal

A knock and a quiet message reach an Android phone through ntfy, and because ntfy does not encrypt the content, a push holds a short text with no evidence.

## In scope

- A channel of the kind `ntfy` in `src/channel/ntfy.ts`, outside the core. The core keeps its interface in `src/core/channel.ts` and imports nothing of ntfy. The optional field `channel` of the configuration file (`src/configuration.ts`) gets the kind `ntfy` next to `recording` (the default) and `bark`; for `ntfy` the optional `server` is the address of the ntfy server, with the public server `https://ntfy.sh` as the default, checked like the `server` of Bark (no query, no fragment, no credentials). A wrong value ends the process with the exit code 1 and an error that names the field. `src/main.ts` builds the channel from it and wraps it in the `RetryChannel` of the earlier work item. The default file `on-call/configuration.json` keeps the kind `recording`.
- The topic and the access token are settings of the process, read in `src/settings.ts` from the environment (`ONEKNOCK_NTFY_TOPIC` and `ONEKNOCK_NTFY_TOKEN`; the plan confirms the names). The topic is required when the kind is `ntfy`. The token is optional, because the public server needs none; when it is set it goes in the header `Authorization: Bearer <token>`. A missing topic, or a value with a character that a topic does not allow, ends the process with the exit code 1 and an error that names the variable and holds no value. Neither stands in the configuration file or in the repository.
- The push is the JSON form: a `POST` to the root address of the server, with a body that holds `topic`, `message`, `title` and `priority`. A knock has the priority 5. A quiet message has the priority 2.
- The text of a push names the event (its identity and start time), the level (a knock or a quiet message) and the reason of the judgement (the name of the rule that decided). It holds no text of the result and no step, because ntfy does not encrypt: the server and the network see the push. The message of a push never carries `text` or `steps` of the core message, so no limit of the size applies (the push stays far under the 4,096 bytes of ntfy).
- The answer of the channel: a status 2xx is "accepted". Each other status, a network error and a write over the time limit are "failed". The body of an answer is not read. The tries of the earlier work item apply; the channel adds no try and no timer of its own.
- The tests use a test server of `node:http` in the same process. No test calls the server of ntfy.
- The README says how a person connects a phone (install the app, subscribe to the topic, give oneknock the topic and, when the server needs one, the token), and that the name of a topic works as a password on the public server, so it must be long and random.
- `docs/product.md` and `docs/architecture.md` say what a push through ntfy holds and why (the event, the level, the reason; no evidence, because ntfy does not encrypt), the new settings, and the row of the channel.
- The priority 5 and 2 are values of the ntfy protocol; they stand as constants in `src/channel/ntfy.ts`. The words of the on-call use case stay out of every file under `src`.

## Out of scope

- The installation of an ntfy server of the team.
- An encryption that oneknock adds on top of ntfy.
- More than one phone, and a schedule of who is on call.
- The evidence in a push: the text of the result and the steps stay in the record, not in the push.
- Whether the priority 5 passes the "Do Not Disturb" mode of the phone, the form of an error of ntfy, and the status of a success beyond 2xx: the documents read leave them open, and the manual check shows them.
- A product test with an ntfy server: the runner has none, and the scenarios keep the recording channel.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #10.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A knock is a `POST` to the root address of the server with the priority 5, and a quiet message has the priority 2; the body holds the topic.
   test: `tests/channel/ntfy.test.ts::a knock has the priority 5 and a quiet message has the priority 2`
2. The text of a push names the event, the level and the reason of the judgement.
   test: `tests/channel/ntfy.test.ts::the text names the event, the level and the reason`
3. A message that holds the text of a result and steps gives a push with none of them.
   test: `tests/channel/ntfy.test.ts::the push holds no text of the result and no step`
4. The header `Authorization: Bearer <token>` is sent when the token is set, and no such header when it is not.
   test: `tests/channel/ntfy.test.ts::the token goes in the authorization header only when it is set`
5. A status 2xx is "accepted"; another status, a network error and a refused connection are "failed".
   test: `tests/channel/ntfy.test.ts::the answer is accepted for a status 2xx and failed for the rest`
6. With the wrapper of the tries, a server that answers 500 once and then 200 gets a second try, and a server that never answers counts as failed at the time limit of the write.
   test: `tests/channel/ntfy.test.ts::the tries and the time limit of the earlier work item apply to the push`
7. The configuration selects the kind `ntfy` and the server, with the public server as the default; a wrong kind or address ends with an error that names the field.
   test: `tests/configuration.test.ts::the ntfy channel kind and the server are checked`
8. The topic and the token are read from the environment; with the kind `ntfy` a missing or wrong topic ends with an error that names the variable and holds no value.
   test: `tests/settings.test.ts::the settings of the ntfy channel are checked`
9. The process with the kind `ntfy` ends with the exit code 1 and an error that names the variable `ONEKNOCK_NTFY_TOPIC` when the topic is missing, and with a topic and a test server of `node:http` it sends a push to that server through `src/main.ts`. The test spawns `node src/main.ts`.
   test: `tests/process.test.ts::the kind ntfy starts with a topic and ends with the exit code 1 and the variable name without one`
10. The default configuration holds no topic and no token.
   test: `tests/on-call/defaults.test.ts::the default configuration holds no setting of the ntfy channel`
11. The core imports no file outside the core.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
12. No file under `src` holds a value of the on-call use case.
    test: `tests/on-call/defaults.test.ts::no file under src holds a value of the on-call use case`
13. The documents and the README say what a push through ntfy holds, why, and how to connect a phone, and that the topic works as a password on the public server.
    test: `tests/on-call/defaults.test.ts::the documents say what a push through ntfy holds`
14. The scenarios of the product test keep their answers with the recording channel as the default. No scenario shows ntfy, because the runner has no ntfy server; the tests above show the change.
    command: `node product-test/run.ts`
15. The quality gate passes, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
16. The contract checks pass.
    command: `charter-check all charter.toml`

## Manual checks

17. The leader gets one knock and one quiet message on an Android phone through the ntfy app, and sees that the knock makes the sound and the vibration of the priority 5 and the quiet message makes none. who: the leader. Not automatic: only a real phone shows the sound, the vibration and the pop-over, and the documents of ntfy that were read leave open whether the priority 5 passes the "Do Not Disturb" mode and what status a success has.
