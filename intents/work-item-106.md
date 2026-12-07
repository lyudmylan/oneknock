# Intent: oneknock gets the confidence number from Jev

Work item: #106. Approval: a person merges the change request that adds this file.

## Goal

A team selects Jev as its model in the configuration, and oneknock gets the confidence number from the service of Jev.

## In scope

- A model of the kind `jev` in `src/model/jev.ts`, behind the interface `Model` of `src/core/model.ts`. The core imports nothing of Jev. `src/model/index.ts` lists the kind in `MODEL_KINDS` and builds it in `buildModel`. The call uses the global `fetch` of Node; no package is added, because `package.json` and the lock file are closed to this run.
- The setting `model` of the configuration file (`src/configuration.ts`) checks the options by the kind: the kind `stored` keeps its option `file`; the kind `jev` has the options `model` (the exact name of the model, for example `jev-1.14.0`; the name `jev-latest` is allowed, but the documents say that it moves with each release, so a team that wants a stable number names a version), `url` (the address of the service, checked like the `server` of a channel: no query, no fragment, no credentials) and `inputPricePerMillion` (the price in US dollars for one million input tokens, a finite number of at least 0). The fields `instruction`, `threshold` and `timeLimitMs` stay the fields of the setting. A wrong value ends the process with the exit code 1 and an error that names the field. The default file `on-call/configuration.json` keeps its model setting as it is; the default instruction and the default threshold are not part of this work item. No file under `src` holds a value of the on-call use case.
- The API key is a setting of the process, read in `src/settings.ts` from the environment (`ONEKNOCK_JEV_API_KEY`; the plan confirms the name). It is required when the kind is `jev`; a missing key, or a value with a space or a control character, ends the process with the exit code 1 and an error that names the variable and holds no value. It never stands in the configuration file or in the repository. It goes only in the header `Authorization: Bearer <key>`, and it is in no error, no failure reason and no output. How the setting reaches the model when the kind is known only after the file is read is a choice of the plan.
- One request is a `POST` to the address of the configuration with the headers `Authorization` and `Content-Type: application/json`. The body holds `model`, `state` and `questions`. `state` is an object with the identity and the start time of the event, the text of the result, and the knowledge (a list of the path and the text of each file, in the order of the input). `questions` holds one question.
- The kind of the question is `noul`, not `choice`. Reason: the answer of a `noul` question is one number from 0 to 1 at `answers.<name>.noul`, and that number is the probability that a person is needed, which is the confidence number with no step between. A `choice` with two options returns a probability for each option, and oneknock would have to pick one of two numbers and name the options; that adds a mapping that can go wrong and gives no more information. The question has the `instructions` of the setting and the `criteria` with `true` (a person is needed to act on the result) and `false` (no person is needed). The name of the question is a constant of `src/model/jev.ts`.
- A number outside 0 to 1, a number that is not finite, and a missing `noul` are an answer with no probability, so they are a failure.
- The output of the model keeps the full body of the answer as text; the exact model that answered, `model` of the answer, stands in it, not the name that the configuration sent. The output holds no key and no header of the request.
- The cost of a call is `usage.input_tokens` of the answer times the price of the configuration, divided by one million. Output tokens cost nothing. A failure that reports `usage` still reports its cost; a failure with no `usage` reports none.
- A failure of the model is a status outside 2xx, a network error, a call over its time limit, or an answer with no probability. The model returns a failure with a reason that names the status or the cause and holds no key. For 401, 429 and 529 the reason names the status; for 400 and 422 it may add the text of `detail`, cut to a short length. The body of an error is not copied whole. A body that is no JSON is an answer with no probability. oneknock makes one request for one judgement and holds no result for a retry, so no wait for a retry is longer than the time limit of the call; a 429 or a 529 is a failure at once, and the core gives a knock. The call ends at the time limit of the setting (the plan chooses how the model gets it, for example an option that `buildModel` passes, or an abort that the core already gives); a call over it is a failure.
- The tests use stored answers in the form of the documents (files under `tests/model/jev/`) and a test server of `node:http` in the same process. No test calls the service of Jev.
- `docs/product.md` and `docs/architecture.md` say how a team selects Jev (the kind, the options, the setting of the key), what leaves oneknock in a call (the identity, the start time, the text of the result, the knowledge, the instruction and the model name, to the address of the configuration), what returns, the cost and its source, the limits that the documents of Jev give (64,000 tokens for a request, 32,000 for the state with one question; a longer request is a 400, so a failure and a knock), and the row of the model. The README says how to set the key. These files hold no private material.

