# Intent: in a lab run, a model judges each result of the agent

Work item: #161. Approval: a person merges the change request that adds this file.

## Goal

In a lab run, a model judges each result of the agent that no rule decides: a number at the threshold or above gives a knock, and a number below it gives a quiet message.

## In scope

- A configuration file of the lab, `lab/configuration.json`. It holds the default rule, the time limit, the tries of the channel and the format of Alertmanager of `on-call/configuration.json`, with the same values. It adds two settings:
  - `model` of the kind `claude`: `options.model` (the exact model name, not an alias that moves), `options.inputPricePerMillion` and `options.outputPricePerMillion` (US dollars for one million tokens, from the documents of the Claude API, with the date of the reading in the documents of the lab), `instruction`, `threshold` and `timeLimitMs`.
  - `costLimitPerDay`, in US dollars, so that a lab run cannot spend more than a known sum in one day.
- The instruction of the model. It says what the lab counts as "a person is needed": the result of the agent shows that users of the service still get errors, slow answers, or no answer at all, and the agent did not fix it or cannot show that it stopped. It also says when no person is needed: the result shows the service healthy for its users, or the alert is gone with no harm to users. It asks for one number from 0 to 1, the probability that a person is needed. It agrees with the known answers of the four scenarios in `lab/scenarios/` (D1, D2 and full downtime need a person; the healthy state needs none). It names no scenario: no scenario name, no file name of a scenario, no request path or body of a scenario, no product number, and no name of a seeded defect.
- The three values open to the leader: the model name, the threshold and the cost limit per day. The plan proposes each one with a reason (for example the price of a call against the number of results in one lab run), and the leader decides at the merge. The documents state the values that the change request holds.
- The way the configuration reaches oneknock in the lab: the lab compose files mount `lab/configuration.json` read-only into the oneknock container, and `lab/example.env` sets `ONEKNOCK_CONFIG_FILE` to its path in the container. The installation stays as it is: the root `compose.yaml` and the `Dockerfile` do not change, and they name no file of the lab. The lab still includes the installation file and does not copy it. The tests of `tests/lab/files.test.ts` that read the include may change how they read it, and they keep their names and what they check.
- The model key is the setting of the process `ONEKNOCK_CLAUDE_API_KEY`. `lab/example.env` names it with a `change-me` value and says where the key comes from (an API key of an account of the Claude API, made in its console), that it is never committed, and that a lab run with this configuration spends money up to the cost limit per day.
- An installation with no model key still starts: the default configuration of the on-call use case (`on-call/configuration.json`) gets no model and no cost limit. The lab check (`node lab/check.ts`) and the product test pass with no real key. Choice for the plan: `lab/check.ts` starts oneknock with the lab configuration and a placeholder key that is no real key. Reason: the check then shows that the lab configuration reaches oneknock and passes its check at the start, and it spends nothing, because the check sends only an alert and no result, so no model is called. The plan may take another way when it says why; the check must pass with no real key either way.
- The documents of the lab: the README section "Start the lab" (and its steps for `lab/.env`) and the row "oneknock lab" of `docs/architecture.md` say which model, which threshold and which cost limit the lab uses, and why; where the key goes; and that the lab configuration is the configuration of the lab, not a default of the on-call use case. `docs/product.md` changes where a sentence about the lab becomes stale (the files of `lab/` are a code path of the contract).

## Out of scope

- The program that starts the agent for each alert: the next work item. So a lab run of this work item still has no agent, each event still ends at the time limit, and the note of the result file of `lab/scenarios.ts` stays true and does not change.
- A test or a check that calls the real Claude API. No automatic check spends money, and no check needs a real key.
- A change to the code of the model or of the core: `src/core/**`, `src/model/**`, `src/configuration.ts`, `src/settings.ts`, `src/main.ts`.
- A change of `on-call/configuration.json`, of the root `compose.yaml`, or of the `Dockerfile`.
- A new or changed lab scenario, and a new or changed scenario of the product test.
- The publication of the result of the lab scenarios.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them. No file `lab/.env` is written or read.

## Acceptance checks

