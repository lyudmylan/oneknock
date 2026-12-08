# Plan: each small point of the milestone is corrected or dropped with a reason (#122)

Intent: `intents/work-item-122.md`, checks 1 to 15; manual check 16 is for the leader.

## Steps

1. #121: change the search for the paragraph about use cases in `tests/on-call/defaults.test.ts` to a block that is no table row and holds `use case` and `on-call/configuration.json`. Add a test in `tests/configuration.test.ts` that reads the default configuration in a child process of Node with a temporary folder as its working directory.
2. #128: add a test of the process with a wrong `costLimitPerDay` (exit code 1, the field in the error), and a test of the judgement in `tests/core/result.test.ts`: a configuration with `costLimitPerDay` and no `model` gives no model setting, so a result that no rule decides gets `NO_MODEL_RULE`, even with a sum above the limit.
3. #129: give `Channel.send` an optional second argument `signal` (an `AbortSignal`). `RetryChannel` makes one `AbortController` for each try and aborts it when the write passes its time limit. The recording channel checks the signal after the open and before the write, and writes no line when it is aborted. `NtfyChannel` and `BarkChannel` pass the signal to `fetch`. Update the row "Channel" of `docs/architecture.md` and the sentence of `docs/product.md` that says a dropped write may appear twice.
4. #136: `migrate` takes an optional `lockTimeoutMs` (default 10 seconds, the wait for a connection), sets `lock_timeout` before `pg_advisory_lock` and resets it right after the lock is taken or fails, before the connection returns to the pool. A wait over the limit fails with `55P03`; `connectPostgres` already turns it into its error with no part of the address, and the wait of the start tries again; a test in `tests/store/wait.test.ts` shows that it tries again after that error. One sentence in the row "Record store".
5. #149: in `tests/setup-agent/skill.test.ts`, check each place of a token (after `Bearer`, after `credentials:`, an assignment of `ONEKNOCK_TOKEN`) and show that a short literal fails the check; compare the rows "urgent label" and "time limit" of the table with `on-call/configuration.json`; take the option keys of step 2 for each kind and pass each set to `parseConfiguration`, and a key of the other kind fails.
6. #150: in `tests/knowledge-agent/skill.test.ts`, check the sentence of step 5 about a second run.
7. #154: state the choice of no clause `for` in the row "Use case" and in a comment of `on-call/alert-rules.yml`; a test checks both and that no rule has `for:`.
8. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`. Write `.charter-run/change-request.md` with the dropped points and their reasons.

## Files

- `src/core/channel.ts`, `src/channel/retry.ts`, `src/channel/recording.ts`, `src/channel/ntfy.ts`, `src/channel/bark.ts`
- `src/store/postgres.ts`
- `on-call/alert-rules.yml` (a comment only)
- `docs/architecture.md` (rows "Channel", "Record store", "Use case"), `docs/product.md` (the sentence about a dropped write)
- `tests/on-call/defaults.test.ts`, `tests/configuration.test.ts`, `tests/process.test.ts`, `tests/core/result.test.ts`
- `tests/channel/retry.test.ts`, `tests/channel/recording.test.ts`, `tests/channel/ntfy.test.ts`, `tests/channel/bark.test.ts`
- `tests/store/postgres.test.ts`, `tests/store/wait.test.ts`
- `tests/setup-agent/skill.test.ts`, `tests/knowledge-agent/skill.test.ts`, `tests/on-call/alert-rules.test.ts`
- `.charter-run/change-request.md`: the text of the change request, an output of the run and no file of the repository

## Tests

- `tests/on-call/defaults.test.ts`: `the documents name the default file of the on-call use case` (changed).
- `tests/configuration.test.ts`: `the default file is found from another working directory` (new).
- `tests/process.test.ts`: `oneknock does not start with a wrong cost limit` (new).
- `tests/core/result.test.ts`: `the cost limit has no effect without a model` (new).
- `tests/channel/retry.test.ts`: `the signal of a write is aborted at its time limit` (new); `a dropped write that lands late starts no try and the next try is its own write` (stays).
- `tests/channel/recording.test.ts`: `a write whose signal is aborted adds no line` (new).
- `tests/channel/ntfy.test.ts`, `tests/channel/bark.test.ts`: `an aborted signal ends the push` (new).
- `tests/store/postgres.test.ts`: `a migration that waits for the lock of another client ends at its limit` (new).
- `tests/store/wait.test.ts`: `the wait tries again after the error of a lock wait over its limit` (new).
- `tests/setup-agent/skill.test.ts`: `the skill applies nothing and keeps no token in a file` (changed); `the defaults of the table equal the default configuration file` and `the option keys of step 2 pass the check of the configuration` (new).
- `tests/knowledge-agent/skill.test.ts`: `the skill changes on a second run only what is out of date` (new).
- `tests/on-call/alert-rules.test.ts`: `no rule has a for clause and the documents state the choice` (new).
