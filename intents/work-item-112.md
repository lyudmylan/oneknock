# Intent: one Docker Compose file installs oneknock with PostgreSQL

Work item: #112. Approval: a person merges the change request that adds this file.

## Goal

A team installs oneknock in its own environment with one Docker Compose file, which holds oneknock and PostgreSQL.

## In scope

- `Dockerfile` in the root of the repository: the image of oneknock. It names the version of Node in its base image
  (a major version that satisfies `engines` of the package file, 24 or higher, as an exact tag). It copies the package file
  and `pnpm-lock.yaml`, installs the packages of the lock file with no package for development
  (`pnpm install --frozen-lockfile --prod`), copies `src/` and `on-call/`, and starts oneknock with
  `node src/main.ts`. A `.dockerignore` keeps `node_modules`, `.git` and the env file out of the image. This work item
  changes no package file.
- `compose.yaml` in the root of the repository: two services, `oneknock` (built from the `Dockerfile`) and `postgres`
  (an image with an exact version tag, `postgres:16`). 
  - One command starts them, `docker compose up -d`, and one command stops them, `docker compose down`.
  - The settings of oneknock come from the file `.env` through `env_file`; the compose file holds no secret.
    The compose file sets `ONEKNOCK_HOST` to `0.0.0.0` inside the container, and `ONEKNOCK_DATABASE_URL` is built from
    the PostgreSQL settings of the env file with the host `postgres`.
  - The record file of the recording channel is in a volume of oneknock, so the container needs no other path.
  - The data of PostgreSQL is in a named volume, so it survives `docker compose down` and a new `up`.
  - `postgres` has a health check, and `oneknock` starts after it is healthy (`depends_on` with `condition: service_healthy`).
  - The port of oneknock is published on the loopback address of the host by default; the PostgreSQL port is not published.
- `example.env`: the example of the env file. It has this name, and not a name like `.env.*`, because the contract of this repo lets no run of an agent read a file with such a name, so a later run could not change the example. It names `ONEKNOCK_TOKENS`, `ONEKNOCK_RECORD_FILE`, the PostgreSQL user,
  database and password, and the port, each with a comment, and holds no real secret: the token and the password are
  marked `change-me` values that the README tells the team to replace. `.gitignore` names `.env`.
- The wait for the database: with `ONEKNOCK_DATABASE_URL` set, `src/main.ts` tries `connectPostgres` again for a limited
  time. The new setting `ONEKNOCK_DATABASE_WAIT_MS` (default 30000, read in `src/settings.ts` with the same checks as
  `ONEKNOCK_STOP_WAIT_MS`) is the limit. A pause between two tries is short (one second). After the limit the process ends
  with the exit code 1 and the existing error, which holds no part of the address. The wait is a function outside the core, in `src/store/`.
  With the value 0 there is one try only. The existing tests that start oneknock with an unreachable database set the value to 0 or a small one.
- `deploy/check.ts`: the check of the installation, run with `node deploy/check.ts`. It uses a temporary project name and a
  temporary env file with a token made at run time, runs `docker compose up -d --build --wait`, sends one valid event with
  `POST /events` and the header `Authorization: Bearer <token>`, reads the answer 200, then stops the two parts with `docker compose down -v`,
  also after a failure. It ends with exit code 0 when the event was accepted, and with a message otherwise.
  It checks the survival of the data too: after one event it runs `docker compose stop` and `start` for the two parts and reads that a repeat of the event
  gets no second message (the open event survived in PostgreSQL).
- `README.md`: a section "Install with Docker Compose": the steps (copy `example.env` to `.env`, change the token and the
  password, `docker compose up -d`, send an event, `docker compose down`), where the data lives (the volume), and what the
  installation does not do (no encrypted connection, no proxy, no published image).
- `docs/architecture.md`: the section "Where oneknock runs" or the table of parts names where the installation lives
  (`Dockerfile`, `compose.yaml`, `example.env`, `deploy/check.ts`) with the choices and reasons: the version of Node and of PostgreSQL are
  fixed in these files; the wait for the database is in the process and the health check is in the compose file, so each start order works.
- `docs/product.md`: the section "Parts" says that a team can install oneknock with one Docker Compose file.

## Out of scope

The three other parts of the lab: the lab service, Prometheus and Alertmanager (group #12). The hosted way. An encrypted
connection to oneknock, and a proxy in front of it. A published image in a registry. A script in the package file
(this work item changes no package file), and any change to `charter.toml`, `.github/**` or `intents/**`: the new check
is not added to the workflows.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The `Dockerfile` names an exact version of Node, installs with the lock file and with no package for development, and
   starts `node src/main.ts`.
   test: `tests/deploy/files.test.ts::the image names its version of Node and installs no package for development`
2. The compose file has the two services, each with a version tag (not `latest`), a named volume for the data of PostgreSQL, a health check
   of PostgreSQL, the start of oneknock after it is healthy, the env file for the settings, and no published port of PostgreSQL.
   test: `tests/deploy/files.test.ts::the compose file holds oneknock and PostgreSQL with their versions and a volume`
3. The example of the env file names each setting that the compose file reads, holds no real secret, and `.env` is in `.gitignore`.
   test: `tests/deploy/files.test.ts::the example of the env file holds every setting and no secret`
4. The settings read `ONEKNOCK_DATABASE_WAIT_MS` with the default 30000, and a value that is not a whole number gives an error that names the variable.
   test: `tests/settings.test.ts::the wait for the database has a default and a check`
5. The wait tries again while the database is not reachable and returns the pool when it starts within the limit.
   test: `tests/store/wait.test.ts::the wait gets a database that starts after the first try`
6. After the limit the wait fails with the error of `connectPostgres`, which holds no part of the address.
   test: `tests/store/wait.test.ts::the wait ends after its limit with an error that holds no address`
   With the limit 0 the wait makes one try only.
   test: `tests/store/wait.test.ts::the limit 0 gives one try only`
7. The process with an unreachable database and a small limit ends with the exit code 1.
   test: `tests/process.test.ts::oneknock ends after the wait when the database is not reachable`
8. The installation works: the check starts the two parts, sends one event with a token, reads 200, shows that the open event survives a stop and a start, and removes everything.
   command: `node deploy/check.ts`
9. The README has the section "Install with Docker Compose" with the steps, the place of the data and the limits of the installation;
   `docs/architecture.md` names `Dockerfile`, `compose.yaml`, `example.env` and `deploy/check.ts`; `docs/product.md` says in "Parts"
   that a team can install oneknock with one Docker Compose file. The text checks of the contract (`charter-check all charter.toml`) look only
   for forbidden text, so this test checks the content.
   test: `tests/deploy/files.test.ts::the README and the documents describe the installation`

The product test of the contract, `node product-test/run.ts`, must still pass. Its scenario `product-test/scenarios/01-urgent-event-knock.json`
shows that the process still judges and knocks after the change of the start.

## Manual checks

None.
