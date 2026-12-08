# Intent: the default alert rules of the on-call use case raise an alert for each defect of the lab service

Work item: #118. Approval: a person merges the change request that adds this file.

## Goal

The on-call use case holds default alert rules for Prometheus; in the lab they raise an alert for each seeded defect of the lab service, and a team uses them as a template for its own rules.

## In scope

- One file of alert rules, `on-call/alert-rules.yml`, in the format of Prometheus. The rules are general: no rule names a row of the lab service (no `path="/products/{product_id}"`, no exception type). Four rules:
  - a share of answers with a status from 500 to 599: the rate of `http_requests_total{status=~"5.."}` divided by the rate of all `http_requests_total`, summed over `path`, with the paths `/metrics` and `/health` left out of both sides;
  - a rate of exceptions that no code handled: the rate of `http_exceptions_total`, above zero;
  - a mean answer time: the rate of `http_request_duration_seconds_sum` divided by the rate of `http_request_duration_seconds_count` (no percentile, the measurement has none), with `/metrics` and `/health` left out;
  - a target that Prometheus cannot read: `up == 0`, with the label `severity` with the value `critical`, so oneknock knocks at once. The other rules carry a `severity` value below `critical`.
- Together the rules fire for the seeded defect D1, the seeded defect D2, chaos mode (the status rule, summed over `path`, because chaos counts raw paths and raises no exception), a slow answer, and full downtime. The healthy state fires no rule.
- A fault that changes no measurement gets no rule: CPU burn, a hang, and held memory (only a peak in `process_max_rss_bytes`). The file and the documents say so, and say that such a fault is a danger that no alert rule covers (#21).
- One file of rule tests, `on-call/alert-rules.test.yml`, in the format of the rule tests of Prometheus (`promtool test rules`). Each rule has a test that it fires for the measurements of its defect, and a test that it does not fire for the measurements of the healthy state (with the series of `/metrics` and `/health` included, to show they are left out).
- The Prometheus of the lab loads the file: `lab/prometheus.yml` gets `rule_files`, and `lab/compose.yaml` mounts the file read-only into the container of Prometheus. `lab/check.ts` also reads that Prometheus has loaded the rule group (the rules API of Prometheus).
- `README.md`, `docs/architecture.md` (the row "oneknock lab" and the row for the on-call use case or its paragraph) and `docs/product.md` say: the default rules work only where the services of a team report measurements under the names that the rules use (`http_requests_total` with `status` and `path`, `http_exceptions_total`, `http_request_duration_seconds_sum` and `_count`, `up`); a team copies `on-call/alert-rules.yml`, replaces the expressions and the names with its own, and adds the file to `rule_files`. They also say which faults get no rule.
- A test in `tests/on-call/` checks the file and the documents; the rule tests run with `promtool` from the image `prom/prometheus:v3.5.0` of the lab, the same version.

## Out of scope

- Rules for the services of a real team.
- A danger that no alert rule covers: the judgement during the run of the agent (#21).
- The scenarios with their known answers, and the source of requests of the lab: the next work item.
- A change of the core of oneknock, of the configuration file, or of the event format.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #12.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The file of rules is in `on-call/`, is valid YAML with a rule group, holds a rule on the status 5xx, a rule on exceptions, a rule on the mean answer time and a rule on `up == 0`, and no rule names a row of the lab service; the rule on `up` has `severity` `critical` and the other rules do not.
   test: `tests/on-call/alert-rules.test.ts::the file of rules holds the four general rules and the rule for a target that cannot be read is critical`
2. The expression of each rule leaves out `/metrics` and `/health` where it uses a rate of requests, and the rule on the mean time uses `_sum` and `_count` with no quantile.
   test: `tests/on-call/alert-rules.test.ts::the rules on requests leave out the paths of the reads and of the health check`
3. Each rule fires for the measurements of its defect (D1, D2, chaos mode, a slow answer, full downtime), and none fires for the healthy state.
   command: `docker run --rm --entrypoint promtool -v "$PWD/on-call:/rules:ro" prom/prometheus:v3.5.0 test rules /rules/alert-rules.test.yml`
4. The file of rule tests holds, for each rule, a case that fires and a case of the healthy state that does not.
   test: `tests/on-call/alert-rules.test.ts::each rule has a test that fires and a test of the healthy state that does not fire`
5. The Prometheus of the lab loads the file: its configuration names the file, the compose file mounts it, and the check of the lab reads the loaded group.
   test: `tests/lab/files.test.ts::prometheus of the lab loads the default alert rules`
6. The file of rules passes the syntax check of Prometheus.
   command: `docker run --rm --entrypoint promtool -v "$PWD/on-call:/rules:ro" prom/prometheus:v3.5.0 check rules /rules/alert-rules.yml`
7. The documents say that the rules work only for the names that they use, how a team replaces them, and that CPU burn, a hang and held memory get no rule (#21).
   test: `tests/on-call/alert-rules.test.ts::the documents say when the default rules work and which faults they do not cover`
8. The alert of full downtime has `severity` `critical`, and the default configuration of the on-call use case takes `severity` with the value `critical` as urgent; the link between the rule and the knock is these two labels. The scenario `09-alertmanager-group.json` of the product test shows an alert with `severity` `critical` at work, and its known answer stays.
   test: `tests/on-call/defaults.test.ts::the folder of the on-call use case holds the default configuration file`
   command: `node product-test/run.ts`
9. The quality gate and the contract checks pass, with the documents changed.
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

None.
