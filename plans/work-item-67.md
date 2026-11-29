# Plan: oneknock accepts the steps of the agent, and a knock from a result holds them (#67)

Intent: `intents/work-item-67.md`, checks 1 to 15.

## Steps

1. `EventStore` gets `addStep` and `steps`; `MemoryEventStore` keeps a list of steps in each entry.
2. Add `src/core/step.ts`: the type `Step` and `recordStep`, which only calls `addStep`.
3. `Message` gets the optional value `steps`.
4. `judgeResult` reads the steps after `markResult` and puts them in a knock that comes from a result.
5. The endpoint gets `POST /steps`: a check of four values, 200 with `known`, one line to `writeError` for an
   unknown event, and 400, 405 and 413 as for the other addresses.
6. Add the scenario `15-result-knock-holds-steps.json`.
7. Update `docs/architecture.md` and `docs/product.md`.

## Files

- `src/core/event-store.ts`, `src/core/step.ts`, `src/core/channel.ts`, `src/core/result.ts`
- `src/store/memory.ts`, `src/http/endpoint.ts`
- `product-test/scenarios/15-result-knock-holds-steps.json`
- `docs/architecture.md`, `docs/product.md`

## Tests

- `tests/core/result.test.ts`: checks 1 to 4.
- `tests/core/step.test.ts`: check 5.
- `tests/store/memory.test.ts`: check 6.
- `tests/http/endpoint.test.ts`: checks 7 to 11.
- Checks 12 to 15 run the existing boundary and product tests with the new scenario.
