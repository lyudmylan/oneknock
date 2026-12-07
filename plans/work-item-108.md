# Plan: the open events and their steps survive a restart (#108)

Intent: `intents/work-item-108.md`.

## Steps

1. `src/store/session.ts`: the interface `SessionStore` (bind, unbind, find) and `MemorySessionStore`. `src/http/claude-code.ts` takes a `SessionStore` in place of its `Map`; `src/http/endpoint.ts` takes an optional `sessions` option and gives it to the hooks.
2. `src/store/migrations/001-events.sql` and `002-sessions.sql`: the tables, each row with its `team`.
3. `src/store/postgres.ts`: `PostgresEventStore`, `PostgresSessionStore`, `migrate` (files in order, a table of the files that ran, an advisory lock), `connectPostgres` (a pool, the migrations, an error with no password). `open`, `markKnocked` and `markResult` are one statement or one transaction.
4. `src/settings.ts`: the optional `databaseUrl` from `ONEKNOCK_DATABASE_URL`. `src/main.ts`: with it, the stores on PostgreSQL, and an unreachable database ends the process with the exit code 1; the pool ends at the stop.
5. `tests/store/postgres-server.ts`: starts a real PostgreSQL (binaries `initdb` and `pg_ctl` in a temporary folder, else Docker, else a clear failure) and gives a new database for each call.
6. Tests: `tests/store/event-store.test.ts` (one set, two factories; the tests of `memory.test.ts` move into it), `tests/store/postgres.test.ts`, `tests/store/session-store.test.ts`, plus changes in `tests/settings.test.ts`, `tests/process.test.ts`, `tests/product-test/run.test.ts`.
7. `product-test/run.ts`: a scenario can have `database: true` (the runner starts PostgreSQL in a Docker container, gives `ONEKNOCK_DATABASE_URL`, removes the container also after a failure) and a step `{ "restart": true }`. The scenario `29-restart-keeps-the-steps.json`.
8. Documents: `docs/architecture.md` (rows "Record store", "HTTP endpoint", "Start of the process", "Test of the product"), `docs/product.md`.

## Files

Add: `src/store/session.ts`, `src/store/postgres.ts`, `src/store/migrations/*.sql`, `tests/store/postgres-server.ts`, `tests/store/event-store.test.ts`, `tests/store/postgres.test.ts`, `tests/store/session-store.test.ts`, `product-test/scenarios/29-restart-keeps-the-steps.json`.
Change: `src/http/claude-code.ts`, `src/http/endpoint.ts`, `src/settings.ts`, `src/main.ts`, `product-test/run.ts`, `tests/settings.test.ts`, `tests/process.test.ts`, `tests/product-test/run.test.ts`, `docs/architecture.md`, `docs/product.md`.
Remove: `tests/store/memory.test.ts` (moved into `event-store.test.ts`).

## Tests

The checks 1 to 14 of the intent, by the names that the intent gives.
