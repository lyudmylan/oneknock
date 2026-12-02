# Plan: a knock at the time limit holds the steps of its event (#83)

Intent: `intents/work-item-83.md`, checks 1 to 8.

## Steps

1. `judgeTimeLimit` reads the steps of the event from the store after the mark, inside the existing
   `try`, and sets `steps` on the knock only when the list is not empty. A failed read takes the path of a
   failed send: unmark, put the message in `failed`, go on.
2. Add the scenario `18-time-limit-knock-holds-steps.json`.
3. Update `docs/architecture.md` (behaviour, rows Core and Channel) and `docs/product.md` (parts).

## Files

- `src/core/time-limit.ts`
- `tests/core/time-limit.test.ts`, `tests/core/result.test.ts` (the old assertion on a time-limit knock, and its test name)
- `product-test/scenarios/18-time-limit-knock-holds-steps.json`
- `docs/architecture.md`, `docs/product.md`

## Tests

- `tests/core/time-limit.test.ts`: the five new tests of checks 1 to 5; the older tests stay.
- Checks 6 to 8 run the existing tests, `node product-test/run.ts`, and the scenario folder test.
