# Plan: tries of a failed push (#103)

Intent: `intents/work-item-103.md`, checks 1 to 15.

## Steps

1. The interface of a channel answers "accepted" or "failed" (`ChannelAnswer`). The core gets a helper,
   `sendOrThrow`, that turns "failed" into the failure path that a throw already has, so the core unmarks the
   event or the result as it does today. The three senders of the core use it.
2. The recording channel answers "accepted". It opens its file with no blocking (`O_NONBLOCK`), so a named
   pipe with no reader fails at once and holds no thread of the process. A blocked open holds a thread of the
   pool, and Node joins it at the exit, so the process would never end.
3. `RetryChannel` in `src/channel/retry.ts` holds the tries, the wait and the time limit of one write. A late
   answer of a dropped write is ignored. Each failed try gives one line to `writeError`.
4. The configuration gets `channelTries` (default 3), `channelWaitMs` (default 1000) and `channelTimeLimitMs`
   (default 10000), checked with the same check as the rest; the default file holds them.
5. `src/main.ts` builds `RetryChannel` around the recording channel from the configuration.
6. The documents say how many times oneknock tries, what happens after the last try, and that the gap of the
   blocked write is closed.

## Files

- `src/core/channel.ts`, `src/core/judge.ts`, `src/core/result.ts`, `src/core/time-limit.ts`
- `src/channel/recording.ts`, `src/channel/retry.ts` (new)
- `src/configuration.ts`, `src/main.ts`, `on-call/configuration.json`
- `docs/product.md`, `docs/architecture.md`
- `product-test/scenarios/28-retries-send-no-message-twice.json` (new)
- Tests whose channels now return their answer: `tests/core/judge.test.ts`, `tests/http/endpoint.test.ts`,
  `tests/http/claude-code.test.ts`, `tests/knowledge/folder.test.ts`
- `tests/slow-record-write.ts`: the preload blocks `open`, since the recording channel no longer calls `appendFile`.

## Tests

- `tests/channel/retry.test.ts` (new): checks 1 to 6.
- `tests/core/time-limit.test.ts`, `tests/core/result.test.ts`: check 7 (and the channels return "accepted").
- `tests/configuration.test.ts`: check 8.
- `tests/channel/recording.test.ts`: check 9.
- `tests/process.test.ts`: check 10, a named pipe with no reader.
- `tests/core/boundary.test.ts`: check 11, no timer in the files of the core that send.
- `product-test/scenarios/28-...json`: check 12.
- `tests/on-call/defaults.test.ts`: check 13.