## Out of scope

- The choice between Jev and a Claude model: the lab compares them (group #12).
- The default instruction and the default threshold of the on-call use case.
- A fit of the probabilities to a workload.
- Images in a request.
- A count of the tokens before the call and a cut of the knowledge to the limit of Jev: the limit of the size of the knowledge in the configuration stays the guard, and a request over the limit of Jev is a failure and a knock.
- A retry of a failed call, and a second model as a fall-back.
- A product test with the service of Jev: the runner has no such service, and the scenarios keep the stored model.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Facts about the service of Jev: read on 2026-12-06 from https://docs.typesafe.ai (the pages "Quick start", "Models", the API schema, the errors, and the kinds `choice` and `noul`). The documents give no time limit for a call, so the time limit is the setting of oneknock.

Part of the group #9.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The request is a `POST` with the header `Authorization: Bearer <key>`, and its body holds `model`, a `state` with the event, the result and the knowledge, and one question of the type `noul` with the instruction and the two criteria.
   test: `tests/model/jev.test.ts::the request holds the model, the state and one noul question`
2. The number at `answers.<name>.noul` is the confidence number, and the output holds the full answer.
   test: `tests/model/jev.test.ts::the noul answer gives the confidence number and the full output`
3. The output names the exact model that answered, and not the name that was sent.
   test: `tests/model/jev.test.ts::the output keeps the exact model that answered`
4. The cost is the input tokens times the price of the configuration per one million; output tokens add nothing.
   test: `tests/model/jev.test.ts::the cost is the input tokens times the price per million`
5. A status of 400, 401, 422, 429 and 529 is a failure whose reason names the status.
   test: `tests/model/jev.test.ts::a status outside 2xx is a failure`
6. A network error is a failure.
   test: `tests/model/jev.test.ts::a network error is a failure`
7. A call over its time limit is a failure, and the model makes no second request.
   test: `tests/model/jev.test.ts::a call over its time limit is a failure with no retry`
8. An answer with no `noul`, a number outside 0 to 1, or a body that is no JSON is a failure.
   test: `tests/model/jev.test.ts::an answer with no probability is a failure`
9. A failure that reports `usage` reports its cost.
   test: `tests/model/jev.test.ts::a failure with usage reports its cost`
10. The key is in no failure reason, no output and no error.
    test: `tests/model/jev.test.ts::the key stands in no reason and no output`
11. The configuration accepts the kind `jev` with its options, keeps the kind `stored`, and refuses a wrong option with an error that names the field.
    test: `tests/configuration.test.ts::the model of the kind jev is checked by its options`
12. The key is required when the kind is `jev`: a missing or wrong key ends the process with the exit code 1 and an error that names the variable and holds no value. The first test reads the setting; the second starts `node src/main.ts` with the kind `jev` and no key (and with a wrong key), and expects the exit code 1 and an error with `ONEKNOCK_JEV_API_KEY` and no value.
    test: `tests/settings.test.ts::the key of Jev is required for the kind jev and never shown`
    test: `tests/process.test.ts::oneknock does not start with the kind jev and no key of Jev, or a wrong one`
13. The core imports nothing of Jev, and no file under `src` holds a value of the on-call use case.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
    test: `tests/on-call/defaults.test.ts::no file under src holds a value of the on-call use case`
14. The documents and the README say how a team selects Jev, what leaves oneknock in a call, and the cost.
    test: `tests/on-call/defaults.test.ts::the documents say how a team selects Jev`
15. The scenarios of the product test keep their answers with the stored model. No scenario shows Jev, because the runner has no service of Jev; the scenarios 23, 24 and 25 (a number above the threshold, a number below it, a failure of the model) show the behaviour of the core that the kind `jev` uses, and the tests above show the kind.
    command: `node product-test/run.ts`
16. The quality gate passes, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
17. The contract checks pass.
    command: `charter-check all charter.toml`

## Manual checks

18. The leader makes one call to the real service of Jev with a real key, with an event and a result of the team, and sees that the number is between 0 and 1, that the exact model is in the output, and that the cost matches the invoice of Jev. who: the leader. Not automatic: a test calls no service, and only a real call shows that the schema read from the documents still holds and what the invoice says.
