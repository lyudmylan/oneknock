# Intent: this repo moves to Charter 0.3.55

Work item: #145. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.55, and the two workflows of the reviewers have the text of that version.

## In scope

- Why: on #138 the workflow `review-intents` failed two times on one head commit, because the report of
  the reviewer held a question with no answer. No report was posted, no answer of an agent started, and
  the series of the milestone stood still. The version 0.3.54 took away the cause of that one fault. Each
  other fault of form still ends the run with no report. With the version 0.3.55, when the first report of
  the reviewer of intents is not complete, or its final answer holds no report, the workflow starts the
  reviewer one more time in the same run, with each fault named. One second try at most: a second report
  that is not complete is not posted, and the run fails as before.
- `charter.toml`: the version 0.3.55, from 0.3.54. The leader approved the line before the change. No
  other line of the contract changes, and the version needs no new field.
- `.github/workflows/review-intents.yml`: the text that the command `charter-update` of the version
  writes. It adds the step that checks the first report, the second run of the reviewer with the same
  flags, the same closed list of tools and the same two secrets, and the choice of the report in the step
  that posts.
- `.github/workflows/review-code.yml`: the text that the same command writes. The second read of the
  reviewer of the code starts also when its first run ended as failed, and not after a cancel.
- No person changes a line of a workflow by hand: the two files are the output of the command.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The four other workflows, the two templates and the rules file `AGENTS.md`: the command
  `charter-update` names each of them as the same, and the rules file of 0.3.55 has the same text as the
  one of 0.3.54.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds and the secrets of the
  repo: they stay as they are.
- A third try of the reviewer of intents, and a second try of the reviewer of the code for a report that
  is not complete: the version holds neither.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.55.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.55.
   command: `grep -q '^version = "0\.3\.55"$' charter.toml`
4. The update command finds nothing to change: each workflow and each template has the text of the
   version, so no line of a workflow comes from a hand. It prints the line
   `nothing to change: the repo is at Charter 0.3.55`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no other workflow, no template and no rules file.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main...HEAD -- .github/workflows/tests.yml .github/workflows/verdict.yml .github/workflows/run.yml .github/workflows/milestone.yml AGENTS.md intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main...HEAD -- charter.toml | grep -c "^[+-][^+-]")" = 2'`
7. The workflow of the reviewer of intents holds the second try.
   command: `grep -q "the report of the first try is not complete: a second try starts" .github/workflows/review-intents.yml`
8. The second read of the reviewer of the code starts also after a first run that ended as failed.
   command: `grep -qF "!cancelled() && steps.first.outputs.second == 'true'" .github/workflows/review-code.yml`

## Manual checks

9. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
10. On the first run of the workflow `review-intents` whose first report is not complete, the log holds
    the line `the report of the first try is not complete: a second try starts`, and the run posts the
    report of the second try.
    who: the leader reads the log of that run. Not automatic: the reviewer works with the model, and a
    change request runs the workflows of the main branch only after the merge of this change request.