The automatic checks 1 to 4 prove the settings of the lab configuration, the instruction that names no scenario, and the key in the example file. Checks 5 to 7 prove that the configuration reaches oneknock in the lab and that the installation, the lab check and the product test work with no key. Check 8 proves the documents. The manual checks prove what only a person can judge: that the instruction agrees with the known answers, the three values open to the leader, and one paid run.

## Automatic checks

1. The lab configuration passes the check of the configuration with no key in the environment, and it holds a model of the kind `claude` with an exact model name, both prices, an instruction, a threshold from 0 to 1, a time limit of one call, and a cost limit per day above 0.
   test: `tests/lab/configuration.test.ts::the lab configuration selects a claude model with its prices, its threshold and a cost limit`
2. The lab configuration keeps the rule, the time limit, the tries of the channel and the format of the default configuration, so only the model and the cost limit differ.
   test: `tests/lab/configuration.test.ts::the lab configuration differs from the default only by the model and the cost limit`
3. The instruction names no scenario: it holds no name, file name, request path or body value of any scenario of `lab/scenarios/`, and no name of a seeded defect.
   test: `tests/lab/configuration.test.ts::the instruction of the lab names no scenario`
4. `lab/example.env` names `ONEKNOCK_CLAUDE_API_KEY` with a `change-me` value and a comment that says where the key comes from, and sets `ONEKNOCK_CONFIG_FILE` to the path of the lab configuration in the container. The repository holds no other value for the key.
   test: `tests/lab/files.test.ts::the example env file names the model key with a change-me value and the lab configuration`
5. The lab compose files mount `lab/configuration.json` read-only into oneknock, the lab still includes the installation file and does not copy it, and the root `compose.yaml` and the `Dockerfile` name no file of the lab.
   test: `tests/lab/files.test.ts::the lab gives its configuration to oneknock and the installation stays without it`
   test: `tests/lab/files.test.ts::the lab file uses the installation and does not copy it`
6. The installation with no key still starts and takes an event, the default configuration holds no model, and oneknock with the kind `claude` and no key still ends with an error that names the variable.
   test: `tests/process.test.ts::oneknock starts, takes an event, and stops`
   test: `tests/configuration.test.ts::the default file of the on-call use case passes the check of the configuration`
   test: `tests/process.test.ts::oneknock does not start with the kind claude and no key of Claude, or a wrong one`
7. The product test passes with no key and keeps the answers of its scenarios. The scenarios `23-model-number-above-threshold-knock.json` and `24-model-number-below-threshold-quiet-message.json` show the path that the lab now takes: a number at the threshold or above gives a knock, and a number below it gives a quiet message.
   command: `node product-test/run.ts`
8. The documents of the lab name the model, the threshold and the cost limit of `lab/configuration.json` with their values and a reason for each, and name `ONEKNOCK_CLAUDE_API_KEY` and `lab/.env`.
   test: `tests/lab/documents.test.ts::the documents name the model, the threshold and the cost limit of the lab with their reasons`
9. The lab check passes with no real key: the five parts start with the lab configuration, each is ready, and Alertmanager reaches oneknock. It needs Docker, and it calls no model.
   command: `node lab/check.ts`
10. The quality gate and the contract checks pass.
    command: `charter-gate quality --contract charter.toml`
    command: `charter-check all charter.toml`

## Manual checks

11. The instruction agrees with the known answers of the four scenarios of `lab/scenarios/`: for a result of the agent that shows each state, the instruction leads to "a person is needed" for D1, D2 and full downtime, and to "no person is needed" for the healthy state. drafted by the agent, reviewed by an agent that is not the author, confirmed by the leader. Not automatic: it is a judgment of a text against the meaning of the scenarios, and a test that sends it to the model would spend money.
12. The leader decides the model name, the threshold and the cost limit per day from the proposals of the plan, and the change request holds the decided values. who: the leader. Not automatic: it is a choice of the product.
13. One lab run with a real key in `lab/.env` starts oneknock with the lab configuration, and the cost of the day stays within the cost limit. who: the engineer who runs the lab. Not automatic: it needs a real key and spends money, and the agent that gives results to the model is the next work item.
