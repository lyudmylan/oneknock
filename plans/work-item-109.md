# Plan: the record of each judgement (#109)

Intent: `intents/work-item-109.md`, checks 1 to 16.

## Steps

1. Add the interface `JudgementRecord` and the row type in `src/core/judgement-record.ts`: the moment, the time, the
   event, the inputs (event values, text, steps, knowledge, rules, model by kind and options, instruction,
   threshold, time limit) and the outcome (rule, number, output, exact model, cost, action).
2. Let a model report the exact model that answered: an optional `model` in `ModelOutput`; the kinds `claude` and
   `jev` fill it from the answer. `ModelSetting` gets an optional `description` (kind and options, no key), which the
   configuration fills.
3. `judgeEvent`, `judgeResult` and `judgeTimeLimit` take an optional record. Each writes one row for each judgement,
   also one that sends no message, with its reason (new rule constants). The row is written after the send; a failed
   channel does not remove it. A failed write reaches the caller, and it never unmarks a message that was sent.
   `callModel` also returns the knowledge as the model got it.
4. Add `src/store/judgement-record.ts` (`PostgresJudgementRecord` and `MemoryJudgementRecord`, both with `rows()`),
   the migration `003-judgements.sql`, and `PostgresCostSum` in `src/cost/postgres.ts`, which sums the cost of the
   rows of the day in UTC (its `add` does nothing: the row holds the cost).
5. Wire the record through `src/http/endpoint.ts`, `src/http/claude-code.ts` and `src/main.ts`, only with a database.
6. The product test runner reads the rows of a scenario and compares them with `rows` of the scenario (the listed
   values of each row); add the scenario 30.
7. Update `docs/architecture.md` and `docs/product.md`.

## Files

- `src/core/judgement-record.ts` (new), `src/core/judge.ts`, `src/core/result.ts`, `src/core/time-limit.ts`,
  `src/core/model.ts`
- `src/model/claude.ts`, `src/model/jev.ts`, `src/model/stored.ts` (an entry may name its model),
  `product-test/models/stored.json`, `product-test/knowledge/small/service.md` (new), `src/configuration.ts`
- `src/store/judgement-record.ts` (new), `src/store/migrations/003-judgements.sql` (new), `src/cost/postgres.ts` (new)
- `src/http/endpoint.ts`, `src/http/claude-code.ts`, `src/main.ts`
- `product-test/run.ts`, `product-test/scenarios/30-judgement-record-holds-the-model-row.json` (new)
- `docs/architecture.md`, `docs/product.md`
- Tests: `tests/core/judgement-record.test.ts` (new), `tests/store/judgement-record.test.ts` (new),
  `tests/cost/postgres.test.ts` (new), `tests/store/postgres.test.ts`, `tests/product-test/run.test.ts`,
  `tests/model/jev.test.ts` (a failure with usage now also reports the exact model)

## Tests

- `tests/core/judgement-record.test.ts`: the named tests of the checks 1 to 6, 10, 14 and 15 (15: a row built from a setting with a key or a password holds neither).
- `tests/store/judgement-record.test.ts`: a row holds its team and survives a new store on the same database.
- `tests/store/postgres.test.ts`: the migrations run in order and only once (with the new file); the list of tables.
- `tests/cost/postgres.test.ts`: the sum of the day comes from the record and survives a restart.
- `tests/product-test/run.test.ts`: a scenario that names rows is compared with the rows of the record.
