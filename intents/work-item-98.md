# Intent: the rules, the time limit and the event formats of a team are one configuration file

Work item: #98. Approval: a person merges the change request that adds this file.

## Goal

A team sets its rules, its time limit and its event formats in one configuration file that oneknock reads at its start, and it changes the file and not the code.

## In scope

- One setting of the process, `ONEKNOCK_CONFIG_FILE`, names the file. The file is JSON, because Node reads JSON with no package (the choice of the plan that the issue leaves to the leader; this intent takes JSON).
- The file holds `rules` (each one: a name, one condition, an action, in the form of `src/core/rule.ts` today), `timeLimitSeconds` (a whole number from 1 to 86400) and `formats` (a map from a name to an object with a `kind` and its `options`). The one kind is `alertmanager`, with the options `urgentLabel` and `urgentValue`.
- A new module `src/configuration.ts` reads and checks the file and gives the rules, the time limit and the formats as data. A file that is missing, that is no JSON, or that holds a wrong value (a wrong type, an unknown field, an unknown kind, a time limit out of range, a rule that the core does not accept) makes `src/main.ts` end the process with the exit code 1 and one error that names the fault. The error holds no token and no content of the file beyond the name of the field.
- The time limit moves from `ONEKNOCK_TIME_LIMIT_SECONDS` to the file. `src/settings.ts` no longer reads that variable; its field and its tests go out.
- With no file named, oneknock starts with the values of today: the rule of `src/first-rule.ts`, the format map of `src/first-format.ts`, and the time limit of 600 seconds. Those values stay in code as the default of the configuration, so each scenario of today keeps its answer.
- The tokens, the port, the host, the record file and the wait at the stop stay settings of the process.
- The core reads no file; `src/main.ts` passes the rules and the formats to it as data, as today.
- The runner of the product test (`product-test/run.ts`) gets an optional field `configuration` in a scenario. The runner writes it as a JSON file in its own folder and sets `ONEKNOCK_CONFIG_FILE` for that scenario. The scenarios that set `ONEKNOCK_TIME_LIMIT_SECONDS` (06, 07, 18, 21 and any other) change to `configuration` with `timeLimitSeconds`. `tests/process.test.ts` changes in the same way.
- A new scenario with a configuration that shows a changed value: another label and value for an urgent event in the format `alertmanager`, and a rule of the file.
- The documents: the row "Start of the process" of `docs/architecture.md` (the settings, and where the configuration lives), `README.md` (the setting and one example file), and `docs/product.md` only where a sentence is made stale.

## Out of scope

- The defaults as a part of the on-call use case: the next work item of this group.
- The model with its instruction and its threshold, the channel, the limit of the cost and the number of tries. Each one comes with its own work item and adds its values to the same file.
- A change of the file while oneknock runs: a restart reads the file.
- More than one team in one process.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A valid file gives its rules, its time limit and its formats; the format of a given name takes its label and its value from the file.
   test: `tests/configuration.test.ts::a valid file gives the rules, the time limit and the formats`
2. A missing file, a file that is no JSON, and a file with a wrong value (a time limit of 0 or 86401, an unknown kind of format, a rule with no action, an unknown field, a field of a wrong type) each give an error that names the fault.
   test: `tests/configuration.test.ts::a missing file, a file that is no JSON, and a wrong value are refused`
3. With no file named, the configuration holds the rule, the formats and the time limit of 600 seconds that the code holds today.
   test: `tests/configuration.test.ts::with no file named the configuration holds the values of today`
4. The settings read the name of the file, and no longer read `ONEKNOCK_TIME_LIMIT_SECONDS`; the other settings keep their defaults and their errors.
   test: `tests/settings.test.ts::the settings read the name of the configuration file`
5. The process ends with the exit code 1 and one error when the file is missing or wrong, and the error holds no token.
   test: `tests/process.test.ts::oneknock does not start with a configuration file that is missing or wrong`
6. The process takes its time limit from the file.
   test: `tests/process.test.ts::the time limit comes from the configuration file`
7. The runner of the product test writes the `configuration` of a scenario to a file and names it to the process.
   test: `tests/product-test/run.test.ts::a scenario with a configuration starts the process with that configuration`
8. The core reads no file: it imports nothing outside the core, so `node:fs` is refused.
   test: `tests/core/boundary.test.ts::the core imports no file outside the core`
9. The core holds no term of the on-call use case.
   test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
10. The product test passes, with one new scenario, `22-configuration-changes-the-urgent-label.json`: with a configuration that marks the label `priority` with the value `page` as urgent, an alert with that label gets a knock and an alert with `severity` `critical` gets none. The scenarios of today keep their answers (with the time limit moved to `configuration` in the scenarios that set it).
   command: `node product-test/run.ts`
11. The quality gate and the contract checks pass, with the documents changed.
   command: `charter-check all charter.toml`

## Manual checks

None.
