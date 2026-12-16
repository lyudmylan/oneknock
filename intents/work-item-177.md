# Intent: the tests of the store pass with PostgreSQL in Docker

Work item: #177. Approval: a person merges the change request that adds this file.

## Goal

The tests pass on a computer that has PostgreSQL only in Docker: `pnpm test` passes on a computer with no PostgreSQL binaries and with Docker, as it passes on a computer with the binaries `initdb` and `pg_ctl`.

## In scope

- The fault: `startTestPostgres()` starts a server from the binaries with the user `oneknock` when the computer has them, else the image `postgres:16` with Docker, with the user `postgres`. In its `beforeAll`, `tests/store/postgres-server.test.ts` runs `CREATE ROLE postgres SUPERUSER LOGIN`. With the image, the role `postgres` exists already, so the file fails at its start (`role "postgres" already exists`) and its three tests do not run.
- `tests/store/postgres-server.test.ts`: the step of `beforeAll` that makes the role becomes a small function of the test file that makes a superuser role with login only when no role of that name exists (for example, a look in `pg_roles` first, or a `DO` block with `IF NOT EXISTS`). `beforeAll` calls it for the role `postgres`. It does not change, drop or alter a role that is there already: in the image, `postgres` is already a superuser with login.
- A new test in the same file shows both cases on the server of the tests: the function makes a role that is missing, and a second call for the same role, now present, ends with no error and leaves the role a superuser with login. The plan names how the test gets a role that is missing on both kinds of server (for example, the function takes the name of the role, and the test uses a name of its own run, which it drops at its end; the role `postgres` of the image cannot be dropped).
- The three tests of the file that are there already keep their names and what they check.
- The fix stays in the tests. The code of the product (`src/**`) does not change, and no file under a declared code path of the contract changes, so `docs/product.md` and `docs/architecture.md` do not change.

## Out of scope

- A change of `tests/store/postgres-server.ts`, the way the tests start PostgreSQL, and of `tests/fake-docker.ts`.
- Other ways to run containers than Docker (Podman and others).
- A change of the other tests of the store, of the product test, or of the code of the product.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

## Acceptance checks

Check 1 proves that the step that makes the role works when the role is missing and when it is there. Check 2 proves that the three tests of the file still run and pass on the server of the binaries. Check 3 proves that the product and the gates are unchanged. Check 4 proves the goal on a computer with PostgreSQL only in Docker.

## Automatic checks

1. The function of the test file that makes a superuser role with login makes the role when it is missing; a second call for the same role, now present, ends with no error, and the role is still a superuser with login.
   test: `tests/store/postgres-server.test.ts::the role of the tests is made when it is missing and kept when it is there`
2. The file starts with its `beforeAll`, and its three tests run and pass.
   test: `tests/store/postgres-server.test.ts::the container of the tests is removed with its volume when the tests stop it`
   test: `tests/store/postgres-server.test.ts::the container of the tests is removed with its volume when the start of PostgreSQL fails`
   test: `tests/store/postgres-server.test.ts::the tests remove only the container that they started`
3. The behaviour of the product does not change, so no scenario of the product test shows this change; the product test passes and keeps the answers of all its scenarios. The tests, the quality gate and the contract checks pass.
   command: `node product-test/run.ts`
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

4. On a computer with Docker and with no `initdb` and `pg_ctl` in `PATH`, the engineer runs `pnpm test`: it passes, and the output shows the four tests of `tests/store/postgres-server.test.ts` passed, with no error `role "postgres" already exists`. who: the engineer of the leader. Not automatic: it needs a running Docker engine and the image `postgres:16`, which a run of an agent does not have; on the code host the binaries are there, so the check `tests` takes the other path.
