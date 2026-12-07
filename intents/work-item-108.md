# Intent: the open events and their steps survive a restart

Work item: #108. Approval: a person merges the change request that adds this file.

## Goal

The open events and their steps survive a restart of oneknock, because oneknock keeps them in PostgreSQL.

## In scope

- A store of events on PostgreSQL, `src/store/postgres.ts`, behind the interface `EventStore` of `src/core/event-store.ts`. Only this file and its helpers in `src/store/` import the package `pg`; the core imports nothing of it. `pg` and `@types/pg` are already in `package.json` at an exact version, so this work item changes neither `package.json` nor `pnpm-lock.yaml`.
- A second small interface for the session of an agent on Claude Code and its event, `SessionStore`, outside the core (in `src/http/` or `src/store/`, where the handler of `POST /claude-code` can import it). Two implementations: one in memory, which replaces the `Map` in `src/http/claude-code.ts`, and one on PostgreSQL. The handler keeps its behaviour: a prompt removes the old binding of its session, and a match binds the session to the event.
- One setting of the process, `ONEKNOCK_DATABASE_URL`, read in `src/settings.ts`, holds the address of the database. With it, `src/main.ts` builds the stores on PostgreSQL. Without it, oneknock uses the stores in memory, as today. No password of the address stands in the repository, in an error, or in a line of the log.
- oneknock makes its tables at its start, from SQL files of the repository that have an order (for example `src/store/migrations/001-events.sql`), with a table that records which files ran. A second start runs no file twice, and two processes that start at the same moment do not break each other (an advisory lock around the run).
- Each stored row holds its team, and each read names the team. The first version has one team; its name is a constant of the process, not a value of a use case in the core.
- The store keeps what the store in memory keeps today: the events with the time of their arrival, whether an event got its knock and its result, and the steps of each event in the order of their arrival. The operations that must be one step in memory stay atomic in PostgreSQL (one statement or one transaction): `open`, `markKnocked` and `markResult`. So two checks of the time limit at the same moment still give one knock, and two calls with one result still give one message.
- The behaviour does not change. One set of tests, a function that takes a factory of stores, runs against the memory store and against the PostgreSQL store; the existing tests of `tests/store/memory.test.ts` move into it.
- The tests of the store start their own real PostgreSQL and stop it, with no change of a workflow file: the test starts a server from the binaries of PostgreSQL that the runner holds (`initdb` and `pg_ctl` in a temporary folder, on a free port), or a container with Docker when the binaries are not there. A test never skips because no PostgreSQL is there: when it can start none, it fails with a clear reason. So the job `tests` of a change request runs these tests against a real PostgreSQL, and no check passes because it left them out.
- The product test starts its own PostgreSQL and stops it, which answers the open point of the group #8: `product-test/run.ts` starts PostgreSQL as a container with Docker (the choice of the plan, open to the leader), gives the address to the process of the scenario that asks for it, and removes the container at the end, also after a failure. A scenario that does not need the database runs as before.
- A new scenario of the product test, `product-test/scenarios/29-restart-keeps-the-steps.json`, shows a restart: an event arrives, a step arrives, the process stops and starts again on the same database, and the knock of the time limit still comes, with the step of before. `product-test/run.ts` learns the one thing that this needs: a scenario can restart its process at a point of its steps.
- A database that is not reachable at the start ends the process with the exit code 1 and one error that holds no password.
- The documents: the row "Record store" of `docs/architecture.md` says what exists (the store, the setting, the migrations, the team column, the session binding, and the choice and its reason for the tests and the product test), and the two places that say the map of sessions lives in memory (the row "HTTP endpoint" and the row "Model", on the sum of the cost, stays as it is) are corrected. `docs/product.md` changes where it says what survives a restart.

## Out of scope

- The record of each judgement: the next work items of this group.
- The replay.
- The Docker Compose file of the installation: a later work item of this group.
- The hosted way with many teams: one team only, and no setting that names a team.
- The sum of the cost of the day and the recording channel stay as they are, in memory and in a file.
- Any change of `charter.toml`, `AGENTS.md`, `.github/**`, `package.json` or `pnpm-lock.yaml`: a person makes such a change in its own change request.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The memory store and the PostgreSQL store pass the same set of tests: open, close, forget, knock, result, steps in order, the open events, and the events that wait since a time.
   test: `tests/store/event-store.test.ts::the store knows an event by its identity and its start time`
2. The steps of an event come back in the order of their arrival, from each store.
   test: `tests/store/event-store.test.ts::the steps of an event come back in the order of their arrival`
3. Two checks of the time limit at the same moment give one knock on the PostgreSQL store.
   test: `tests/store/postgres.test.ts::two marks of a knock at the same moment give one true`
4. Two calls with one result give one message on the PostgreSQL store.
   test: `tests/store/postgres.test.ts::two calls with one result give one message`
5. The events, their marks and their steps are still there when a new store opens the same database.
   test: `tests/store/postgres.test.ts::a new store on the same database sees the events and the steps of before`
6. Each row holds its team, and a read of another team sees none of the rows of the first.
   test: `tests/store/postgres.test.ts::a read names the team and sees only its rows`
7. The tables are made at the start from the files in their order, and a second start runs no file again.
   test: `tests/store/postgres.test.ts::the migrations run in order and only once`
8. The session of an agent and its event are kept, replaced and removed, in memory and on PostgreSQL, and survive a new store on the same database.
   test: `tests/store/session-store.test.ts::a session keeps its event and loses it when the next prompt matches none`
9. The handler of `POST /claude-code` behaves as before with the memory store of sessions.
   test: `tests/http/claude-code.test.ts::a tool call of a matched session becomes a step of its event`
10. With `ONEKNOCK_DATABASE_URL` set, the setting holds the address; without it, the setting is empty and the stores are in memory.
    test: `tests/settings.test.ts::the address of the database is optional`
11. A database that is not reachable at the start ends the process with the exit code 1 and one error with no password.
    test: `tests/process.test.ts::a database that is not reachable ends the process with an error that holds no password`
12. The product test passes with the new scenario: the knock of the time limit comes after a restart, with the step of before.
    command: `node product-test/run.ts`
    Scenario: `product-test/scenarios/29-restart-keeps-the-steps.json`.
13. The runner of the product test starts PostgreSQL for a scenario that needs it, and removes it also after a failure.
    test: `tests/product-test/run.test.ts::a scenario that needs the database gets its address and the database is removed at the end`
14. The quality checks pass, and the core imports no `pg`.
    command: `pnpm typecheck && pnpm test`
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`

## Manual checks

None.
