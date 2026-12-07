# Intent: this repo moves to Charter 0.3.50

Work item: #126. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.50.

## In scope

- Why: two change requests of runs stopped for a person with no fault in the code. On #121 the run removed
  a test file as its work item asked, and its checks stood in another test file; the verdict gave the merge
  to a person. On #124 an answer changed one file that the plan did not name, and the finding for it used
  the last review round. With the version 0.3.50 the reviewer of the code judges a removed test file, and
  the verdict merges such a change when the checks of the removed file moved to another test file of the
  same change request. The brief of a run says that a changed file that the plan does not name goes into
  the plan.
- `charter.toml`: the version 0.3.50. The leader approved the line before the change. No other line of the
  contract changes, and the version needs no new field.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The six workflows, the two templates and the rules file `AGENTS.md`: the command `charter-update` names
  each workflow and each template as the same, and the rules file of 0.3.50 has the same text as the one
  of 0.3.48.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds and the secrets of the
  repo: they stay as they are.
- A start of an answer by a person at the limit of review rounds: the version does not hold it.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.50.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.50.
   command: `grep -q '^version = "0\.3\.50"$' charter.toml`
4. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.50`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no workflow, no template and no rules file.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main -- .github AGENTS.md intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main -- charter.toml | grep -c "^[+-][^+-]")" = 2'`

## Manual checks

7. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
8. On the first change request of a run that removes a test file whose checks moved to another test file
   of that change request, the report of the reviewer of the code holds the line
   `Test change: <path>: removed, its checks moved to <path>`, and the verdict merges.
   who: the leader reads the record of that change request. Not automatic: the reviewer works with the
   model, and the workflows fetch the scripts of the version only after the merge of this change request.
9. On the first run where an agent changes a file that its plan does not name, the plan of that change
   request names the file.
   who: the leader reads the plan of that change request. Not automatic: the agent works with the model.
