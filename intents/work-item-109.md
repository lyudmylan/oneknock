# Intent: the record of each judgement with its inputs, the output of the model and the cost

Work item: #109. Approval: a person merges the change request that adds this file.

## Goal

oneknock records each judgement with its inputs, the output of the model and the cost: the record store holds what oneknock knew, what it decided and why, and what the model call cost.

## In scope

- An interface for the record of judgements, `JudgementRecord`, in `src/core/` (for example `src/core/judgement-record.ts`). The core calls it and imports nothing of PostgreSQL. A second implementation, in memory, is for the tests and for a process with no database. The core holds no specifics of a use case: the rules, the threshold and the instruction are values that the caller gives.
- One stored row for each judgement, at each of the three moments: the arrival of the event (`judgeEvent`), the result (`judgeResult`), and the time limit (`judgeTimeLimit`). The moment is a value of the row.
- A row holds every input of the judgement: the values of the event; the text of the result; the steps; the knowledge as the model got it (each file, path and text, in the order the model got them); and the rules, the model, the instruction and the threshold that were in force. The model is named by its kind and its setting, never by a key or a password.
- A row holds the outcome: the rule or the number that decided; the full output of the model; the exact model that answered, as the call reports it; the cost of the call; the action (a knock, a quiet message, or none); and the time of the judgement. A model that is not called (no model, a result marked as inconclusive, the limit of the cost of the day) has these values empty, and the row says so with the rule.
- A judgement that sends no message is recorded too, with its reason: a repeat of an open event, an event that was closed, an event of no rule, a result of an unknown event, and a second result. A failure of the channel does not remove the row; the row holds the action that was asked.
- Each stored row holds its team, as the other tables do (the constant of the process, from the work item before).
- A SQL file of the migrations, `src/store/migrations/003-judgements.sql`, makes the table. The record on PostgreSQL sits in `src/store/`, and only the files of `src/store/` import `pg`.
- The sum of the cost of the day comes from the record: a `CostSum` on PostgreSQL (for example `src/cost/postgres.ts`) that sums the cost of the rows of the day in UTC, so the sum survives a restart. With no database, `MemoryCostSum` stays as it is.
- The failure of a write of the record reaches the caller as an error, as the failure of the store does; the unit of the judgement does not hide it.
- With no `ONEKNOCK_DATABASE_URL`, oneknock records nothing and works as today; `src/main.ts` builds the record only with the database.
- The product test learns to read the rows of the record after a scenario, and one new scenario, `product-test/scenarios/30-judgement-record-holds-the-model-row.json`, shows the row of one judgement of a model.
- The documents: `docs/architecture.md` (the row "Record store", and the row "Model" on the sum of the cost) and `docs/product.md` say what the record holds and what can stand in it: the text of log lines and customer data, which the record keeps as the agent and the event gave them. Charter paths stay as they are.
- A plan, `plans/work-item-109.md`.

## Out of scope

- The rejected calls, the late results and the tries of a push: the next work item.
- The replay.
- A way for a person or an agent to read the record: the MCP server (group #11).
- How long a row is kept, and its deletion.
- Any change of `charter.toml`, `AGENTS.md`, `.github/**`, `.claude/**`, `package.json`, `pnpm-lock.yaml` or `intents/**`: a person makes such a change in its own change request.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A judgement of an event at its arrival gives one row with the values of the event, the rules in force, the rule that decided, and the action.
   test: `tests/core/judgement-record.test.ts::an event at its arrival gives one row with its values and the rule that decided`
2. A judgement of a result by the model gives one row with the text, the steps, the knowledge as the model got it, the instruction, the threshold, the full output, the exact model, the cost and the action.
   test: `tests/core/judgement-record.test.ts::a result judged by the model gives one row with every input and the output`
3. A knock at the time limit gives one row with the steps and the rule of the time limit.
   test: `tests/core/judgement-record.test.ts::a knock at the time limit gives one row with its steps`
4. A judgement that sends no message is recorded with its reason, for example a repeat of an open event.
   test: `tests/core/judgement-record.test.ts::a repeat of an open event is recorded with its reason and sends no message`
5. A result that no model judges (marked as inconclusive, the limit of the cost, a failure of the model) is recorded with its rule and with empty values of the model; a failed call that cost something keeps its cost.
   test: `tests/core/judgement-record.test.ts::a failed model call keeps its reason and its cost in the row`
6. The failure of a write of the record reaches the caller.
   test: `tests/core/judgement-record.test.ts::a failed write of the record reaches the caller`
7. Each row on PostgreSQL holds its team, a read of another team sees none of the rows, and the rows are still there when a new store opens the same database.
   test: `tests/store/judgement-record.test.ts::a row holds its team and survives a new store on the same database`
8. The migration of the table runs in its order and only once, with the files before it.
   test: `tests/store/postgres.test.ts::the migrations run in order and only once`
9. The sum of the cost of the day comes from the rows of the record, and a new store on the same database gives the same sum; a cost of another day or of another team is not in it.
   test: `tests/cost/postgres.test.ts::the sum of the day comes from the record and survives a restart`
10. With no database in the settings, no row is made and the judgements give the same messages as before.
    test: `tests/core/judgement-record.test.ts::with no record the judgements give the same messages as before`
11. The product test passes with the new scenario, which reads the row of one judgement of a model: its inputs, its output, its exact model and its cost.
    command: `node product-test/run.ts`
    Scenario: `product-test/scenarios/30-judgement-record-holds-the-model-row.json`.
12. The runner of the product test compares the rows of a scenario with the known answer.
    test: `tests/product-test/run.test.ts::a scenario that names rows is compared with the rows of the record`
13. The core imports nothing outside the core, and the quality checks pass.
    command: `pnpm typecheck && pnpm test`
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
14. A failed channel does not remove the row; the row holds the action that was asked.
    test: `tests/core/judgement-record.test.ts::a failed channel keeps the row with the action that was asked`
15. The model is named in a row by its kind and its setting, never by a key or a password: a row built from a setting that holds a key or a password holds neither.
    test: `tests/core/judgement-record.test.ts::a row built from a setting that holds a key or a password holds neither`
16. The text checks of the contract pass.
    command: `charter-check all charter.toml`

## Manual checks

1. The documents say what the record holds and what can stand in it: `docs/product.md` and `docs/architecture.md` (the rows "Record store" and "Model") name the rows of the record, the text of log lines and customer data. The reviewer of the change reads both files; `charter-check` does not test this content.
