# Intent: one command starts the five parts of the lab

Work item: #117. Approval: a person merges the change request that adds this file.

## Goal

One Docker Compose file names the five parts of the lab and their versions, and one command starts them: oneknock, PostgreSQL, the lab service, Prometheus and Alertmanager.

## In scope

- One Docker Compose file for the lab, `lab/compose.yaml`, with the settings and the configuration files of Prometheus and Alertmanager next to it under `lab/`. It uses the two parts of the installation (`compose.yaml` at the root: oneknock and PostgreSQL) without a second copy of them, and adds the lab service, Prometheus and Alertmanager. Each of the five parts has a fixed version; no part uses the tag `latest`.
- The lab service is faultline (decision of the leader in #97). Its image is `ghcr.io/lyudmylan/faultline:0.2.0` with the digest `sha256:13ef2f3cb3446768610e3d2f517b0621bb8960e13443f9d4a49aabd521c8a58e`; the file names the version and the digest. The image needs no login. It listens on the port 8000; `GET /health` is its ready signal, and the image carries a Docker health check on it, so the file adds no health check block for it and other parts wait with `condition: service_healthy`. The restart policy of the lab service is `no`: full downtime stops the container, and it stays down until a start from outside. The file holds no source of requests: the scenario command sends them (#119).
- Prometheus reads the measurements of the lab service at `/metrics` on the port 8000, with the lab service as a scrape target.
- Alertmanager sends each alert to two destinations: oneknock (the endpoint of the Alertmanager format, with a token from the settings) and the agent that investigates. The agent runs outside the file; its address is a setting with an example in the example env file of the lab. The configuration holds no real token and no real address.
- In the lab the recording channel takes the place of the phone: the lab sets no phone channel, and the messages go to the record file.
- Each part can stop alone (`docker compose ... stop <part>`), and one command stops all of them (`docker compose ... down`).
- A check of the lab, `lab/check.ts`, in the form of `deploy/check.ts`: it starts the five parts with no agent (the address of the agent points to nothing), reads that each part is ready (the health of oneknock, PostgreSQL and the lab service; the ready endpoints of Prometheus and Alertmanager; Prometheus has the lab service as an active target), and reads that Alertmanager can reach oneknock. It uses a project name of its own and free ports, and removes everything also after a failure. It needs Docker.
- The documents say how to start the lab and what each part does: a section of `README.md`, and the lab paragraph and the lab rows of `docs/architecture.md` (state, files, and the work item). `docs/product.md` changes too, because `lab/**` is a declared code path.

## Out of scope

- The agent that investigates: it is a separate product and runs with the login of the engineer who runs it.
- The alert rules of Prometheus and the scenarios: the next two work items (#118, #119).
- A phone in the lab.
- A change of `src/`: the lab is configuration and a check.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them, so the check has no script in `package.json`: it runs as `node lab/check.ts`.

Part of the group #12.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The lab file names the five parts, each with a version, the lab service with the version and the digest, and no part uses `latest`.
   test: `tests/lab/files.test.ts::the lab file names the five parts with their versions`
2. The lab service has the restart policy `no`, no health check block, no source of requests, and the other parts wait for it with `service_healthy`.
   test: `tests/lab/files.test.ts::the lab service stays down after a stop and holds no source of requests`
3. The lab file uses the installation file for oneknock and PostgreSQL and holds no second copy of them.
   test: `tests/lab/files.test.ts::the lab file uses the installation and does not copy it`
4. Prometheus has the lab service at `/metrics` on the port 8000 as its target.
   test: `tests/lab/files.test.ts::prometheus reads the measurements of the lab service`
5. Alertmanager has two destinations, oneknock with a token and the agent with an address that is a setting, and the files hold no real token.
   test: `tests/lab/files.test.ts::alertmanager sends each alert to oneknock and to the agent`
6. The lab sets the recording channel and no phone channel.
   test: `tests/lab/files.test.ts::the lab uses the recording channel and no phone`
7. The README and the documents say how to start the lab and what each part does.
   test: `tests/lab/documents.test.ts::the documents describe how to start the lab and what each part does`
8. The compose file of the lab is valid and resolves to five services (needs Docker; the same file gives the config with the settings of the example env file).
   command: `sh -c 'ONEKNOCK_ENV_FILE=lab/example.env docker compose --env-file lab/example.env --file lab/compose.yaml config --quiet'`
   (The installation file reads the settings file that `ONEKNOCK_ENV_FILE` names; a clean copy of the repository has no `lab/.env`, so the command names the example file.)
9. The lab starts with no agent, each part is ready, and Alertmanager reaches oneknock; the check removes everything.
   command: `node lab/check.ts`
10. The behaviour of oneknock does not change: the product test keeps the answers of its scenarios.
    command: `node product-test/run.ts`
11. The contract checks pass, with the documents changed.
    command: `charter-check all charter.toml`

## Manual checks

12. The engineer who runs the lab starts the lab with one command, stops one part (for example Prometheus), reads that the other four run, and stops all with one command. who: the engineer who runs the lab. Not automatic: the check of the lab starts and stops the whole lab; a stop of one part and the view of a person on a real computer are not in its scope.
