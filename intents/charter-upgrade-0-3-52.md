# Intent: this repo moves to Charter 0.3.52

Work item: #131. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.52.

## In scope

- Why: two change requests of runs stopped for a person with no fault that the person had to judge. On
  #124 the reviewer of the code was open at round 3 of 3 with one medium finding. The leader decided to
  answer, and the limit refused her start of the workflow `run`. A commit of a person on the branch of the
  run was the one way left, and after that commit the merge came to the leader. On #129 a run changed three
  lines of a test file. The reviewer of the code did not find the list of the test files to judge and gave
  no line `Test change:`, so the verdict gave the merge to a person. With the version 0.3.52, at the limit
  of review rounds, a start of the workflow `run` by a person, with the number of the change request, runs
  one more answer of the agent, and the verdict of such a change request says so in one line. The list of
  the diff files that the reviewer of the code reads in each round ends with the test files to judge.
- `charter.toml`: the version 0.3.52. The leader approved the line before the change. No other line of the
  contract changes, and the version needs no new field.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The six workflows, the two templates and the rules file `AGENTS.md`: the command `charter-update` names
  each workflow and each template as the same, and the rules file of 0.3.52 has the same text as the one
  of 0.3.50.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds and the secrets of the
  repo: they stay as they are.
- An answer that the factory starts at the limit: the factory starts none there, as before. Each answer at
  the limit needs a start by a person.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.52.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.52.
   command: `grep -q '^version = "0\.3\.52"$' charter.toml`
4. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.52`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no workflow, no template and no rules file.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main -- .github AGENTS.md intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main -- charter.toml | grep -c "^[+-][^+-]")" = 2'`

## Manual checks

7. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
8. On the first change request of a run with a reviewer open at the limit of review rounds, the record of
   the verdict holds one line that says that a person can start one more answer of the agent. After a start
   of the workflow `run` by the leader for that change request, an agent answers, and its commit is a
   commit of a run.
   who: the leader reads the record of that change request. Not automatic: the reviewer and the agent work
   with the model, and the workflows fetch the scripts of the version only after the merge of this change
   request.
9. On the first change request of a run that changes a test file that exists, the report of the reviewer of
   the code holds one line `Test change:` for that file.
   who: the leader reads the report on that change request. Not automatic: the reviewer works with the
   model.
