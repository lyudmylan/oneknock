# Intent: oneknock tries a failed push again, as many times as the team sets

Work item: #103. Approval: a person merges the change request that adds this file.

## Goal

A channel answers "accepted" or "failed", and oneknock tries a failed push again, as many times as the team sets.

## In scope

- The interface of a channel in `src/core/channel.ts` says its answer: "accepted" or "failed". A write that throws is "failed". The recording channel in `src/channel/recording.ts` answers "accepted" after its append and keeps its other behaviour.
- The configuration file gets three settings, each with a default in `on-call/configuration.json` or in the check of `src/configuration.ts`: the number of tries for one message (a whole number of at least 1; one try means no second try), the wait between two tries in milliseconds, and the time limit of one write in milliseconds. `src/configuration.ts` checks them with the same check as the rest of the file; a wrong value ends the process with the exit code 1 and an error that names the field. The names of the fields are chosen in the plan and written in the documents.
- The tries live outside the core: a wrapper of a channel, in `src/channel/`, holds the tries, the wait and the time limit, and `src/main.ts` builds it from the configuration. The core holds no timer, no setting of a team and no term of a use case. A message goes to the wrapper as one message and the core sees one answer.
- Each write has a time limit, which is a setting (decision of 2026-12-03 in the group #10). A write that passes the limit counts as "failed" and the wrapper does not wait for it any longer. The process ends at its stop also when a write blocks for good, for example on a named pipe. This closes the gap that the row "Start of the process" of `docs/architecture.md` names: the row changes to say that the gap is closed.
- A message that was accepted is never sent a second time: after the answer "accepted" the wrapper makes no more tries for it, and a late answer of a write that passed its limit starts no try.
- After the last failed try the answer to the core is "failed", and the rules of today hold: the event is judged again at its repeat, at the next check of the time limit, or at the next result (the core unmarks the event or the result as it does for a failed message today).
- Each failed try gives one line to the error output, until the record store holds each try. The line holds the number of the try, the number of tries, the identity of the event and the reason, and no text of the result.
- The tests use a channel that fails on demand and a channel whose write never ends.
- `docs/product.md` and `docs/architecture.md` say how many times oneknock tries (the setting and its default) and what happens after the last try.

## Out of scope

- The push to a phone: the next two work items of this group.
- The record of each try in the record store (group #8).
- A second knock for a problem that lasts (#13).
- A second channel when the first one fails.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #10.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A write that throws, or that answers "failed", is tried again up to the number of tries, and the wrapper answers "accepted" at the first accepted try.
   test: `tests/channel/retry.test.ts::a failed write is tried again until it is accepted`
2. A message that was accepted is sent once: no second write follows an accepted one.
   test: `tests/channel/retry.test.ts::an accepted message is never sent a second time`
3. After the last failed try the wrapper answers "failed", and the number of writes is the number of tries.
   test: `tests/channel/retry.test.ts::after the last failed try the answer is failed`
4. The wait between two tries is the setting, and there is no wait after the last try.
   test: `tests/channel/retry.test.ts::the wait between two tries is the setting`
5. A write that never ends passes its time limit and counts as failed; a late answer of such a write starts no try and sends nothing twice.
   test: `tests/channel/retry.test.ts::a write that never ends counts as failed at its time limit`
6. Each failed try gives one line to the error output, with the number of the try and no text of the result.
   test: `tests/channel/retry.test.ts::each failed try gives one line`
7. After the last failed try the event is judged again: a knock at the time limit that failed is sent by the next check, and a failed result is judged again at the next call.
   test: `tests/core/time-limit.test.ts::a knock that failed after its last try is sent by the next check`
   test: `tests/core/result.test.ts::a result whose message failed is judged again at the next call`
8. The configuration holds the three settings with defaults; a wrong value ends with an error that names the field.
   test: `tests/configuration.test.ts::the settings of the tries are checked`
9. The recording channel answers "accepted".
   test: `tests/channel/recording.test.ts::the recording channel answers accepted`
10. The process ends at its stop while a write blocks for good on a named pipe, with the exit code 0 and within the limit of the stop.
    test: `tests/process.test.ts::the process ends at its stop while a write blocks on a named pipe`
11. The core imports no file outside the core, and holds no timer for the tries.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
12. The product test shows scenario 28: with the number of tries set above 1 and a channel that accepts, each event gives one message and no message twice; the other scenarios keep their answers.
    command: `node product-test/run.ts`
13. The documents say how many times oneknock tries, what happens after the last try, and that the gap of the blocked write is closed.
    test: `tests/on-call/defaults.test.ts::the documents say how many times oneknock tries and what happens after the last try`
14. The quality gate passes, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
15. The contract checks pass.
    command: `charter-check all charter.toml`

## Manual checks

None.
