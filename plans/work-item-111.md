# Plan: replay of a saved judgement with the rules and the threshold of today (#111)

Intent: `intents/work-item-111.md`, checks 1 to 11 (the manual check 1 is the read of the documents).

## Steps

1. Core: `src/core/replay.ts`, the function `replay(row, today)` and `countOutcomes`. `today` is values: the rules, and
   the model as its kind and options, its instruction and its threshold. A decision of the rules alone is applied again;
   a decision of the model is applied again to the saved number with the threshold of today, only when the model and the
   instruction are those of the row; otherwise the outcome is `needs a new call` with no action of now. The decisions
   that the state of the event, the mark of inconclusive, the cost limit or the time limit gave stand.
2. `src/core/result.ts`: export the start of two rules (`COST_LIMIT_RULE_START`, `MODEL_FAILURE_RULE_START`) so the
   replay recognises them without a copy of their text.
3. Store: `rowsInRange` and `rowsOfEvent` on `MemoryJudgementRecord` and `PostgresJudgementRecord` (the team of the
   record only); `connectPostgresReadOnly` in `src/store/postgres.ts` (no migration, read-only transactions).
4. Command: `src/replay.ts` reads the arguments, the configuration of today and the database, prints the action of then
   and of now for each row, and the counts at the end. No channel, no write; run with `node src/replay.ts`, so no
   change of `package.json`. It reads the configuration with the existing reader, which builds the model object; the
   command passes only values to the core and never calls it.
5. Documents: `docs/architecture.md` (row "Replay", and the Record store row), `docs/product.md` (Parts), `README.md`
   (how to run a replay, what it proves, what it does not prove).

## Files

- `src/core/replay.ts` (new), `src/core/result.ts`
- `src/replay.ts` (new)
- `src/store/judgement-record.ts`, `src/store/postgres.ts`
- `docs/architecture.md`, `docs/product.md`, `README.md`
- Tests: `tests/core/replay.test.ts` (new), `tests/replay.test.ts` (new), `tests/store/judgement-record.test.ts`

## Tests

The named tests of checks 1 to 8 of the intent; check 9 by `pnpm typecheck && pnpm test` (the existing boundary test
covers the new core file); check 10 by `node product-test/run.ts`; check 11 by `charter-check all charter.toml` on the
code host. The test of check 8 also shows that the connection for reading only refuses a write.
