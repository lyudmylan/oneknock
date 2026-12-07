# Intent: this repo moves to Charter 0.3.53

Work item: #139. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.53.

## In scope

- Why: one change request of a run stopped for a person with no open finding. On #137 the planner of an
  answer wrote a line `Dropped finding:` for a finding, with the reason that the code side adds the missing
  test, and the developer of the same answer added the test. The reviewer of the code said that the finding
  is closed, and it still counted the reason of the line as not accepted. That count gave the merge to a
  person. With the version 0.3.53 the reviewer of the code judges each line of a dropped finding against
  the head commit, and a line whose finding a later answer corrected counts as accepted. The planner of an
  answer writes no line `Dropped finding:` for a finding that a change of the plan, the code, or the tests
  corrects.
- `charter.toml`: the version 0.3.53. The leader approved the line before the change. No other line of the
  contract changes, and the version needs no new field.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The six workflows, the two templates and the rules file `AGENTS.md`: the command `charter-update` names
  each workflow and each template as the same, and the rules file of 0.3.53 has the same text as the one
  of 0.3.52.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds and the secrets of the
  repo: they stay as they are.
- What the verdict does with the count of the reviewer: a line of a dropped finding whose finding is open
  and whose reason the reviewer does not accept gives the merge to a person, as before.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.53.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.53.
   command: `grep -q '^version = "0\.3\.53"$' charter.toml`
4. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.53`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no workflow, no template and no rules file.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main -- .github AGENTS.md intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main -- charter.toml | grep -c "^[+-][^+-]")" = 2'`

## Manual checks

7. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
8. On the first change request of a run whose text holds a line `Dropped finding: by the agent of a run:`
   for a finding that a later commit corrected, the report of the reviewer of the code counts the line as
   accepted.
   who: the leader reads the report on that change request. Not automatic: the reviewer works with the
   model, and the workflows fetch the scripts of the version only after the merge of this change request.
9. On the first answer of a run to a finding that a change of the plan, the code, or the tests corrects,
   the text of the change request holds no line `Dropped finding:` of the planner for that finding.
   who: the leader reads the text of that change request. Not automatic: the agent works with the model.
