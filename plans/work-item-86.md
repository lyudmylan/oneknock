# Plan: oneknock accepts the steps and the result of an agent on Claude Code (#86)

Intent: `intents/work-item-86.md`, checks 1 to 13.

## Steps

1. `EventStore` gets `openEvents()`: the events with the state open, in the order of their storing. It has no
   term of a use case. `MemoryEventStore` implements it.
2. `src/format/claude-code.ts` reads the body of a hook call (`hook_event_name`, `session_id` and the values of
   the kind) and gives a typed call, or a reason with no value of the body.
3. `src/http/claude-code.ts` holds the handler and the map of sessions in memory: `UserPromptSubmit` looks in the
   prompt for the identity of an open event (the longest identity wins), and the start time comes from the
   store. `PostToolUse` and `PostToolUseFailure` go through `recordStep`; `Stop` goes through `judgeResult`
   with `inconclusive: false`. No match: one line to `writeError`, nothing started.
4. `src/http/endpoint.ts` routes `POST /claude-code` after the token check, the method check and the JSON
   parse. Each accepted call gets 200 with an empty body; a failed send gives 500.
5. Scenarios 19 and 20 in `product-test/scenarios/`. The runner already reads the body and takes any
   200, so it needs no change.
6. Documents: `docs/product.md`, `docs/architecture.md` (rows Core, HTTP endpoint, Result input) and the
   settings of Claude Code in `README.md`.

## Files

- `src/core/event-store.ts`, `src/store/memory.ts`, `tests/store/memory.test.ts`
- `src/format/claude-code.ts`, `src/http/claude-code.ts`, `src/http/endpoint.ts`
- `tests/http/claude-code.test.ts`
- `product-test/scenarios/19-claude-code-run-gives-a-knock.json`, `20-claude-code-run-with-no-match.json`
- `docs/product.md`, `docs/architecture.md`, `README.md`

## Tests

- `tests/http/claude-code.test.ts`: the tests of checks 1 to 10, with the names of the intent.
- `tests/store/memory.test.ts`: `openEvents`.
- The existing boundary and endpoint tests stay; the product test runs the two new scenarios.
