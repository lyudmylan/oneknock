# Plan: a Claude model gives the confidence number (#107)

Intent: `intents/work-item-107.md`, checks 1 to 17.

## Steps

1. `src/model/claude.ts`: the model of the kind `claude`. It is the only file that imports `@anthropic-ai/sdk`.
   A new client is built for each call with the key from the function of the setting, `timeout` of the time
   limit, `maxRetries: 0`, and an explicit `baseURL` (the public address, so the environment of the process does
   not move it; tests set `baseURL` to a server of `node:http` in the same process). The request is
   `messages.create` with `model`, `max_tokens` (the constant 200: the answer is one number), `system` and one
   user message, and `output_config.format` with a JSON schema of one number `confidence`. No sampling value, no
   prefill, no tool, no cache control. The code reads `stop_reason` first; only `end_turn` lets it read the number.
   The output is the whole answer as JSON, which holds the exact `model` of the answer. The cost is
   `usage.input_tokens` and `usage.output_tokens` times their prices over one million; the two cache counts, when
   the answer reports them, count as input tokens at the input price (stated in `docs/architecture.md`). A failure
   with `usage` keeps its cost. An error of the package gives a reason with the class or the status and the
   `type` of the error when it is a short token, never the body or the message.
2. `src/model/index.ts`: the kind `claude` in `MODEL_KINDS`, built in `buildModel`.
3. `src/configuration.ts`: the options of the kind `claude` (`model`, `inputPricePerMillion`,
   `outputPricePerMillion`), and the key function by kind.
4. `src/settings.ts`: `readClaudeKey` for `ONEKNOCK_CLAUDE_API_KEY`. `src/main.ts` reads it at the start when the
   kind is `claude`.
5. Documents: `docs/product.md`, `docs/architecture.md` (the row of the model), `README.md`.

## Files

- `src/model/claude.ts` (new), `src/model/index.ts`, `src/configuration.ts`, `src/settings.ts`, `src/main.ts`
- `tests/model/claude.test.ts` (new) and the stored answers `tests/model/claude/*.json` (new)
- `tests/configuration.test.ts`, `tests/settings.test.ts`, `tests/process.test.ts`
- `docs/product.md`, `docs/architecture.md`, `README.md`
- `plans/work-item-107.md`, `.charter-run/change-request.md`

## Tests

- `tests/model/claude.test.ts`: the tests of checks 1 to 10, named as in the intent, with a server of
  `node:http` and stored answers; no network.
- `tests/configuration.test.ts::the model of the kind claude is checked by its options`
- `tests/settings.test.ts::the key of Claude is required for the kind claude and never shown`
- `tests/process.test.ts::oneknock does not start with the kind claude and no key of Claude, or a wrong one`
