# Plan: the tests of the store pass with PostgreSQL in Docker (#177)

Intent: `intents/work-item-177.md`, checks 1 to 3 (check 4 is manual).

## Steps

1. `tests/store/postgres-server.test.ts`: add a small function, `ensureSuperuser(client, name)`, that looks in
   `pg_roles` for a role of that name and, only when none is there, runs `CREATE ROLE <name> SUPERUSER LOGIN`
   with the name quoted by `escapeIdentifier`. It never alters or drops a role that is there already.
2. `beforeAll` keeps the address of the database of the tests and calls `ensureSuperuser(admin, "postgres")`
   in place of the bare `CREATE ROLE postgres SUPERUSER LOGIN`. With the binaries the role is missing and is
   made; with the image `postgres:16` it is there and is kept.
3. A new test: the function on a role that is missing on both kinds of server, a name of its own run
   (`oneknock_role_<pid>_<time>`). The test checks that no such role is there, calls the function, checks in
   `pg_roles` that the role is a superuser with login, calls it a second time with no error, checks again, and
   drops the role in a `finally`. The role `postgres` of the image cannot be dropped, so the test does not use it.
4. The three tests of the file keep their names and their checks.
5. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- Changed test: `tests/store/postgres-server.test.ts`

No file under a declared code path changes, so `docs/product.md` and `docs/architecture.md` do not change.

## Tests

- `tests/store/postgres-server.test.ts`:
  - Added: `the role of the tests is made when it is missing and kept when it is there` (check 1)
  - Unchanged, they run after the new `beforeAll` (check 2):
    `the container of the tests is removed with its volume when the tests stop it`,
    `the container of the tests is removed with its volume when the start of PostgreSQL fails`,
    `the tests remove only the container that they started`
