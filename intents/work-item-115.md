# Intent: the setup agent writes the configuration of a team

Work item: #115. Approval: a person merges the change request that adds this file.

## Goal

An engineer of the team runs the setup agent one time in a coding agent, inside the repository of the team; the setup agent writes the configuration that connects the detector and the agent of the team to oneknock, and the engineer reviews and applies it.

## In scope

- The setup agent is a skill: the folder `skills/oneknock-setup/` of this repository (outside `.claude/`, which a run with no person cannot change) with the file `skills/oneknock-setup/SKILL.md`. Its front matter has a `name` (`oneknock-setup`) and a `description`.
- The skill asks the engineer for the values that the team decides: the address of oneknock, the label (and its value) that marks an urgent alert, the time limit, the model and the channel. It names a default for each value, taken from `on-call/configuration.json` and the README.
- The skill writes three things as files of the repository of the team, and only these:
  1. the configuration file of oneknock, a copy of the defaults of the on-call use case with the values of the team;
  2. the lines for the configuration file of Alertmanager: a webhook receiver with the address of oneknock and the place of the token (a file or a variable of the environment, never the token);
  3. the four HTTP hooks (`UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`, `Stop`) for the settings of Claude Code, in the form of the README, with the token read from `ONEKNOCK_TOKEN`.
- The skill gets a token for each sender (`detector`, `agent`) with the tool `create_token`, sends a test event with `send_test_event` and reads its judgement with `read_judgement`, through the MCP server of oneknock. It shows each token one time to the engineer, as the tool gives it, and writes it into no file.
- The skill calls the knowledge agent the first time, as the last step. The knowledge agent itself is the next work item: the skill names it as a hand-over, and when it is not present the skill tells the engineer so and stops there.
- The skill applies nothing by itself. It writes no token into a file of a repository, it changes no running system, and it pushes nothing. Its result is a normal change that the engineer reviews.
- An example configuration file inside the skill folder (`skills/oneknock-setup/example-configuration.json`) that the skill copies from, so that it can be checked.
- Automatic checks: the example configuration passes the check of the configuration of oneknock; each tool that the skill names exists in the MCP server; each hook that the skill names is one of the hooks of the README.
- The documents say how an engineer gets and runs the skill: `README.md` (a section: copy the folder into `.claude/skills/` of the team repository, or name it to the coding agent, then run it with the token of the setting for the first call), `docs/architecture.md` (a row or a line for the setup agent: a skill outside the core, no code path) and `docs/product.md` (the setup agent in "Parts").
- No change to any code under `src/`, and none to a file of the closed list (`charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**` apart from this intent, `.github/**`, `.claude/**`, `package.json`, `pnpm-lock.yaml`). The tests use the test runner that exists.

## Out of scope

- A detector other than Alertmanager, and an agent that is not built on Claude Code.
- The installation of oneknock itself.
- The knowledge about the services: the knowledge agent, the next work item.
- A plugin package or a marketplace entry for the skill (they would need `.claude/**` or `package.json`).
- A scenario of the product test: the work item does not change the behaviour of oneknock, and the runner cannot run a skill.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The skill is a folder with a `SKILL.md` that has a `name` and a `description` in its front matter, and it asks for each of the five values (address, urgent label, time limit, model, channel).
   test: `tests/setup-agent/skill.test.ts::the skill has a name, a description and asks for the values of the team`
2. The example configuration in the skill passes the check of the configuration of oneknock.
   test: `tests/setup-agent/skill.test.ts::the example configuration passes the check of the configuration`
3. Each tool that the skill names exists in the MCP server, and the skill names `create_token`, `send_test_event` and `read_judgement`.
   test: `tests/setup-agent/skill.test.ts::each tool that the skill names exists in the MCP server`
4. Each hook that the skill names is one of the four hooks of the README, and the skill names all four.
   test: `tests/setup-agent/skill.test.ts::each hook that the skill names is a hook of the README`
5. The skill writes the three files, applies nothing, writes no token into a file, changes no running system and pushes nothing: the text of the skill says each of these, and its examples hold no literal token (only the variable `ONEKNOCK_TOKEN` or a placeholder).
   test: `tests/setup-agent/skill.test.ts::the skill applies nothing and keeps no token in a file`
6. The lines for Alertmanager in the skill form a valid receiver with a webhook URL at the address of the events of oneknock and the token read from a file or a variable.
   test: `tests/setup-agent/skill.test.ts::the lines for Alertmanager name the address and the place of the token`
7. The README, `docs/architecture.md` and `docs/product.md` say how an engineer gets and runs the skill. The text checks of the contract look only for forbidden text, so this test checks the content.
   test: `tests/setup-agent/documents.test.ts::the documents say how an engineer gets and runs the skill`
8. The skill ends with a step that hands over to the knowledge agent and says that, when the knowledge agent is not present, it tells the engineer and stops.
   test: `tests/setup-agent/skill.test.ts::the skill hands over to the knowledge agent and stops when it is absent`
9. The quality checks pass, the contract checks pass, and the product test still passes with its existing scenarios.
   command: `pnpm typecheck && pnpm test && node product-test/run.ts && charter-check all charter.toml`

## Manual checks

10. The engineer who runs the lab runs the skill one time in the lab, with a real coding agent, and reads its result: the three files, the token shown one time, the test event and its judgement, the hand-over to the knowledge agent, and that nothing was applied. who: the engineer who runs the lab. Not automatic: a skill works with a model, and its answers change from run to run.
