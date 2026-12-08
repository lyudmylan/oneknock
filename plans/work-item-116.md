# Plan: the knowledge agent writes the knowledge about the services of a team (#116)

Intent: `intents/work-item-116.md`, checks 1 to 9.

## Steps

1. Add the skill `skills/oneknock-knowledge/SKILL.md`: front matter with a name and a description; the rules
   (write only into the knowledge folder, apply nothing, push nothing, no secret, no `verified`); the question
   for the knowledge folder; what to read; one file for each service with five parts; a source for each
   statement and "not found" for a guess; the keys `type` and `generated`; `index.md` with `okf_version: "0.3"`;
   the second run (keep current files byte for byte, warn when a file with `verified` changes).
2. Change the example folder `tests/knowledge/example/`: add `generated` to each file. The files stay small
   and keep their paths, so the tests of the folder source stay green.
3. Add the tests that read the skill, the example and the documents.
4. Document the skill in `README.md`, `docs/product.md` and the rows "Knowledge agent" and "Knowledge store" of
   `docs/architecture.md`.
5. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.

## Files

- `skills/oneknock-knowledge/SKILL.md` (new)
- `tests/knowledge/example/index.md`, `payments-api.md`, `databases/orders-db.md`: the key `generated`
- `tests/knowledge-agent/skill.test.ts` (new)
- `tests/knowledge-agent/example.test.ts` (new)
- `tests/knowledge-agent/documents.test.ts` (new)
- `README.md`: a section for the knowledge agent
- `docs/product.md`: the paragraph about the agents and the line about the knowledge agent
- `docs/architecture.md`: the rows "Knowledge agent" and "Knowledge store"
- `plans/work-item-116.md` (this file)

No file under `src/` changes, and no file of the closed list.

## Tests

- `tests/knowledge-agent/skill.test.ts`: the three tests of checks 1, 2, 3 and the test of check 6.
- `tests/knowledge-agent/example.test.ts`: each file of the example follows the rules of the skill.
- `tests/knowledge-agent/documents.test.ts`: the documents say that the knowledge agent exists and how to run it.
- Existing `tests/knowledge/folder.test.ts` (check 5) and the product test (check 8) run unchanged.
