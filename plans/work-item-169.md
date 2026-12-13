# Plan: the tests remove the Docker volume of each container they start (#169)

Intent: `intents/work-item-169.md`, checks 1 to 6 (check 7 is manual).

## Steps

1. `tests/store/postgres-server.ts`: export `startWithDocker`, so a test reaches the Docker path while `initdb`
   and `pg_ctl` are on the machine. Define the removal before `docker run`, as `docker rm -f --volumes <name>`,
   with its error ignored. Put `docker run` inside the `try`, so a failed `docker run` removes the container by
   its name too, and the first error reaches the caller. `stop()` and a failed start (no port, no connection)
   use the same removal.
2. `product-test/run.ts` (`dockerDatabase`): the same. `stop()` is `docker rm -f --volumes <name>`, defined
   before `docker run`, and `docker run` is inside the `try` whose `catch` calls `stop()` and throws the first
   error. The runner keeps its `finally` that calls `stop()` of the database after a failed scenario.
3. `tests/fake-docker.ts`: a fake `docker`, a shell script in a temporary folder put first in `PATH`, that writes
   each call (each argument on its own line, an empty line after the call) to a file and answers by a mode:
   `start` (`docker run` prints an id, `docker port` prints `127.0.0.1:<port>`, other calls end with 0),
   `no-port` (`docker port` fails), `run-fails` (`docker run` fails with exit code 125). `remove()` puts back
   `PATH` and the variables of the fake.
4. Tests (below). For a stop after a good start, the store test starts a real PostgreSQL from the binaries
   with `startTestPostgres` before the fake is in `PATH`, adds the role `postgres` (the server trusts each
   password), and the fake `docker port` gives the port of that server, so `startWithDocker` connects. The
   product test needs no real server: `dockerDatabase` asks `docker exec pg_isready`, which the fake answers
   with 0, and the process of the scenario is a small server that writes the address of its database.
5. `docs/architecture.md`: the rows "Test of the product" and "Record store" say that the container is removed
   with its volume, and that a run removes nothing that it did not make.
6. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- Changed: `tests/store/postgres-server.ts`, `product-test/run.ts`
- Added: `tests/fake-docker.ts`
- Added test: `tests/store/postgres-server.test.ts`
- Changed test: `tests/product-test/run.test.ts`
- Changed: `docs/architecture.md`

## Tests

- `tests/store/postgres-server.test.ts`:
  - `the container of the tests is removed with its volume when the tests stop it` (check 1)
  - `the container of the tests is removed with its volume when the start of PostgreSQL fails` (check 2: the
    modes `no-port` and `run-fails`; the error of the start reaches the caller; the removal is the last call)
  - `the tests remove only the container that they started` (check 5: each `rm` names only the container of the
    run, and no call is `volume`, `system`, `container`, `image` or `network`, and none has `--filter`; the
    names `container`, `image`, `network` and `--filter` are stricter than check 5 of the intent; the test makes
    its own runs, so it holds when it runs alone)
- `tests/product-test/run.test.ts`:
  - `the container of a scenario is removed with its volume at the end of the scenario` (check 3: two scenarios
    with `database: true` and the default provider, one that passes and one that fails; each container is removed
    with its volume)
  - `the container of a scenario is removed with its volume when the start of PostgreSQL fails` (check 4)
  - `the product test removes only the container that it started` (check 5)
