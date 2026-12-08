# Plan: one command runs the lab scenarios and writes the false positives and false negatives (#119)

Intent: `intents/work-item-119.md`, checks 1 to 11 (check 12 is manual).

## Steps

1. Write `lab/scenarios.ts`: the format check of a scenario file, the interface `Lab` (start, stop, send a request, read the record), the run of each scenario in the order of the file names, the result file, and the real lab (`docker compose` and HTTP). The settings come from flags or from `lab/.env`.
2. Write the four first scenarios in `lab/scenarios/`: D1, D2, full downtime, healthy.
3. Update `README.md`, `docs/architecture.md` (row "oneknock lab") and `docs/product.md`.
4. Add the tests. Run `pnpm typecheck` and `pnpm test`, and `node product-test/run.ts`.

## Files

- `lab/scenarios.ts` (new)
- `lab/scenarios/d1.json`, `lab/scenarios/d2.json`, `lab/scenarios/downtime.json`, `lab/scenarios/healthy.json` (new)
- `README.md`, `docs/architecture.md`, `docs/product.md`
- `tests/lab/scenarios.test.ts` (new), `tests/lab/documents.test.ts`
- `.charter-run/change-request.md`

The answer to the reviews also changes `lab/scenarios.ts` (`resolveSettings`, kept first error), the README and `docs/architecture.md` (the known limit of scenario isolation), and both test files.

## Tests

- `tests/lab/scenarios.test.ts`: the names of the checks 1 to 7 and 10 of the intent, and the extra test of the requests sent again while a scenario waits, against a lab that the test replaces.
- `tests/lab/documents.test.ts`: `the documents say how to run the lab scenarios and how to read the result`.
