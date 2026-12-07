# Plan: a model judges a result that no rule decides (#100)

Intent: `intents/work-item-100.md`, checks 1 to 13.

## Steps

1. `src/core/model.ts`: the interface `Model` (input: identity, start time and text of the result; output: a number, the full output and the cost, or a failure with its reason) and `ModelSetting` (model, threshold, time limit in ms). The core holds no kind of model.
2. `src/core/result.ts`: `judgeResult` takes an optional model setting. For a waiting event whose result is not marked as inconclusive, it calls the model under the time limit. A number at the threshold or above gives a knock; below it a quiet message that names the number and the threshold. An error, a call over its limit, or an output with no number (or outside 0 to 1) gives a knock with the reason. With no model: `NO_MODEL_RULE`, as today.
3. `src/model/stored.ts` (kind `stored`, reads its outputs from a file by identity) and `src/model/index.ts` (builds a model from a kind and its options).
4. `src/configuration.ts`: the setting `model` (kind, options, instruction, threshold 0 to 1, `timeLimitMs`), checked like the rest. The default file holds none.
5. `src/main.ts`, `src/http/endpoint.ts`, `src/http/claude-code.ts`: pass the model setting to `judgeResult`.
6. Product test: three scenarios and the stored outputs `product-test/models/stored.json`.
7. `tests/core/boundary.test.ts`: the test `the core holds no term of a kind of model` reads `MODEL_KINDS` from `src/model/index.ts` and fails when a file in `src/core` contains a kind name as a word (check 9).
8. Documents: `docs/architecture.md`, `docs/product.md`, comment of `NO_MODEL_RULE`.

## Files

- New: `src/core/model.ts`, `src/model/stored.ts`, `src/model/index.ts`, `tests/model/stored.test.ts`, `product-test/models/stored.json`, three scenarios 23 to 25
- Changed: `src/core/result.ts`, `src/core/judge.ts` (one word of a comment: the word "stored" is a kind of model, so check 9 holds without it), `src/configuration.ts`, `src/main.ts`, `src/http/endpoint.ts`, `src/http/claude-code.ts`, the tests of result, configuration, claude-code, defaults and `tests/core/boundary.test.ts`, `docs/architecture.md`, `docs/product.md`

## Tests

The tests named by the checks of the intent. No test calls a model over the network.
