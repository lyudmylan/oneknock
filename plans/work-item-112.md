# Plan: one Docker Compose file installs oneknock with PostgreSQL (#112)

Intent: `intents/work-item-112.md`, checks 1 to 9.

## Steps

1. Add the wait for the database: `src/store/wait.ts` holds `connectPostgresWithWait`, which tries `connectPostgres` again
   with a pause of one second until a limit. `src/settings.ts` reads `ONEKNOCK_DATABASE_WAIT_MS` (default 30000) with the
   checks of `ONEKNOCK_STOP_WAIT_MS`. `src/main.ts` calls the wait in place of `connectPostgres`.
2. Add the image: `Dockerfile` (exact Node tag, `pnpm install --frozen-lockfile --prod`, `node src/main.ts`, a `/data` folder
   owned by the user `node`) and `.dockerignore`.
3. Add `compose.yaml` (oneknock and `postgres:16`, health check, `depends_on` with `service_healthy`, two named volumes,
   loopback port, no PostgreSQL port) and `example.env` (no secret, `change-me` values).
4. Add `deploy/check.ts`, the check of the installation. Add `deploy` to the `include` of `tsconfig.json` so that
   `pnpm typecheck` covers it.
5. Write the README section, the row "Installation" and the new setting in `docs/architecture.md`, and the line of the
   installation in `docs/product.md`.
6. Set `ONEKNOCK_DATABASE_WAIT_MS=0` in the existing process test of an unreachable database.

## Files

- `src/store/wait.ts`, `src/settings.ts`, `src/main.ts`
- `Dockerfile`, `.dockerignore`, `compose.yaml`, `example.env`, `deploy/check.ts`, `tsconfig.json`
- `README.md`, `docs/architecture.md`, `docs/product.md`
- `tests/store/wait.test.ts`, `tests/settings.test.ts`, `tests/process.test.ts`, `tests/deploy/files.test.ts`

## Tests

- `tests/deploy/files.test.ts`: the image, the compose file, the example of the env file (checks 1 to 3); the README and the documents describe the installation (check 9).
- `tests/settings.test.ts`: the wait for the database has a default and a check (check 4); the defaults test holds the new field.
- `tests/store/wait.test.ts`: the wait gets a database that starts after the first try; it ends after its limit with an error
  that holds no address; the limit 0 gives one try (checks 5, 6).
- `tests/process.test.ts`: oneknock ends after the wait when the database is not reachable (check 7); the existing test
  of an unreachable database sets the limit to 0.
- `node deploy/check.ts` (check 8) needs Docker.
- A person gave the example of the env file the name `example.env` and corrected it (the setting
  `ONEKNOCK_RECORD_FILE`, a comment line before each setting, the rule of the password), because no run
  reads a file with a name like `.env.*`. The same person ran `node deploy/check.ts`.
