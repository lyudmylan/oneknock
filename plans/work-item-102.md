# Plan: a team limits the cost of its model calls per day (#102)

Intent: `intents/work-item-102.md`, checks 1 to 13.

## Steps

1. `src/core/cost.ts`: `dayOf(time)` (the UTC date) and the interface `CostSum` (`total(day)`, `add(day, cost)`). The core holds no clock.
2. `src/cost/memory.ts`: `MemoryCostSum`, a map from a day to a sum, outside the core.
3a. `src/core/cost.ts`, `docs/architecture.md`: the interface comment and the row Model say that parallel results can overspend and that a failed `add` leaves `judgeResult` as an error.
3. `src/core/model.ts`: a failure may hold an optional `cost`; `ModelSetting` gets the optional `costLimitPerDay`.
4. `src/core/result.ts`: `costLimitRule`; `judgeResult` gets an optional `costs` (the sum and the time of the judgement). For a result that no rule decides, with a model, it reads the sum first; at the limit or above it gives a knock with the reason and calls nothing. Otherwise it calls the model and adds the cost of the call, also of a failure that reports one. `callModel` keeps the cost of an output with a wrong number.
5. `src/model/stored.ts`: an entry with no usable number reports its cost.
6. `src/configuration.ts`: the setting `costLimitPerDay` (finite, above 0); `src/main.ts` builds the sum in memory and puts the limit into the model setting; `src/http/endpoint.ts` and `src/http/claude-code.ts` give the sum and the time of the call to the core.
7. Product test: `product-test/models/cost.json` and scenario 27.
8. Documents: `docs/product.md` and the rows Core, Model and Start of the process of `docs/architecture.md`.

## Files

- New: `src/core/cost.ts`, `src/cost/memory.ts`, `tests/core/cost.test.ts`, `product-test/models/cost.json`, `product-test/scenarios/27-cost-limit-of-the-day-knock.json`
- Changed: `src/core/model.ts`, `src/core/result.ts`, `src/model/stored.ts`, `src/configuration.ts`, `src/main.ts`, `src/http/endpoint.ts`, `src/http/claude-code.ts`, `tests/core/result.test.ts`, `tests/configuration.test.ts`, `tests/model/stored.test.ts`, `tests/on-call/defaults.test.ts`, `docs/product.md`, `docs/architecture.md`

## Tests

- `tests/core/result.test.ts`: checks 1, 2, 3, 4 and 6, with a model that records its calls, and a new day.
- `tests/core/cost.test.ts`: check 5.
- `tests/configuration.test.ts`: check 7.
- `tests/model/stored.test.ts`: check 8.
- `tests/core/boundary.test.ts` stays as it is: check 9.
- Product test, scenario 27: check 10.
- `tests/on-call/defaults.test.ts`: check 11.
