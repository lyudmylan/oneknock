# Plan: an event in the format of Alertmanager (#58)

Intent: `intents/alertmanager-format.md`, checks 1 to 18.

## Steps

1. Add the interface `EventFormat` in `src/format/event-format.ts`.
2. Add `alertmanagerFormat` in `src/format/alertmanager.ts`: the checks of the body, the map of an alert,
   and the list of faulty alerts with their positions.
3. Add the first map in `src/first-format.ts` and give it to the endpoint in `src/main.ts`.
4. Extend `src/http/endpoint.ts`: the options `formats` and `writeError`; the address `/events/<name>`
   with the answers 400, 404, 405, 200 and 500; one time of arrival for a call; the lines for the error
   output. The file names no format.
5. Add the value `path` to a scenario in `product-test/run.ts`.
6. Add the scenarios 09 and 10.
7. Change `docs/architecture.md` (the rows of the format, the endpoint and the test of the product) and
   `docs/product.md` (the two sentences of the section "Parts").
8. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- New: `src/format/event-format.ts`, `src/format/alertmanager.ts`, `src/first-format.ts`,
  `product-test/scenarios/09-alertmanager-group.json`, `product-test/scenarios/10-alertmanager-resolved.json`,
  `tests/format/alertmanager.test.ts`, `tests/first-format.test.ts`.
- Changed: `src/http/endpoint.ts`, `src/main.ts`, `product-test/run.ts`, `tests/http/endpoint.test.ts`,
  `tests/product-test/run.test.ts`, `docs/architecture.md`, `docs/product.md`.

## Tests

- `tests/format/alertmanager.test.ts`: checks 1 to 5.
- `tests/first-format.test.ts`: check 6.
- `tests/http/endpoint.test.ts`: checks 7 to 12, 17 and 18.
- `tests/product-test/run.test.ts`: check 13.
- Checks 14 to 16: the existing boundary tests, the grep on the endpoint file, and the product test.
