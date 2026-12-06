# Intent: a model judges a result that no rule decides, and the threshold of the team gives a knock or a quiet message

Work item: #100. Approval: a person merges the change request that adds this file.

## Goal

For a result that no rule decides, a model returns a confidence number that a person is needed, and the threshold of the team turns the number into a knock or a quiet message.

## In scope

- An interface for a model, in `src/core/model.ts`, with the kinds of model in `src/model/`. Its input is the event and the text of the result. Its output is a confidence number from 0 to 1, the full output of the model, and the cost of the call, or a failure with its reason. The core holds the interface and calls it, imports nothing outside itself, and holds no term of one kind of model.
- One new setting in the configuration file, `model`, which holds the kind of the model, its options, its instruction, its threshold (0 to 1) and the time limit of one call in milliseconds, together, because a threshold is valid for one model only. `src/configuration.ts` checks it with the same check as the rest of the file; a wrong or unknown field ends the process with the exit code 1 and an error that names the field. The default file `on-call/configuration.json` holds no model: the lab chooses the default.
- The judgement at the result in `src/core/result.ts`: the rules decide first, as today, and a result that is marked as inconclusive keeps its knock. For a result that no rule decides, oneknock calls the model. A number at the threshold or above gives a knock; a number below it gives a quiet message whose reason names the number and the threshold.
- A failure of the model gives a knock, with the evidence and the reason: an error, a call that passes its time limit, or an output with no number (also a number outside 0 to 1). With no judgement of a model, oneknock knocks.
- The first kind of model is `stored`: it reads its outputs from a file that its options name, and it makes no call over the network. No test calls a model over the network.
- With no model in the configuration, a result that no rule decides gets a knock, as today (`NO_MODEL_RULE`).
- A result from the hooks of Claude Code (`Stop`) goes the same way, because the agent marks nothing; it passes through `judgeResult`, and a test shows it.
- `src/main.ts` builds the model from the configuration and passes it to the core as an interface; no file under `src/core/` reads a file.
- The product test gets three scenarios in `product-test/scenarios/`: a number above the threshold, a number below it, and a failure of the model. The stored outputs for them are files under `product-test/`, named by the `model` setting of each scenario.
- The documents change: `docs/architecture.md` (the paragraph "How the core behaves", the row "Start of the process", and the text about the model interface) and `docs/product.md` say that a model judges a result that no rule decides, and drop "until the judgement of the model exists". The comment of `NO_MODEL_RULE` in `src/core/result.ts` changes too.

## Out of scope

- A call to a real model: two later work items of this group.
- The knowledge about the services of the team, and the limit of the cost per day: the next work items of this group.
- The record of the output of the model (group #8).
- The default model, instruction and threshold of the on-call use case: the lab chooses them.
- The judgement during the run of the agent (#21), and the check of the result against the steps (#22).
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Choice of the plan, open to the leader: a failure of the model gives a knock.

Part of the group #9.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A number at the threshold gives a knock, and a number above it gives a knock.
   test: `tests/core/result.test.ts::a number at the threshold or above gets a knock`
2. A number below the threshold gives a quiet message, and its reason names the number and the threshold.
   test: `tests/core/result.test.ts::a number below the threshold gets a quiet message that names the number and the threshold`
3. A failure of the model gives a knock with the evidence and the reason: an error, a call over its time limit, and an output with no number.
   test: `tests/core/result.test.ts::a failure of the model gets a knock with its reason`
4. A result that a rule decides, or that is marked as inconclusive, does not call the model.
   test: `tests/core/result.test.ts::a result that a rule decides does not call the model`
5. With no model, a result that no rule decides gets a knock, as today.
   test: `tests/core/result.test.ts::with no model a result that no rule decides gets a knock`
6. The kind `stored` reads its outputs from the file of its options, returns the number, the full output and the cost, and returns a failure for a missing entry or a number that is not in 0 to 1.
   test: `tests/model/stored.test.ts::the stored model returns the number, the output and the cost from its file`
7. The configuration holds the `model` setting with the threshold and the time limit; a wrong threshold, an unknown kind or an unknown field ends with an error that names the field and no content of the file; the default file holds no model.
   test: `tests/configuration.test.ts::the model setting is checked with its threshold and its time limit`
8. A `Stop` of Claude Code with a text that no rule decides is judged by the model.
   test: `tests/http/claude-code.test.ts::a stop of a run is judged by the model because the agent marks nothing`
9. The core holds no term of a kind of model: no file in `src/core` contains a kind name from `src/model/index.ts`. The test is new, in the existing file `tests/core/boundary.test.ts`; it reads the kind names from `src/model/index.ts` and fails when any file in `src/core` contains one. The plan lists the file among its changed files, with a step for the test.
   test: `tests/core/boundary.test.ts::the core holds no term of a kind of model`
10. The product test shows the three scenarios: a number above the threshold gives a knock, a number below it gives a quiet message, and a failure of the model gives a knock; the other scenarios keep their answers. The new scenarios are 23 to 25 in `product-test/scenarios/`.
    command: `node product-test/run.ts`
11. The documents drop "until the judgement of the model exists" and name the model setting.
    test: `tests/on-call/defaults.test.ts::the documents name the model setting of the configuration`
12. The core reads no file: it imports nothing outside the core, and so not `node:fs` either.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
13. The quality gate and the contract checks pass, with the documents changed.
    command: `charter-check all charter.toml`

## Manual checks

None.
