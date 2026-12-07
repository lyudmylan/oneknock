# Intent: this repo moves to Charter 0.3.54

Work item: #142. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.54.

## In scope

- Why: two change requests of runs stopped for a person with no open finding of a reviewer. On #137 the
  planner of an answer wrote a line `Dropped finding:` for a finding, and the developer of the same answer
  corrected the finding. The reviewer of the code said that the finding is closed, and it still counted the
  reason of the line as not accepted. That count gave the merge to a person. On #138 the reviewer of
  intents posted no report on the head commit, two times: its line for question 3 held no answer word, and
  the report was not complete. The reviewer had copied the line from the answers of code. No run started
  after that, and the series of the milestone stood still.
- What the two versions change. 0.3.53: the reviewer of the code judges each line of a dropped finding
  against the head commit, and a line whose finding a later answer corrected counts as accepted; the
  planner of an answer writes no line `Dropped finding:` for a finding that a change of the plan, the
  code, or the tests corrects. 0.3.54: in the answers of code, a line on question 3 that is no answer
  starts with `- Code found no fault for Q3:` or `- Code gives no answer for Q3:`, and the reviewer of
  intents writes its own line with an answer word; the log of a report that is not posted names the line
  that holds no answer word.
- `charter.toml`: the version 0.3.54, from 0.3.52. The leader approved the line before the change. No
  other line of the contract changes, and the versions need no new field.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.
- This work item takes the place of #139, the move to 0.3.53, which is closed with no merge.

## Out of scope

- The six workflows, the two templates and the rules file `AGENTS.md`: the command `charter-update` names
  each workflow and each template as the same, and the rules file of 0.3.54 has the same text as the one
  of 0.3.52.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds and the secrets of the
  repo: they stay as they are.
- A second try of the reviewer of intents in the same run: the version does not hold it. A run of the
  reviewer that posts no report still fails and still needs a second run by a person.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.54.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.54.
   command: `grep -q '^version = "0\.3\.54"$' charter.toml`
4. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.54`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no workflow, no template and no rules file.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main...HEAD -- .github AGENTS.md intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main...HEAD -- charter.toml | grep -c "^[+-][^+-]")" = 2'`

## Manual checks

7. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
8. On the first change request of a run whose text holds a line `Dropped finding: by the agent of a run:`
   for a finding that a later commit corrected, the report of the reviewer of the code counts the line as
   accepted.
   who: the leader reads the report on that change request. Not automatic: the reviewer works with the
   model, and the workflows fetch the scripts of the version only after the merge of this change request.
9. On the first ten change requests of runs after the merge, each run of the workflow `review-intents`
   posts a report, and each line of question 3 of a report holds an answer word.
   who: the leader reads the list of the runs of the workflow. Not automatic: the reviewer works with the
   model.
