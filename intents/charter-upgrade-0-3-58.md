# Intent: this repo moves to Charter 0.3.58

Work item: #155. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.58, and the workflows of the run and of the two reviewers have the text of
that version.

## In scope

- Why: the workflows of the factory name no model today, so each agent of the factory runs on the default
  model of the account. With the version 0.3.58 each role runs on a named model. With no value in the
  contract, the planner and the developer run on `claude-opus-5-5`, and the reviewer of intents and the
  reviewer of the code run on `claude-sonnet-5-5`. A reviewer reads its model from the contract of the
  main branch. The comment of a run names the models that it used.
- `charter.toml`: the version 0.3.58, from 0.3.57. The leader approved the line before the change. No
  other line of the contract changes: the defaults of the models hold, and the contract gets no line
  `models.*`.
- `.github/workflows/run.yml`, `.github/workflows/review-intents.yml` and
  `.github/workflows/review-code.yml`: the text that the command `charter-update` of the version writes.
  No person changes a line of a workflow by hand.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- A line `models.*` in the contract: a value is a later change of the contract that the leader approves.
- The three other workflows, the two templates and the rules file `AGENTS.md`: the command
  `charter-update` names each of them as the same, and the rules file of 0.3.58 has the same text as the
  one of 0.3.57.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds and the secrets of the
  repo: they stay as they are.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.58.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.58.
   command: `grep -q '^version = "0\.3\.58"$' charter.toml`
4. The update command finds nothing to change: each workflow and each template has the text of the
   version, so no line of a workflow comes from a hand.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no other workflow, no template and no rules file.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main...HEAD -- .github/workflows/tests.yml .github/workflows/verdict.yml .github/workflows/milestone.yml AGENTS.md intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes, and no line names a
   model.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main...HEAD -- charter.toml | grep -c "^[+-][^+-]")" = 2 && ! grep -q "^\[models\]" charter.toml'`

## Manual checks

7. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
8. On the first run of the factory after the merge, the comment of the run names `claude-opus-5-5` for the
   planner and the developer, and the log of each reviewer names `claude-sonnet-5-5`.
   who: the leader reads the comment and the logs. Not automatic: a change request runs the workflows of
   the main branch only after the merge of this change request.
