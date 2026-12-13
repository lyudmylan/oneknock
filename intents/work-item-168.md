# Intent: the configuration can turn off thinking for a Claude model, and the lab turns it off

Work item: #168. Approval: a person merges the change request that adds this file.

## Goal

The configuration can turn off thinking for a model of the kind `claude`, and the lab turns it off, so the answer of the model spends its output tokens on the number and is not cut before the number comes.

## In scope

- One optional setting in `options` of the model of the kind `claude` that turns thinking off. The plan names the setting and its values (for example `thinking` with the only value `"disabled"`), with a reason. With no setting, thinking is not turned off.
- `src/model/claude.ts`: `ClaudeOptions` gets the setting. With the setting, the request of `messages.create` holds `thinking` with `{ "type": "disabled" }`. Without the setting, the request holds no field `thinking`, exactly as today, so the configuration of a team does not change its meaning. The other fields of the request (`model`, `max_tokens` of 200, `system`, the user message, `output_config`) do not change.
- `src/configuration.ts`: the check of the options of the kind `claude` allows the new key. A wrong value (a wrong type, or a value that the plan does not allow) stops oneknock at its start with an error that names the field `model.options.<setting>`, as for the other options. `src/model/index.ts` passes the setting to `claudeModel`.
- The record: the description of the model (`ModelSetting.description`) already copies the options of the file, so the setting stands in the record with the other options of the model. A test shows it.
- `lab/configuration.json` turns thinking off for its model `claude-haiku-5-5`.
- The documents: `docs/product.md` (the paragraph of the kind `claude` and the lab item), `docs/architecture.md` (the row "Model", and the row "oneknock lab" for the choice of the lab), and the README (the table of the lab choices and, where it names the options of the kind `claude`, the setting). They name the setting, its default (thinking is not turned off; the request holds no `thinking` field), and the reason of the choice of the lab: the answer is one number with a limit of 200 output tokens, and thinking can spend them so that the answer stops with `max_tokens` before the number. They say that not each model accepts thinking off (in the reference of the Claude API read on 2026-12-13, `claude-haiku-5-5` accepts it, `claude-opus-5-5` and `claude-sonnet-5-5` refuse it), and that a refused call is a failure of the model, so oneknock knocks.
- Tests with a fake Claude API (the server of `node:http` in the process of the test, as in `tests/model/claude.test.ts`): the body of the call with the setting and without it.

## Out of scope

- A change of the limit of 200 output tokens (`MAX_TOKENS`).
- A setting for the effort, for a budget of thinking, or for another type of thinking.
- The kind `jev` and the kind `stored`.
- A test that calls the real Claude API.
- A check at the start that the named model accepts thinking off: oneknock does not keep a list of models; a refused call is a failure of the model and a knock.
- A new scenario of the product test: the product test uses the kind `stored` and calls no model over the network.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them: the field `thinking` is part of the request of the package that is already installed, and no package is added.

## Acceptance checks

Checks 1 and 2 prove the request with the setting and without it. Check 3 proves the check of the configuration. Check 4 proves the record. Check 5 proves the lab configuration. Check 6 proves the documents. Checks 7 and 8 prove that a failure still gives a knock and that the gates pass.

## Automatic checks

1. With the setting, the body of the call to the fake Claude API holds `thinking` with the type `disabled`, and the other fields of the request stay as they are.
   test: `tests/model/claude.test.ts::with thinking turned off the request holds thinking of the type disabled`
2. Without the setting, the body of the call holds no field `thinking`.
   test: `tests/model/claude.test.ts::without the setting the request holds no thinking field`
3. A configuration with the setting passes its check, and a wrong value of the setting stops oneknock at its start with an error that names the field of the setting.
   test: `tests/configuration.test.ts::the setting that turns off thinking is checked with the other options of a claude model`
4. The description of the model for the record holds the setting with the other options of the model.
   test: `tests/core/judgement-record.test.ts::the record names the setting that turns off thinking with the options of the model`
5. `lab/configuration.json` turns thinking off for its Claude model, and it passes the check of the configuration; the other lab checks still pass.
   test: `tests/lab/configuration.test.ts::the lab configuration turns off thinking for its claude model`
   test: `tests/lab/configuration.test.ts::the lab configuration selects a claude model with its prices, its threshold and a cost limit`
6. The documents name the setting, its default, the reason of the choice of the lab, that not each model accepts thinking off, and that a refused call is a failure of the model and a knock.
   test: `tests/lab/documents.test.ts::the documents name the setting that turns off thinking, its default and the reason of the lab`
7. A stop reason other than a normal end (among them `max_tokens`) and an error of the API (a refused call, status 400) stay a failure of the model; the product test passes, and its scenario `25-model-failure-knock.json` shows the path that a refused call takes: a failure of the model gives a knock. No scenario of the product test calls the Claude API, so no scenario shows the request itself.
   test: `tests/model/claude.test.ts::a stop reason other than a normal end is a failure`
   test: `tests/model/claude.test.ts::an error of the package is a failure`
   command: `node product-test/run.ts`
8. The quality gate and the contract checks pass.
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

9. One lab run with the real Claude API: the engineer starts the lab with `lab/configuration.json` and runs the lab scenarios, and reads in the record that the answers of `claude-haiku-5-5` end with `end_turn` and hold the number, not `max_tokens`. who: the engineer who runs the lab. Not automatic: it needs a real model key and the network, and it spends money.
