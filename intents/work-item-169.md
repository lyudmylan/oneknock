# Intent: the tests remove the Docker volume of each container they start

Work item: #169. Approval: a person merges the change request that adds this file.

## Goal

After a run of the tests, no Docker volume of the run stays on the computer.

## In scope

- The image `postgres:16` declares a volume for its data, so Docker makes a volume without a name for each container. `docker rm -f` without `--volumes` leaves that volume behind, and the option `--rm` of `docker run` does not remove it when the container is removed with `docker rm -f`.
- `tests/store/postgres-server.ts` (the Docker path, `startWithDocker`): the container is removed with `docker rm -f --volumes <name>`, both in `stop()` and when the start of PostgreSQL fails (no port, or no connection after the tries).
- `product-test/run.ts` (`dockerDatabase`): the same. `stop()` and the removal after a failed start use `docker rm -f --volumes <name>`.
- A failed `docker run` in both files: Docker can make the container (and its volume) and then fail, for example when the port cannot be published. After a failed `docker run`, the code removes the container by its name with `--volumes`, ignores an error of that removal, and throws the first error.
- A failed test: the tests already call `stop()` of their PostgreSQL in `afterAll` or in `finally` (`tests/store/*.test.ts`, `tests/process.test.ts`, `tests/product-test/run.test.ts`), and the runner of the product test calls `stop()` of the database in a `finally`. This work item keeps that, so the removal with its volume also runs after a failed test or a failed scenario.
- Only what the run made: each removal names the container of the run by its name. No code runs `docker volume rm`, `docker volume prune`, `docker system prune`, or a removal by a filter.
- Tests with a fake `docker`: a small program in a temporary folder, put first in `PATH` for the test, that writes each call with its arguments to a file and answers as the test needs (a container that starts, a `docker port` that fails, a `docker run` that fails). The plan names how a test reaches the Docker path of `tests/store/postgres-server.ts` (for example, an export of `startWithDocker`) while the binaries `initdb` and `pg_ctl` are on the machine, and how the test of a stop after a good start gets a PostgreSQL that answers (for example, the fake `docker port` gives the port of a server that `startTestPostgres` started from the binaries).
- The check with the real Docker: the list of volumes (`docker volume ls -q`) before and after a run, with no new volume of the run. It needs Docker, so it is a manual check (check 7).
- The documents: in `docs/architecture.md`, the row "Test of the product" ("removes the container at the end, also after a failure") and the row "Record store" (the choice of the tests of the store with Docker) say that the container is removed with its volume, and that a run removes nothing that it did not make.

## Out of scope

- A cleanup of the volumes that older runs left. The engineer removes them by hand.
- The named volumes of the installation (`compose.yaml`) and of the lab (`lab/compose.yaml`), and `deploy/check.ts` and `lab/check.ts`.
- A process of the tests that is killed (SIGKILL) or a computer that stops before `stop()` runs: no code of the run is left to remove the container then.
- A change of the start of PostgreSQL from the binaries (`initdb` and `pg_ctl`); it makes no Docker volume.
- A change of the image, of its version, or of the settings of the server.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them: the fake `docker` is a file that a test writes at run time, and no package and no script of the package file is added.

## Acceptance checks

Checks 1 and 2 prove the removal with the volume in the tests of the store, after a stop and after a failed start. Checks 3 and 4 prove the same for the product test. Check 5 proves that a run removes only what it made. Check 6 proves that the product test and the gates still pass. Check 7 proves the goal with the real Docker.

## Automatic checks

1. After a good start with Docker, `stop()` of the PostgreSQL of the tests calls `docker rm -f --volumes` with the name of its container.
   test: `tests/store/postgres-server.test.ts::the container of the tests is removed with its volume when the tests stop it`
2. When the start of PostgreSQL with Docker fails, after `docker run` (no port) and in `docker run` itself, the container is removed by its name with `--volumes`, and the error of the start reaches the caller.
   test: `tests/store/postgres-server.test.ts::the container of the tests is removed with its volume when the start of PostgreSQL fails`
3. At the end of a scenario that needs a database, `stop()` of `dockerDatabase` calls `docker rm -f --volumes` with the name of its container.
   test: `tests/product-test/run.test.ts::the container of a scenario is removed with its volume at the end of the scenario`
4. When the start of the database of a scenario fails, after `docker run` (no port) and in `docker run` itself, the container is removed by its name with `--volumes`, and the error of the start reaches the caller.
   test: `tests/product-test/run.test.ts::the container of a scenario is removed with its volume when the start of PostgreSQL fails`
5. In the calls that the fake `docker` wrote for checks 1 to 4, each `rm` names only the container of the run, and no call is `volume` or `system`.
   test: `tests/store/postgres-server.test.ts::the tests remove only the container that they started`
   test: `tests/product-test/run.test.ts::the product test removes only the container that it started`
6. The product test passes; its scenario `29-restart-keeps-the-steps.json`, which needs a database, shows the change: the runner starts its container and removes it with its volume at the end. The tests, the quality gate and the contract checks pass.
   command: `node product-test/run.ts`
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

7. On a computer with Docker, the engineer writes the list `docker volume ls -q` to a file, runs `node product-test/run.ts`, and runs the tests of the store with Docker as their PostgreSQL (with no `initdb` and `pg_ctl` in `PATH`, `pnpm test tests/store`), once with all tests passing and once with one test made to fail; then the engineer writes the list again and compares: the second list holds no volume that the first one does not hold, and each volume of the first list is still there. who: the engineer of the leader. Not automatic: it needs a running Docker engine, which a run of an agent does not have.
