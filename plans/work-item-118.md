# Plan: default alert rules of the on-call use case (#118)

Intent: `intents/work-item-118.md`, checks 1 to 9.

## Steps

1. Write `on-call/alert-rules.yml`: one group, four general rules (status 5xx share, unhandled exceptions, mean answer time, `up == 0` with `severity` `critical`), with `/metrics` and `/health` left out of the rates of requests.
2. Write `on-call/alert-rules.test.yml`: a firing case for D1, D2, chaos mode, a slow answer and full downtime, and a healthy case with the series of the reads and the health check.
3. Wire the lab: `rule_files` in `lab/prometheus.yml`, a read-only mount in `lab/compose.yaml`, and a read of the loaded group in `lab/check.ts`.
4. Update `README.md`, `docs/architecture.md` and `docs/product.md`: the names the rules need, how a team replaces them, the faults with no rule.
5. Add the tests. Run `pnpm typecheck` and `pnpm test`.

## Files

- `on-call/alert-rules.yml`, `on-call/alert-rules.test.yml` (new)
- `lab/prometheus.yml`, `lab/compose.yaml`, `lab/check.ts`
- `README.md`, `docs/architecture.md`, `docs/product.md`
- `tests/on-call/alert-rules.test.ts` (new), `tests/lab/files.test.ts`

## Tests

- `tests/on-call/alert-rules.test.ts`: the four rules and the critical `up` rule; the exclusion of the two paths; the firing and healthy case of each rule; the documents.
- `tests/lab/files.test.ts`: `prometheus of the lab loads the default alert rules`.
- `promtool test rules` and `promtool check rules` (checks 3 and 6) need Docker, which this machine cannot reach; the code host runs them.
