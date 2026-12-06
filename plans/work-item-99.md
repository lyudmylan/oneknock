# Plan: the on-call use case holds the defaults (#99)

Intent: `intents/work-item-99.md`, checks 1 to 10.

## Steps

1. Add `on-call/configuration.json`: the rule, the format of Alertmanager and the time limit of 600 seconds.
2. In `src/configuration.ts`, read that file by a path built from the module location. `defaultConfiguration()` reads and checks it with the check of a team file (each field required), and gives a new copy per call. A team file keeps the default for a field it leaves out.
3. Delete `src/first-rule.ts`, `src/first-format.ts` and `tests/first-format.test.ts`.
4. Update the tests that imported the first rule to take the rule from the default configuration.
5. Add `tests/on-call/defaults.test.ts` and the new cases in `tests/configuration.test.ts`.
6. Update `README.md`, `docs/architecture.md`, `docs/product.md`.

## Files

- New: `on-call/configuration.json`, `tests/on-call/defaults.test.ts`
- Changed: `src/configuration.ts`, `tests/configuration.test.ts`, `tests/http/endpoint.test.ts`, `tests/http/claude-code.test.ts`, `README.md`, `docs/architecture.md`, `docs/product.md`
- Deleted: `src/first-rule.ts`, `src/first-format.ts`, `tests/first-format.test.ts`

## Tests

- `tests/configuration.test.ts`: the default file passes the check; no file gives a copy; a left-out field keeps the default.
- `tests/on-call/defaults.test.ts`: no value of the use case under `src/` (a search that reads no file fails); the folder and its file; the README text; the documents name the default file (check 10).
- `tests/core/boundary.test.ts` stays as it is.
