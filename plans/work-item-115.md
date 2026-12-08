# Plan: the setup agent writes the configuration of a team (#115)

Intent: `intents/work-item-115.md`, checks 1 to 9.

## Steps

1. Add the skill folder `skills/oneknock-setup/` with `SKILL.md`: front matter with a name and a description,
   the rules of the skill (three files, applies nothing, no token in a file, no push), the questions for the
   five values with defaults, the three files, the tokens through `create_token`, the test event with
   `send_test_event`, `read_judgement`, and the hand-over to the knowledge agent.
2. Add `skills/oneknock-setup/example-configuration.json`: the defaults of the on-call use case with a model
   and a channel, from which the skill copies.
3. Add the tests that read the skill, the example, the MCP server source and the README.
4. Document how an engineer gets and runs the skill in the README, the row of the setup agent in
   `docs/architecture.md`, and "Parts" in `docs/product.md`.
5. Add the test that Step 6 of the skill hands over to the knowledge agent and stops when it is absent, after Step 5 and before "The result".
6. Run `pnpm typecheck` and `pnpm test`.

## Files

- `skills/oneknock-setup/SKILL.md` (new)
- `skills/oneknock-setup/example-configuration.json` (new)
- `tests/setup-agent/skill.test.ts` (new)
- `tests/setup-agent/documents.test.ts` (new)
- `README.md`: a section for the setup agent
- `docs/architecture.md`: the row of the setup agent
- `docs/product.md`: "Parts"
- `plans/work-item-115.md` (this file)

No file under `src/` changes, and no file of the closed list.

## Tests

- `tests/setup-agent/skill.test.ts`: the skill hands over to the knowledge agent and stops when it is absent; the skill has a name, a description and asks for the values of the team;
  the example configuration passes the check of the configuration; each tool that the skill names exists in
  the MCP server; each hook that the skill names is a hook of the README; the skill applies nothing and keeps
  no token in a file; the lines for Alertmanager name the address and the place of the token.
- `tests/setup-agent/documents.test.ts`: the documents say how an engineer gets and runs the skill.
