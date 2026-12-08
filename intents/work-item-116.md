# Intent: the knowledge agent, a skill that writes the knowledge about the services of a team

Work item: #116. Approval: a person merges the change request that adds this file.

## Goal

An engineer of the team runs the knowledge agent in a coding agent, inside the repository of the team, and the knowledge agent writes the knowledge about the services of the team as Markdown files that the engineer reviews.

## In scope

- A new folder `skills/oneknock-knowledge/` with a file `SKILL.md`, next to `skills/oneknock-setup/`. Its front matter has a `name` (`oneknock-knowledge`) and a `description`. The skill is outside the core and has no code path: nothing under `src/` changes. An engineer copies the folder into `.claude/skills/` of the team repository, as for the setup agent.
- The skill tells the agent to read the repository of the team: the code, the configuration, the alert rules and the documents of the operation. It asks the engineer for the knowledge folder (the folder that the setting `knowledge` of the configuration names), and writes one file for each service into it, in the Open Knowledge Format, version 0.3. The facts about the format stand in the work item "The model reads the knowledge about the services of the team from Markdown files" of the group #9, and in the row "Knowledge store" of `docs/architecture.md`; the skill does not restate more of them than it needs.
- A file says what the service does, what it depends on, what its normal state looks like, how it fails, and what a person does then.
- Each statement names its source in the repository of the team (a path). The skill writes "not found" in place of a guess.
- Each file has a `type` that is not empty, and marks that an agent wrote it with the key `generated` of the format. The key `verified` is the review of the engineer: the skill never writes it. When a file that has a `verified` changes, the skill says to the engineer that the new text needs a new review.
- The folder gets an `index.md` with the version of the format (`okf_version: "0.3"`) and a link to each file. The names `index.md` and `log.md` are reserved by the format; the skill writes no knowledge into `log.md`.
- A second run reads the files that exist, changes the files whose sources changed, adds the files of new services, and keeps the others byte for byte, so the engineer reviews a small change.
- The skill applies nothing by itself and pushes nothing: it writes files into the working tree, and the engineer reviews them as a normal change. It writes no secret from the repository (a token, a password, a connection string) into a file.
- The example knowledge folder `tests/knowledge/example/`, which the tests of the model use, follows the rules that the skill gives: each file of it has a non-empty `type` and the key `generated`, and its `index.md` holds the version of the format. The change to the example keeps the tests that read it green.
- `README.md` gets a section "Write the knowledge with the knowledge agent": how an engineer copies the skill, runs it, reviews the files and adds `verified`. `docs/product.md` (the paragraph about the setup agent and the knowledge agent, and the line "It is not built yet") and the row "Knowledge agent" of `docs/architecture.md` (state `built`, with what exists: the skill and its folder, no code path) and the closing sentence of the row "Knowledge store" say what exists today.

## Out of scope

- What starts the knowledge agent again when the services of a team change (#18).
- How the files reach a hosted oneknock (#19).
- Knowledge that oneknock writes from its past judgements (#17).
- A change of `src/knowledge/folder.ts` or of its checks: oneknock reads no key of the front matter and checks no rule of the format.
- A check that a model writes true text: a skill works with a model, so that part is manual.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #11.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The skill has a name and a description in its front matter.
   test: `tests/knowledge-agent/skill.test.ts::the skill has a name and a description`
2. The skill tells the agent to write one file for each service in the Open Knowledge Format, version 0.3, with the five parts (what the service does, what it depends on, its normal state, how it fails, what a person does then), and to ask the engineer for the knowledge folder, to name the source of each statement and write "not found" in place of a guess.
   test: `tests/knowledge-agent/skill.test.ts::the skill asks for the five parts, the sources and not found`
3. The skill tells the agent to mark each file with `generated`, never to write `verified`, to write an `index.md` with the version of the format, to keep the files that are not out of date on a second run, and to apply nothing and push nothing.
   test: `tests/knowledge-agent/skill.test.ts::the skill marks generated, leaves verified to the engineer and keeps current files`
4. Each file of the example knowledge folder (except `index.md` and `log.md`) has a `type` that is not empty and the key `generated`, and the `index.md` of the example holds `okf_version: "0.3"`.
   test: `tests/knowledge-agent/example.test.ts::each file of the example follows the rules of the skill`
5. The example folder is still read by the source of the knowledge, with the same files.
   test: `tests/knowledge/folder.test.ts::the example folder gives its two concepts`
6. The skill is outside the core and holds no secret: nothing under `src/` names it, and the skill file holds no token pattern.
   test: `tests/knowledge-agent/skill.test.ts::the skill is outside the core and holds no secret`
7. The README and the documents say what exists: the README names `skills/oneknock-knowledge/`, `docs/product.md` no longer says that the knowledge agent is not built, and the row "Knowledge agent" of `docs/architecture.md` is `built` and names the skill file.
   test: `tests/knowledge-agent/documents.test.ts::the documents say that the knowledge agent exists and how to run it`
8. The behaviour of oneknock does not change: the product test keeps the answers of its scenarios, among them `26-knowledge-over-its-limit-knock.json`, which reads a knowledge folder.
   command: `node product-test/run.ts`
9. The contract checks pass, with the documents changed.
   command: `charter-check all charter.toml`

## Manual checks

10. The engineer who runs the lab runs the skill one time on the lab service, and reads the files: each statement is true and names a source that exists, a guess reads "not found", and a second run changes only what is out of date. who: the engineer who runs the lab. Not automatic: a skill works with a model, so its text is not the same in two runs, and only a person can judge whether a statement is true.
