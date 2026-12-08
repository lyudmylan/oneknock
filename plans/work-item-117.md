# Plan: one command starts the five parts of the lab (#117)

Intent: `intents/work-item-117.md`, checks 1 to 12.

## Steps

1. Add `lab/compose.yaml`: it includes `../compose.yaml` (oneknock and PostgreSQL, no copy) and adds the lab
   service (faultline, version and digest, restart `no`, no health check block), Prometheus and Alertmanager,
   each with a fixed version. Prometheus waits for the lab service with `service_healthy`.
2. Add `lab/prometheus.yml` (the lab service at `/metrics` on the port 8000 as target, Alertmanager as the
   alert destination) and `lab/alertmanager.yml` (two webhooks: oneknock with a bearer token read from a file,
   and the agent with its address read from a file). The start command of Alertmanager writes the two files from
   the settings `LAB_ALERT_TOKEN` and `LAB_AGENT_URL`, so no file holds a real token or address.
3. Add `lab/example.env` with each setting and a comment; no phone channel is set, so the recording channel runs.
4. Add `lab/check.ts` in the form of `deploy/check.ts`: its own project name and free ports, no agent, health
   and ready reads of the five parts, the lab service as an active Prometheus target, one urgent alert sent to
   Alertmanager that must give a message in the record of oneknock, and removal also after a failure.
5. Add the tests of checks 1 to 7.
6. Document the lab: a section of `README.md`, the lab row and paragraph of `docs/architecture.md`, and
   `docs/product.md`.
7. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- `lab/compose.yaml`, `lab/prometheus.yml`, `lab/alertmanager.yml`, `lab/example.env`, `lab/check.ts` (new)
- `tests/lab/files.test.ts`, `tests/lab/documents.test.ts` (new)
- `tsconfig.json`: `lab` joins `include`, so the typecheck reads `lab/check.ts`
- `README.md`: the section "Start the lab"
- `docs/architecture.md`: the row "oneknock lab" and the lab paragraph
- `docs/product.md`: the line about the lab
- `plans/work-item-117.md` (this file)

No file under `src/` changes, and no file of the closed list.

## Tests

- `tests/lab/files.test.ts`: the six tests of checks 1 to 6.
- `tests/lab/documents.test.ts`: the test of check 7.
- Checks 8 and 9 (`docker compose ... config --quiet`, `node lab/check.ts`) need Docker; a person ran checks 8, 9
  and 10 with Docker and corrected the command of check 8, which needs the settings file named in `ONEKNOCK_ENV_FILE`; the checks of the
  code host run them. The existing product test (check 10) runs unchanged.
