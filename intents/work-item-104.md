# Intent: A knock and a quiet message reach an iPhone through Bark, encrypted with a key that only the phone holds

Work item: #104. Approval: a person merges the change request that adds this file.

## Goal

A knock and a quiet message reach an iPhone through Bark, and oneknock encrypts the content of each push with a key that only the phone holds.

## In scope

- A channel of the kind `bark` in `src/channel/bark.ts`, outside the core. The core keeps its interface in `src/core/channel.ts` and imports nothing of Bark. The optional field `channel` of the configuration file (`src/configuration.ts`) has the fields `kind` (`recording`, the default, or `bark`) and, for `bark`, `server` (the address of the Bark server; default `https://api.day.app`). It is checked with the same check as the rest of the file; a wrong value ends the process with the exit code 1 and an error that names the field. The default file `on-call/configuration.json` keeps the kind `recording`. `src/main.ts` builds the channel from it and wraps it in the `RetryChannel` of the earlier work item.
- The device key of the phone and the key of the encryption are settings of the process, read in `src/settings.ts` from the environment (`ONEKNOCK_BARK_DEVICE_KEY` and `ONEKNOCK_BARK_KEY`; the plan confirms the names). They are required when the kind is `bark`. The key is 16 bytes. A missing or wrong value ends the process with the exit code 1 and an error that names the variable and holds no value. They never stand in the configuration file or in the repository.
- A knock is a push of the level `critical`; a quiet message is a push of the level `passive` (choice of the plan, open to the leader). A knock sets `call` to `1`.
- The content of each push is encrypted in the way that the documents of Bark describe: the plain text is a JSON object with the fields of the push (`title`, `body`, `level`, `group` and the others), AES-128-CBC with the key of 16 bytes and a random IV of 16 bytes for each push, the result in Base64 in the field `ciphertext`, and the IV in the field `iv`. The body sent to the server holds `device_key`, `ciphertext` and `iv`, and no text of the result, no step and no identity. The documents leave open whether the level must also stand outside the encrypted part, the form of `iv`, and the padding; the plan chooses them (the padding of Node is PKCS7), and the manual check confirms them on a real phone. Use `node:crypto`; add no package.
- The push is a `POST` to `<server>/push` with a JSON body.
- A push has a limit of its size. oneknock cuts the evidence (the steps first, then the text) to fit, says in the push that it is cut, and never fails a knock because of its size. The limit is a constant of the channel, chosen in the plan and written in the documents, because the documents of Bark give none.
- The answer of the channel: a status 2xx is "accepted". Each other status, a network error and a write over the time limit are "failed". The tries of the earlier work item apply; the channel adds no try and no timer of its own.
- The level `critical` is a name of the Bark protocol, and it is also a value of the on-call use case. The test of an earlier work item that searches each file under `src` for the values of the on-call use case skips one line: the line of `src/channel/bark.ts` that holds the constant of the two levels. The word on each other line of that file, and in each other file under `src`, still fails the test. The leader approved this exemption on 2026-12-07.
- The tests use a test server of `node:http` in the same process. No test calls the server of Bark. The test server decrypts with the key and checks the fields.
- The README says how a person connects a phone: install the app, set the key of the encryption in the app, give oneknock the two values.
- `docs/product.md` and `docs/architecture.md` say what a push through Bark holds (the level, the group, the encrypted content, what stays in plain text: the device key and the IV, and the cut), the new settings, and the row of the channel.

## Out of scope

- The installation of a Bark server of the team.
- An Android phone: the next work item.
- More than one phone, and a schedule of who is on call.
- A text that oneknock writes about the result: a push holds the text of the agent and its steps as they came.
- A product test with a Bark server: the runner has none, and the scenarios keep the recording channel.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #10.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A knock is a `POST` to `/push` of the server with the level `critical`, and a quiet message has the level `passive`; both are found after the decryption.
   test: `tests/channel/bark.test.ts::a knock is a push of the level critical and a quiet message is passive`
2. The body that the server gets holds the device key, `ciphertext` and `iv`, and no text of the result, no step and no identity in plain text.
   test: `tests/channel/bark.test.ts::the server sees no text of the result and no step`
3. The ciphertext is AES-128-CBC with the key of the process and the IV of the push, and the test server decrypts it to the fields of the push; each push has a new IV.
   test: `tests/channel/bark.test.ts::the content decrypts with the key and each push has its own iv`
4. A push over the size limit is cut, holds a note that it is cut, and is still sent; a knock is never failed because of its size.
   test: `tests/channel/bark.test.ts::an evidence over the limit is cut and the push says so`
5. A status 2xx is "accepted"; another status, a network error and a refused connection are "failed".
   test: `tests/channel/bark.test.ts::the answer is accepted for a status 2xx and failed for the rest`
6. With the wrapper of the tries, a server that answers 500 once and then 200 gets a second try, and a server that never answers counts as failed at the time limit of the write.
   test: `tests/channel/bark.test.ts::the tries and the time limit of the earlier work item apply to the push`
7. The configuration selects the channel and the server, with the public server as the default; a wrong kind or address ends with an error that names the field.
   test: `tests/configuration.test.ts::the channel kind and the server are checked`
8. The device key and the key of the encryption are read from the environment; with the kind `bark` a missing value or a key that is not 16 bytes ends with an error that names the variable and holds no value.
   test: `tests/settings.test.ts::the settings of the bark channel are checked`
9. The configuration file and the default file hold no key and no device key.
   test: `tests/on-call/defaults.test.ts::the default configuration holds no key of the bark channel`
10. The core imports no file outside the core.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
11. The scenarios of the product test keep their answers with the recording channel as the default. No scenario shows Bark, because the runner has no Bark server; the tests above show the change.
    command: `node product-test/run.ts`
12. The documents and the README say what a push holds and how to connect a phone.
    test: `tests/on-call/defaults.test.ts::the documents say what a push through bark holds`
13. The quality gate passes, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
14. The contract checks pass.
    command: `charter-check all charter.toml`
15. No file under `src` holds a value of the on-call use case, with one exemption: the search skips the one line of `src/channel/bark.ts` that holds the constant of the two levels of Bark.
    test: `tests/on-call/defaults.test.ts::no file under src holds a value of the on-call use case`

## Manual checks

16. The leader gets one knock and one quiet message on her iPhone, and the app shows the level and the decrypted text. who: the leader. Not automatic: only a real phone shows the level and the decrypted text, and the documents of Bark leave open the body of an answer, the status of an error, the padding, the form of the field `iv`, the largest size of a push, and whether the level must also stand outside the encrypted part.
