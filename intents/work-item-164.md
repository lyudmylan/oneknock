# Intent: the small points of the milestone are corrected or dropped with a reason

Work item: #164. Approval: a person merges the change request that adds this file.

## Goal

Each small point of this milestone is corrected or dropped with a reason.

## In scope

The five points of the list of the issue. Two come from change request #163 (the model of the lab, intent `intents/work-item-161.md`), and three from change request #167 (the agent of the lab, intent `intents/work-item-162.md`). One point names a gap in a file of the repository and is corrected; the four others ask a person to run a tool that a run of an agent does not have, or to edit a text that is not a file of the repository, and are dropped with the reasons below. The change request repeats each dropped point with its reason on one line of the form `Dropped finding: <reason>`, and says for the corrected point what changed, so a person can tick the list of the issue.

Corrected:

- #167, the refusals are single characters, and `|`, `&` and a new line are not refused by name, and no check tries a substitution. The correction:
  - `DISALLOWED_TOOLS` of `lab/agent.ts` gets a rule for a pipe (`Bash(*|*)`), a rule for `&` (`Bash(*&*)`, which also covers `&&` and a run in the background), and a rule for a new line in a command. The rules that are already there stay, in the same order, and the new ones come after them. The form of the rule for a new line (a new line character inside the pattern of the rule) is a choice of the plan with a reason; the plan says that only a run with the real Claude Code shows that Claude Code applies it (manual check 9).
  - A new test of `tests/lab/agent.test.ts` holds a list of commands that chain or hide a second command after the allowed reader: a pipe, `&&`, `&`, `||`, `;`, a new line, an output and an input redirect, `$(...)` and a backtick. With a small matcher of the test for the wildcard `*` of a rule (a `*` matches any text, a new line included), it shows that each command of the list matches at least one rule of `DISALLOWED_TOOLS`, and that the plain command of the reader, `node <reader> http://127.0.0.1:<port> /<path>`, matches an allowed rule and no refused rule. The matcher is a model of the rules in the test, not the matcher of Claude Code; the test says so in a comment.
  - The documents that list the refusals name the new ones: the row "Allowed tools" of the README section of the lab agent and the row "oneknock lab" of `docs/architecture.md`. The test `the documents say how to start the agent of the lab, its tools and its time limit` of `tests/lab/documents.test.ts` gets an assertion that both documents name the pipe, `&` and the new line among the refusals; it keeps its name and its other assertions.
  - `lab/agent.ts` is under a code path of the contract. `docs/product.md` names no refusal, so it does not change, and the change request holds the line `No document change: <reason>` with that reason, unless the plan finds a sentence of `docs/product.md` that the change makes stale.

Dropped, each with its reason:

- #163, check 9 needs Docker and was not run, and a person confirms that it passed before the merge: #163 is merged, so a confirmation "before the merge" can no longer happen in that change request. The check `node lab/check.ts` needs Docker, and the sandbox of a run has no Docker. The point becomes manual check 7 of this intent: an engineer with Docker runs `node lab/check.ts` on the branch of this change request, which holds the files of #163.
- #163, the merged Compose result of `lab/compose.yaml` and `lab/compose.oneknock.yaml` is read by no check: the merge follows the rules of Docker Compose for `include` and for a merge of services, and a model of those rules in a test of this repository would be a second, weaker copy of Compose that can pass where Compose fails. The tests `the lab gives its configuration to oneknock and the installation stays without it` and `the lab file uses the installation and does not copy it` of `tests/lab/files.test.ts` already read each of the two files. The reading of the merged result needs the Docker CLI, so it becomes manual check 7: `docker compose --env-file lab/example.env --file lab/compose.yaml config` shows the service `oneknock` with the mount of `lab/configuration.json`, read-only, and `ONEKNOCK_CONFIG_FILE` set to its path in the container.
- #167, the text of the change request still lists only `Bash(*>*)` among the refused patterns: the text of a change request lives on the code host and is not a file of the repository; a run with no network cannot edit it. The documents of the repository already list every refusal, and they will list the new ones (see the correction). The leader edits the text of #167, or leaves it as a record of that change request (manual check 8).
- #167, checks 13 and 14 and the flags `dontAsk`, `--setting-sources` and `--strict-mcp-config` have never run against a real Claude Code or Docker: a run of an agent has no Docker, no network and no account of Claude Code, and no automatic check of this repository starts the real Claude Code (intent `intents/work-item-162.md`, check 9). The point becomes manual check 9: one lab run with the real Claude Code and Docker.

