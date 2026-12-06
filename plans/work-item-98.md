# Plan: one configuration file for a team (#98)

Intent: `intents/work-item-98.md`, checks 1 to 10.

## Steps

1. Add `src/configuration.ts`: it reads and checks the JSON file (rules, `timeLimitSeconds`, formats) and gives data. A field left out keeps the default; with no path it gives the default configuration built from `first-rule.ts` and `first-format.ts`.
2. In `src/settings.ts`, replace the time limit with `configFile` (`ONEKNOCK_CONFIG_FILE`).
3. In `src/main.ts`, read the configuration after the settings; any error ends the process with the exit code 1. Pass the rules, formats and time limit from it.
4. In `product-test/run.ts`, add the scenario field `configuration`: write it as JSON in the scenario folder and set `ONEKNOCK_CONFIG_FILE`. Move the time limit of eight scenarios to it, and add scenario 22.
5. Update the tests, `docs/architecture.md`, `README.md` and `docs/product.md`.

## Files

- `src/configuration.ts` (new), `src/settings.ts`, `src/main.ts`, `product-test/run.ts`
- `product-test/scenarios/06, 07, 08, 10, 11, 13, 18, 21` and the new `22-...json`
- `tests/configuration.test.ts` (new), `tests/settings.test.ts`, `tests/process.test.ts`, `tests/product-test/run.test.ts`
- `docs/architecture.md`, `docs/product.md`, `README.md`

## Tests

- `tests/configuration.test.ts`: a valid file, refused files, the defaults.
- `tests/settings.test.ts`: the name of the file; the time limit setting is gone.
- `tests/process.test.ts`: a wrong file ends the process; the time limit comes from the file.
- `tests/product-test/run.test.ts`: a scenario with a configuration.
