# Intent: oneknock gets the confidence number from a Claude model

Work item: #107. Approval: a person merges the change request that adds this file.

## Goal

A team selects a Claude model in the configuration, and oneknock gets the confidence number that the model writes.

## In scope

- A model of the kind `claude` in `src/model/claude.ts`, behind the interface `Model` of `src/core/model.ts`. The core imports nothing of Claude. `src/model/index.ts` lists the kind in `MODEL_KINDS` and builds it in `buildModel`. The call goes through the official package `@anthropic-ai/sdk`, which `package.json` already holds at an exact version (work item #96); this work item changes neither `package.json` nor the lock file. Only `src/model/claude.ts` imports the package.
- The setting `model` of the configuration file (`src/configuration.ts`) checks the options by the kind. The kind `claude` has the options `model` (the exact name of the model, for example `claude-haiku-5-5`; a required string, and the code holds no default model), `inputPricePerMillion` and `outputPricePerMillion` (the prices in US dollars for one million input tokens and for one million output tokens, each a finite number of at least 0). The fields `instruction`, `threshold` and `timeLimitMs` stay the fields of the setting. The kinds `stored` and `jev` keep their options. A wrong value ends the process with the exit code 1 and an error that names the field. The default file `on-call/configuration.json` keeps its model setting as it is.
- The API key is a setting of the process, read in `src/settings.ts` from the environment (`ONEKNOCK_CLAUDE_API_KEY`; the plan confirms the name). It is required when the kind is `claude`; a missing key, or a value with a space or a control character, ends the process with the exit code 1 and an error that names the variable and holds no value. It never stands in the configuration file or in the repository, and it is in no error, no failure reason and no output. It reaches the client only as an explicit option, in the same way as the key of Jev reaches its model (a function that the setting gives, called when a call starts).
- One request is `client.messages.create` with `model`, `max_tokens`, `system` and `messages`. The instruction of the setting is the system prompt. The message of the user is one message that holds the identity and the start time of the event, the text of the result, and the knowledge (the path and the text of each file, in the order of the input). The value of `max_tokens` is a constant of `src/model/claude.ts`, small, because the answer is one number; the plan chooses it.
- The request holds a structured output in `output_config: { format: ... }`, a JSON schema with one number `confidence` from 0 to 1: the confidence that a person is needed. The request does not use the deprecated `output_format`, a prefill of the assistant, `temperature`, `top_p` or `top_k`, and it has no tool, no batch and no cache control.
- The code reads `stop_reason` before the content. Only a normal end (`end_turn`) lets the code read the number. Each other value is a failure whose reason names the stop reason, among them `refusal` (the model declined) and `max_tokens` (the answer is cut).
- The output of the model keeps the full answer as text (the content of the answer as JSON), and the exact model that answered, `model` of the answer, stands in it, not the name that the configuration sent. The output holds no key and no header of the request.
- The cost of a call is `usage.input_tokens` times the input price, plus `usage.output_tokens` times the output price, each divided by one million. The request has no cache control, so `cache_creation_input_tokens` and `cache_read_input_tokens` should be zero; when the answer reports a number there, the plan chooses how the cost counts it and states the choice in `docs/architecture.md`. The cost has no other source than `usage`. A failure that reports `usage` still reports its cost; a failure with no `usage` reports none.
- A failure of the model, as the first work item of this group defines it: an error of the package (each class, for example `Anthropic.RateLimitError` and `Anthropic.APIError`, and a connection error), a call over its time limit, a stop reason other than a normal end, or an answer with no number from 0 to 1 (no text block, text that is no JSON, a missing `confidence`, a number outside 0 to 1, a number that is not finite). The model returns a failure with a reason that names the class or the status and the cause, and holds no key. The body of an error is not copied whole.
- The time limit of the setting is the time limit of the client: the client gets it as its `timeout`, and its `maxRetries` is 0, so oneknock makes one request for one judgement, no retry lasts past the limit, and a 429 or a 529 is a failure at once and the core gives a knock. A call over the limit is a failure.
- The tests use stored answers in the form of the documents (files under `tests/model/claude/`) and no network. The plan chooses how the tests reach the client: an option of the model that only the tests set (the client or its `fetch`), or a test server of `node:http` in the same process with `baseURL`. No test calls the Claude API.
- `docs/product.md` and `docs/architecture.md` say how a team selects a Claude model (the kind, the options, the setting of the key; the example prices of `claude-haiku-5-5`, 0.10 and 0.50, and of `claude-opus-5-5`, 4 and 20, with the source and the date 2026-11-03, and the note that a price depends on the size of the prompt and that the team reads the current prices), what leaves oneknock in a call (the identity, the start time, the text of the result, the knowledge, the instruction and the model name, to the Claude API), what returns, the cost and its source, and the row of the model, where the kind `claude` is no longer planned. The README says how to set the key. These files hold no private material.

## Out of scope

- The choice between Jev and a Claude model: the lab compares them (group #12).
- The default instruction and the default threshold of the on-call use case.
- Tools, a batch call, and a cache of the prompt.
- A retry of a failed call, and a second model as a fall-back.
- A count of the tokens before the call and a cut of the knowledge: the limit of the size of the knowledge in the configuration stays the guard.
- A product test with the Claude API: the runner has no key and no network, and the scenarios keep the stored model.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Facts about the Claude API: read from the documents at https://platform.claude.com/docs, in the state of 2026-11-03. A call is `client.messages.create`; the structured output is `output_config: { format }`; the sampling values give an error 400 on the current models; the answer holds `stop_reason` and `usage` and no cost; the package retries twice and waits ten minutes by default, and both are options of the client.

Part of the group #9.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The request holds the model, `max_tokens`, the instruction as `system`, one user message with the event, the result and the knowledge, and `output_config.format` with a schema for one number; it holds none of `output_format`, `temperature`, `top_p`, `top_k`, a prefill and a tool.
   test: `tests/model/claude.test.ts::the request holds the system prompt, the user message and the output format`
2. The number of the answer is the confidence number, and the output holds the full answer.
   test: `tests/model/claude.test.ts::the structured answer gives the confidence number and the full output`
3. The output names the exact model that answered, and not the name that was sent.
   test: `tests/model/claude.test.ts::the output keeps the exact model that answered`
4. The cost is the input tokens and the output tokens times the prices of the configuration per one million.
   test: `tests/model/claude.test.ts::the cost comes from the token counts and the prices`
5. A stop reason of `refusal`, `max_tokens`, or any other value than a normal end is a failure that names the stop reason.
   test: `tests/model/claude.test.ts::a stop reason other than a normal end is a failure`
6. An error of the package (a status of 400, 401, 429 and 529, and a connection error) is a failure whose reason names the cause.
   test: `tests/model/claude.test.ts::an error of the package is a failure`
7. A call over its time limit is a failure, the client has the time limit of the setting and no retry, and the model makes no second request.
   test: `tests/model/claude.test.ts::a call over its time limit is a failure with no retry`
8. An answer with no text, no JSON, no `confidence`, a number outside 0 to 1, or a number that is not finite is a failure.
   test: `tests/model/claude.test.ts::an answer with no number is a failure`
9. A failure that reports `usage` reports its cost.
   test: `tests/model/claude.test.ts::a failure with usage reports its cost`
10. The key is in no failure reason, no output and no error.
    test: `tests/model/claude.test.ts::the key stands in no reason and no output`
11. The configuration accepts the kind `claude` with its options, keeps the kinds `stored` and `jev`, and refuses a wrong option, or a missing model name, with an error that names the field.
    test: `tests/configuration.test.ts::the model of the kind claude is checked by its options`
12. The key is required when the kind is `claude`: a missing or wrong key ends the process with the exit code 1 and an error that names the variable and holds no value.
    test: `tests/settings.test.ts::the key of Claude is required for the kind claude and never shown`
    test: `tests/process.test.ts::oneknock does not start with the kind claude and no key of Claude, or a wrong one`
13. The core imports nothing of Claude, and the core holds no value of the on-call use case.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
    test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
14. Only `src/model/claude.ts` imports the package.
    command: `sh -c 'test "$(grep -rl "@anthropic-ai/sdk" src)" = "src/model/claude.ts"'`
15. The contract checks pass.
    command: `charter-check all charter.toml`
16. The quality checks pass.
    command: `charter-gate quality --contract charter.toml`
17. The product test keeps passing with its stored model: this work item changes no behaviour that the scenarios show, because they select the kind `stored`.
    command: `node product-test/run.ts`

## Manual checks

None.
