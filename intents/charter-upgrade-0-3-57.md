# Intent: this repo moves to Charter 0.3.57

Work item: #152. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.57, and the workflows of the verdict and of the reviewer of intents have the
text of that version.

## In scope

- Why: on #150 the verdict decided to merge, and the code host refused the merge one time with each check
  green; some minutes later the same merge was allowed, but no run of the verdict came, and the series of
  the milestone stood still. On #144 the planner of a run planned a file that no later run could read back.
  With the version 0.3.56 the step of the merge of the verdict tries up to four times, with 20 seconds
  between tries, and each try names the commit that the verdict read. With the version 0.3.57 the brief of
  the planner of a run names the paths that a run cannot read, and two log lines of the review of intents
  are clearer.
- `charter.toml`: the version 0.3.57, from 0.3.55. The leader approved the line before the change. No
  other line of the contract changes, and the versions need no new field.
- `.github/workflows/verdict.yml` and `.github/workflows/review-intents.yml`: the text that the command
  `charter-update` of the version writes. No person changes a line of a workflow by hand.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The four other workflows, the two templates and the rules file `AGENTS.md`: the command
  `charter-update` names each of them as the same, and the rules file of 0.3.57 has the same text as the
  one of 0.3.55.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds and the secrets of the
  repo: they stay as they are.
- A block of the merge that stays until a new commit, as on #148: the versions do not change it.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.57.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.57.
   command: `grep -q '^version = "0\.3\.57"$' charter.toml`
4. The update command finds nothing to change: each workflow and each template has the text of the
   version, so no line of a workflow comes from a hand.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no other workflow, no template and no rules file.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main...HEAD -- .github/workflows/tests.yml .github/workflows/review-code.yml .github/workflows/run.yml .github/workflows/milestone.yml AGENTS.md intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main...HEAD -- charter.toml | grep -c "^[+-][^+-]")" = 2'`

## Manual checks

7. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
8. On the first run of the verdict where the code host refuses the merge, the log holds a line of a second
   try, and the change request merges with no start by a person.
   who: the leader reads the log of that run. Not automatic: the refusal of the code host comes at random,
   and a change request runs the workflows of the main branch only after the merge of this change request.