## Out of scope

- A change of the allowed tools of a run, of the reader `lab/read-lab.ts`, of the permission mode, or of the flags `--setting-sources` and `--strict-mcp-config`.
- A test that starts the real Claude Code or Docker, or that calls the Claude API; and a matcher in `lab/agent.ts` that copies the matcher of Claude Code.
- A model of the merge rules of Docker Compose in a test, and a change of `lab/compose.yaml`, `lab/compose.oneknock.yaml`, the root `compose.yaml` or the `Dockerfile`.
- A change of the code of oneknock (`src/**`), of a lab scenario, or of a scenario of the product test.
- The text of change requests #163 and #167 on the code host, and the boxes of the issue: they are not files of the repository.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them: the new test uses Node and the test runner only, with no new package. No file `lab/.env` is written or read.

## Acceptance checks

Checks 1 to 3 prove the correction of the refusals and of the documents that list them. Checks 4 to 6 prove that the rest of the lab agent, the product test and the gates still pass. The manual checks prove what the dropped points ask and what only a run with the real tools shows.

## Automatic checks

1. Each command of the list (a pipe, `&&`, `&`, `||`, `;`, a new line, an output and an input redirect, `$(...)` and a backtick after the allowed reader) matches at least one refused rule of the run, and the plain command of the reader matches an allowed rule and no refused rule.
   test: `tests/lab/agent.test.ts::a command that chains or hides a second command matches a refused rule`
2. The arguments of a run still name exactly the allowed tools, the permission mode `dontAsk`, `--strict-mcp-config`, and the refused rules of `DISALLOWED_TOOLS`, now with the pipe, `&` and the new line.
   test: `tests/lab/agent.test.ts::the run allows only the tools that read the lab and no tool that changes a file or a service`
3. The README and the row "oneknock lab" of `docs/architecture.md` name the pipe, `&` and the new line among the refusals of a run, with the tools and the time limit of the agent.
   test: `tests/lab/documents.test.ts::the documents say how to start the agent of the lab, its tools and its time limit`
4. The other tests of the lab agent and of the lab files pass with no change of their names.
   command: `pnpm exec vitest run tests/lab`
5. The product test passes and keeps the answers of its scenarios. No scenario shows this change, because the code of oneknock does not change; the scenario `19-claude-code-run-gives-a-knock.json` still shows the path that a run of the lab agent takes.
   command: `node product-test/run.ts`
6. The quality gate and the contract checks pass.
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

7. On the branch of this change request, `docker compose --env-file lab/example.env --file lab/compose.yaml config` shows the service `oneknock` with `lab/configuration.json` mounted read-only and `ONEKNOCK_CONFIG_FILE` set to its path in the container, and `node lab/check.ts` passes: the five parts start and Alertmanager reaches oneknock. The engineer writes both results in the change request. who: the engineer who runs the lab. Not automatic: both need Docker, and the sandbox of a run has no Docker.
8. The change request has one line `Dropped finding: <reason>` for each of the four dropped points and says what changed for the corrected point; the leader reads them, edits the text of #167 or leaves it, and ticks the list of the issue. drafted by the agent, reviewed by an agent that is not the author, confirmed by the leader. Not automatic: the text of a change request and the boxes of the issue are not files of the repository.
9. One lab run with the real Claude Code and Docker: the engineer starts the lab and `node lab/agent.ts`, runs one scenario, and reads that Claude Code accepts the flags `--permission-mode dontAsk`, `--setting-sources project` and `--strict-mcp-config`, that the reader runs, and that a command that the engineer asks the run to try with a pipe, `&&`, a new line or a substitution after the reader is refused and not asked for. who: the engineer who runs the lab. Not automatic: it needs Docker, the Claude Code account of the engineer and a real model key, and it spends money.
