# Plan: oneknock gets the confidence number from Jev (#106)

Intent: `intents/work-item-106.md`, checks 1 to 17 (check 18 is the manual call of the leader).

## Choices of the plan

- The name of the key setting is `ONEKNOCK_JEV_API_KEY`. `readJevKey` in `src/settings.ts` reads it: required, no
  space and no control character; an error names the variable and holds no value.
- How the setting reaches the model: `buildModel(kind, options, context)` gets a `context` with the instruction,
  `timeLimitMs` and `apiKey`, a function that reads the key when a call starts. `src/configuration.ts` passes
  `() => readJevKey(process.env)`, so the check of the file needs no key. The configuration also keeps
  `modelKind`, and `src/main.ts` calls `readJevKey` at the start when the kind is `jev`, so a missing key ends the
  process with the exit code 1 before the first event.
- The time limit: the model gets `timeLimitMs` and ends its `fetch` with `AbortSignal.timeout`. The core keeps its own
  timer, so both give a failure.
- The question is `noul` with the name `needs_person` (constant of `src/model/jev.ts`), the `instructions` of the
  setting and the criteria `true` and `false`.
- Failure reasons: `Jev answered status N` (plus a short cut `detail` for 400 and 422, with the key removed),
  `the call to Jev failed (<code>)`, `the call passed its time limit`, `the answer of Jev holds no probability`.
- The cost is `usage.input_tokens * inputPricePerMillion / 1e6` when `usage` is valid, also for a failure.

## Steps

1. `src/model/jev.ts` (new): `jevModel`, `buildRequest`, `QUESTION_NAME`.
2. `src/model/index.ts`: the kind `jev` in `MODEL_KINDS` and in `buildModel`.
3. `src/configuration.ts`: options of the setting `model` checked by the kind; `modelKind` in the result.
4. `src/settings.ts`: `readJevKey`. `src/main.ts`: the check of the key at the start for the kind `jev`.
5. `README.md`, `docs/product.md`, `docs/architecture.md`: selection, key, what leaves oneknock, cost, limits.

## Files

- `src/model/jev.ts` (new), `src/model/index.ts`, `src/configuration.ts`, `src/settings.ts`, `src/main.ts`
- `README.md`, `docs/product.md`, `docs/architecture.md`
- `tests/model/jev.test.ts` (new), `tests/model/jev/*.json` (new stored answers), `tests/configuration.test.ts`,
  `tests/settings.test.ts`, `tests/process.test.ts`, `tests/on-call/defaults.test.ts`

## Tests

- `tests/model/jev.test.ts`: checks 1 to 10, with stored answers and a `node:http` server in the process.
- `tests/configuration.test.ts`: check 11. `tests/settings.test.ts`: check 12; `tests/process.test.ts` starts the process with the kind `jev` and a missing or wrong key: exit code 1.
- `tests/on-call/defaults.test.ts`: check 14. Check 13 holds with the existing tests (no new import in the core).
- Check 15: `node product-test/run.ts` unchanged.
