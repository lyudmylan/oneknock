# Plan: oneknock accepts the result of the agent (#61)

Intent: `intents/agent-result.md`, checks 1 to 23.

## Steps

1. `EventStore` gets `markResult` and `unmarkResult`, and the type `StateBeforeResult`; `MemoryEventStore`
   keeps a `hasResult` flag, so `waitingSince` and `markKnocked` skip an event with a result.
2. `Message` gets the optional value `text`.
3. Add `src/core/result.ts`: the type `Result`, the four rule constants, and `judgeResult`. It marks the
   result first, decides by the state, and unmarks the result when the channel fails.
4. The endpoint gets `POST /results`, with a check of the four values, the answers 200, 400, 405, 413
   and 500, and one line to `writeError` for an unknown event.
5. The runner of the product test reads `steps` (calls and waits) in place of `events`, and fails a
   scenario that holds both or none. Add scenarios 11 to 14.
6. Update `docs/architecture.md` and `docs/product.md`.

## Files

- `src/core/event-store.ts`, `src/core/channel.ts`, `src/core/result.ts`, `src/store/memory.ts`
- `src/http/endpoint.ts`
- `product-test/run.ts`, `product-test/scenarios/11-*.json` to `14-*.json`
- `docs/architecture.md`, `docs/product.md`

## Tests

- `tests/core/result.test.ts`: checks 1 to 10.
- `tests/store/memory.test.ts`: check 11.
- `tests/http/endpoint.test.ts`: checks 12 to 16 and 22.
- `tests/product-test/run.test.ts`: checks 17, 18 and 23; checks 21 and 20 run the new scenarios.
- `tests/core/boundary.test.ts`: checks 19, unchanged, run on the new file.
