# Intent: the on-call use case holds the defaults, and the configuration of a team starts as a copy of them

Work item: #99. Approval: a person merges the change request that adds this file.

## Goal

The on-call use case holds the default configuration, and a team starts from a copy of it: a use case is a set of defaults.

## In scope

- A new folder `on-call/` at the root of the repository, outside `src/`, holds the on-call use case. Its first content is `on-call/configuration.json`, in the form that `src/configuration.ts` reads today: the rule "an urgent event gets a knock" (`when` the value `urgent` equals `true`, action `knock`), the format `alertmanager` with `urgentLabel` `severity` and `urgentValue` `critical`, and `timeLimitSeconds` 600.
- With no `ONEKNOCK_CONFIG_FILE` named, `src/configuration.ts` reads `on-call/configuration.json` as the default, by a path that it builds from its own location, and checks it with the same check as the file of a team. A field that the file of a team leaves out keeps the value of this default file. The values of the answer of today stay the same, so each scenario of the product test keeps its answer.
- The files `src/first-rule.ts` and `src/first-format.ts` and the test `tests/first-format.test.ts` go away; `tests/configuration.test.ts` stops importing them and compares with the default file instead. The format of Alertmanager stays in `src/format/alertmanager.ts`, behind the interface `EventFormat`, as the code that reads the event format; only its values leave `src/`.
- No file under `src/` holds a value of the on-call use case: the rule name, the label `severity`, the value `critical` and the number 600 are only in the default file. The test of the core that holds no term of the on-call use case stays. A new test checks the same values for the rest of `src/`, and a broken check is refused, as in the test of the core: a search that reads no file fails.
- The default file passes the check of the configuration, and a test proves it.
- `README.md`, section "Configure a team": a team copies `on-call/configuration.json`, changes the copy, and names the copy in `ONEKNOCK_CONFIG_FILE`.
- `docs/architecture.md` (the row "Start of the process", the row "Event format", and the paragraph about use cases) and `docs/product.md` say what a use case holds today: the default configuration file, and nothing else yet.

## Out of scope

- The template of the alert rules for the detector: a work item of the group #12.
- The default model with its instruction and its threshold: the lab chooses them (group #9).
- A setting that selects a use case: it comes with a second use case.
- The lab scenarios and the results.
- A change of the form of the configuration file, or of its checks.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #7.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The default file passes the check of the configuration, and gives the rule "an urgent event gets a knock", the format `alertmanager` with the label `severity` and the value `critical`, and the time limit of 600 seconds.
   test: `tests/configuration.test.ts::the default file of the on-call use case passes the check of the configuration`
2. With no file named, the configuration is the content of `on-call/configuration.json`, and a copy of it that a team changes does not change the default.
   test: `tests/configuration.test.ts::with no file named the configuration is a copy of the default file`
3. A file of a team that leaves a field out keeps the value of the default file.
   test: `tests/configuration.test.ts::a field that the file leaves out keeps the value of the default file`
4. `src/first-rule.ts` and `src/first-format.ts` do not exist, and no file under `src/` holds a value of the on-call use case.
   test: `tests/on-call/defaults.test.ts::no file under src holds a value of the on-call use case`
5. The core holds no term of the on-call use case.
   test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
6. The default file is in the folder `on-call/` and holds the three values of the goal.
   test: `tests/on-call/defaults.test.ts::the folder of the on-call use case holds the default configuration file`
7. The README names the default file, and says: copy it, change the copy, name the copy in `ONEKNOCK_CONFIG_FILE`.
   test: `tests/on-call/defaults.test.ts::the README tells a team to copy the default file`
8. The process starts with no file named, and the product test keeps the answers of its scenarios; the scenario `01-urgent-event-knock.json` shows the default file at work (an alert with `severity` `critical` gets a knock).
   command: `node product-test/run.ts`
9. The quality gate and the contract checks pass, with the documents changed.
   command: `charter-check all charter.toml`
10. The documents say what a use case holds today: the rows "Start of the process" and "Event format" and the paragraph about use cases in `docs/architecture.md`, and `docs/product.md`, each name `on-call/configuration.json`.
   test: `tests/on-call/defaults.test.ts::the documents name the default file of the on-call use case`

## Manual checks

None.
