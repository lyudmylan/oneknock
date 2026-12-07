# Intent: replay of a stored judgement with the rules and the threshold of today

Work item: #111. Approval: a person merges the change request that adds this file.

## Goal

A person changes a rule or the threshold and sees what each stored judgement gives now: the replay reads the stored output of the model and calls no model.

## In scope

- One command replays one stored judgement, named by its identity and start time, or each judgement of a time range. It reads the stored row of the record (the inputs and the stored output of the model, `modelOutput` and `confidence`), applies the rules and the threshold of the configuration of today, and prints the action of then (`knock`, `quiet message` or `none`) and the action of now, with the rule of each.
- The logic of the replay sits in `src/core/` (a function that takes the row and the rules and the threshold of today as values, and imports nothing outside the core, no clock and no use case). The command (the reading of the arguments and the configuration, and the print) sits outside the core, for example `src/replay.ts`, and it reads the rows through a read of the record on PostgreSQL in `src/store/`. The command does not start the server.
- The replay sends no message and changes no row: it holds no channel and no write of the record, and the command opens the database for a read only.
- The replay calls no model: its code path holds no `Model`. A test proves it with a model that fails when it is called.
- A changed model or a changed instruction is no replay. When the model or the instruction of today differs from the ones in the row, the stored output belongs to the model and the instruction of then, so the command says that the judgement needs a new call, which is an evaluation, and it gives no action of now. A row with no model call at its decision (a rule decided it) is replayed with the rules of today alone.
- The command reads the rows of one team only (the team of the record it opens).
- The end of the output holds the counts: how many judgements keep their action, how many change it, and how many need a new call.
- The documents say how to run a replay and what it proves: `docs/product.md` and `docs/architecture.md` (the row of the part); `README.md` when it lists the commands. They also say what it does not prove: it is no evaluation of a new model or of a new instruction.
- A plan, `plans/work-item-111.md`.

## Out of scope

- An evaluation with new model calls.
- A replay of the scenarios of the lab with their known answers (group #12).
- A change of the configuration by the replay.
- A way to read the record by the MCP server (group #11).
- Any change of `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `.github/**`, `.claude/**`, `package.json`, `pnpm-lock.yaml` or `intents/**`: a person makes such a change in its own change request. The command runs with `node src/replay.ts`, so it needs no script in `package.json`.

Part of the group #8.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A stored judgement whose rule changed gives its action of then and its action of now, and the two differ.
   test: `tests/core/replay.test.ts::a changed rule gives a new action for a stored judgement`
2. A stored judgement of the model with a changed threshold gives the action of now from the stored confidence and the new threshold.
   test: `tests/core/replay.test.ts::a changed threshold gives a new action from the stored confidence`
3. The replay calls no model: a model that fails when it is called is never called. The test shows the main case; check 9 (the core imports nothing outside the core, so it holds no `Model`) proves that no call can be added.
   test: `tests/core/replay.test.ts::a replay calls no model`
4. A judgement whose model or whose instruction changed says that it needs a new call and gives no action of now.
   test: `tests/core/replay.test.ts::a changed model or a changed instruction needs a new call and gives no action`
5. The replay sends no message and writes no row: the record holds the same rows after it, and a channel that fails when it is used is never used.
   test: `tests/core/replay.test.ts::a replay sends no message and changes no row`
6. A range of time replays each judgement of the range, in the order of the record, and the end of the output holds the counts of the kept, the changed and the needing a new call.
   test: `tests/replay.test.ts::a range gives each judgement and the counts at the end`
7. The command prints the action of then and of now for one judgement named by its identity and start time, and says so when no row matches.
   test: `tests/replay.test.ts::one judgement gives its action of then and its action of now`
8. The command reads the rows of one team only: the rows of another team on the same database are not replayed or counted. The test also shows that the read-only connection of the command refuses a write.
   test: `tests/store/judgement-record.test.ts::a read of the rows by range sees the rows of its team only`
9. The core imports nothing outside the core, and the quality checks pass.
   command: `pnpm typecheck && pnpm test`
   test: `tests/core/boundary.test.ts::the core imports no file outside the core`
10. The product test still passes: the replay changes no behaviour of the running product.
    command: `node product-test/run.ts`
    Scenario: `product-test/scenarios/30-judgement-record-holds-the-model-row.json` (the row that the replay reads); the replay itself is shown by the tests above.
11. The text checks of the contract pass.
    command: `charter-check all charter.toml`

## Manual checks

1. The documents say how to run a replay, what it proves (what the rules and the threshold of today give for the stored output) and what it does not prove (a new model or a new instruction). who: the reviewer of the change. Not automatic: `charter-check` does not test this content.
