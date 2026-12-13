# Plan: the configuration can turn off thinking for a Claude model (#168)

Intent: `intents/work-item-168.md`, checks 1 to 8.

## The setting

The setting is `thinking` in `options` of the model of the kind `claude`, with the only value `"disabled"`.
Reason: the name and the value are those of the field of the Claude API (`thinking: { "type": "disabled" }`),
so a person who knows the API reads it with no table; one string keeps room for no other type, which is out of
scope. With no setting, the request holds no field `thinking`, as today. Any other value (another string, a
number, an object, `null`) stops oneknock at its start with an error that names `model.options.thinking`.

## Steps

1. `src/model/claude.ts`: `ClaudeOptions` gets `thinking?: "disabled" | undefined`. With it, the request of
   `messages.create` holds `thinking: { type: "disabled" }`; without it, the request holds no field `thinking`.
2. `src/configuration.ts`: the options of the kind `claude` allow the key `thinking`; when the key is present,
   its value must be `"disabled"`, else a fault of `model.options.thinking`.
3. `src/model/index.ts`: pass `options["thinking"]` to `claudeModel` when it is present.
4. `lab/configuration.json`: `"thinking": "disabled"` in the options of `claude-haiku-5-5`.
5. Update the lab test type and the lab check that compares the description with the options.
6. Documents: `docs/product.md` (the paragraph of the kind `claude` and the lab item), `docs/architecture.md`
   (the rows "Model" and "oneknock lab"), and `README.md` (the options of the kind `claude` and the table of
   the lab choices): the setting, its default, the reason of the lab, the models that refuse it, and that a
   refused call is a failure of the model and a knock.
7. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- Changed: `src/model/claude.ts`, `src/model/index.ts`, `src/configuration.ts`, `lab/configuration.json`
- Changed: `docs/product.md`, `docs/architecture.md`, `README.md`
- Changed tests: `tests/model/claude.test.ts`, `tests/configuration.test.ts`, `tests/core/judgement-record.test.ts`,
  `tests/lab/configuration.test.ts`, `tests/lab/documents.test.ts`

## Tests

- `tests/model/claude.test.ts`: `with thinking turned off the request holds thinking of the type disabled`;
  `without the setting the request holds no thinking field`.
- `tests/configuration.test.ts`: `the setting that turns off thinking is checked with the other options of a claude model`
  (the setting passes and reaches the description; `"enabled"`, `"adaptive"`, `true`, `1`, `null`, an object fail
  with `model.options.thinking`; the setting under the kind `jev` fails).
- `tests/core/judgement-record.test.ts`: `the record names the setting that turns off thinking with the options of the model`
  (a description built by `parseConfiguration` with the setting lands in the row).
- `tests/lab/configuration.test.ts`: `the lab configuration turns off thinking for its claude model`; the existing
  test of the lab model keeps its check with the new option in its type.
- `tests/lab/documents.test.ts`: `the documents name the setting that turns off thinking, its default and the reason of the lab`.
