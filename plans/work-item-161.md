# Plan: in a lab run, a model judges each result of the agent (#161)

Intent: `intents/work-item-161.md`, checks 1 to 13.

## Steps

1. Add `lab/configuration.json`: the rule, the time limit, the tries of the channel and the format of Alertmanager
   of `on-call/configuration.json` with the same values, and two more settings, `model` of the kind `claude` and
   `costLimitPerDay`.
2. Write the instruction of the model in it. It says when a person is needed (users still get errors, slow answers
   or no answer at all, and the agent did not fix it or cannot show that it stopped; an unclear result counts as
   "needed"), when no person is needed (the service works for its users, or the alert is gone with no harm to users),
   and asks for one number from 0 to 1. It holds no word of a scenario: not the words of the scenario names or
   states, no path, no field of a body, no digit beyond "from 0 to 1", and no name of a seeded defect.
3. Add `lab/compose.oneknock.yaml`, an override of the service `oneknock` that only mounts `lab/configuration.json`
   read-only at `/etc/oneknock/configuration.json`. `lab/compose.yaml` includes the installation file and this
   override as one list of paths, so Compose merges them; the lab still names no service `oneknock` of its own and
   copies nothing. The root `compose.yaml` and the `Dockerfile` do not change.
4. In `lab/example.env`, add `ONEKNOCK_CONFIG_FILE=/etc/oneknock/configuration.json` and
   `ONEKNOCK_CLAUDE_API_KEY=change-me`, each with a comment: where the key comes from (an API key of an account of
   the Claude API, made in its console), that it is never committed, and that a lab run spends money up to the cost
   limit per day. The installation file passes both to oneknock through `env_file`.
5. In `lab/check.ts`, write the two settings into the env file of the check: the path of the lab configuration and
   a placeholder key that is no real key. The check then shows that the lab configuration reaches oneknock and passes
   its check at the start; it sends an alert and no result, so no model is called and nothing is spent.
6. Change the documents: the README section "Start the lab" (the steps for `lab/.env`, a subsection on the model of
   the lab), the row "oneknock lab" of `docs/architecture.md`, and the lab item of `docs/product.md`.
7. Run `pnpm typecheck`, `pnpm test`, `node product-test/run.ts` and, where Docker can pull the images,
   `node lab/check.ts`.

## The values open to the leader (check 12)

- Model: `claude-haiku-5-5`. Reason: the judgement is one number for one short text, the smallest current model
  is the cheapest and the fastest, and the lab is the place to measure whether it is good enough before a larger
  model is tried. Prices: 0.1 and 0.5 US dollars for one million input and output tokens, the values of the
  documents of the Claude API that the README already holds (state of 2026-11-03). The leader confirms them against
  the current price page before the merge; this run had no network to read it.
- Threshold: 0.5. Reason: the instruction asks for the probability that a person is needed, and the lab counts a
  false positive and a false negative with the same limit, zero; 0.5 is the point where "needed" is more likely than
  not, and it favours neither error before the lab has measured.
- Cost limit per day: 1 US dollar. Reason: one call holds the instruction (about 300 tokens), the result of the agent
  and the knowledge (a few thousand tokens at most) and an answer of at most 200 tokens, so about 0.001 US dollars;
  one lab run has four results (one per scenario), so 1 US dollar allows several hundred runs in a day and still
  stops a loop that runs away.
- Time limit of one call: 10000 ms, the value of the README example. A call that passes it gives a knock.

## Files

- New: `lab/configuration.json`, `lab/compose.oneknock.yaml`, `tests/lab/configuration.test.ts`,
  `plans/work-item-161.md`
- Changed: `lab/compose.yaml`, `lab/example.env`, `lab/check.ts`, `tests/lab/files.test.ts`,
  `tests/lab/documents.test.ts`, `README.md`, `docs/architecture.md`, `docs/product.md`

## Tests

- `tests/lab/configuration.test.ts`:
  - "the lab configuration selects a claude model with its prices, its threshold and a cost limit" (check 1): the
    file passes `parseConfiguration` with no key in the environment, the kind is `claude`, the model name is exact
    (`claude-<family>-<n>-<n>`, no `latest`), both prices, the instruction, the threshold from 0 to 1, the time limit
    and a cost limit above 0.
  - "the lab configuration differs from the default only by the model and the cost limit" (check 2).
  - "the instruction of the lab names no scenario" (check 3): no name, file name, state, path segment, body field or
    body value of any scenario of `lab/scenarios/`, no digit beyond "from 0 to 1", no D1 or D2.
- `tests/lab/files.test.ts`:
  - new "the example env file names the model key with a change-me value and the lab configuration" (check 4).
  - new "the lab gives its configuration to oneknock and the installation stays without it" (check 5).
  - "the lab file uses the installation and does not copy it" and "the lab file names the five parts with their
    versions" read the include as a list of paths; they keep their names and what they check.
- `tests/lab/documents.test.ts`: new "the documents name the model, the threshold and the cost limit of the lab with
  their reasons" (check 8).
- Checks 6 and 7 are existing tests and the product test; they do not change.
