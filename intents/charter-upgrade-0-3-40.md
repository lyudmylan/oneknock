# Intent: this repo moves to Charter 0.3.40

Work item: #79. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.40, and the workflows `run`, `review-code` and `review-intents` are the
ones of that version.

## In scope

- Why: the next runs of this repo build two work items and answer the small points of the milestone. The
  versions after 0.3.38 take away faults that such a run can meet. The agent of a run gets no file of the
  commands of the runner in its environment, so a quality command that writes the summary of a step does
  not fail in the sandbox. A start of a run by hand with no number ends with a clear reason. A probe of the
  reviewer of the code that fails says so in the log, and the workflow prints the denied commands of its
  first read. The scripts of the version say in the verdict when the small points got no answer because a
  reviewer is at the limit of its rounds.
- `charter.toml`: the version 0.3.40. The leader approved the line before the change. No other line of the
  contract changes.
- `.github/workflows/run.yml`, `.github/workflows/review-code.yml` and
  `.github/workflows/review-intents.yml`: the files that `charter-update` of 0.3.40 writes. The workflow
  `review-intents` changes in one comment.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The merge of a change request with no person: the approver of the low tier stays a person, the flag
  `review.code_blocks` stays false, and the repo gets no new secret.
- The workflows `tests`, `verdict` and `milestone`, the two templates, and the rules file `AGENTS.md`: the
  command names the workflows and the templates as the same, and the rules file of 0.3.40 has the same text
  as the one of 0.3.38.
- Each change of an issue of the tracker.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.40.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.40.
   command: `grep -q '^version = "0\.3\.40"$' charter.toml`
4. The workflow `run` is the one of the version: each of its three starts of an agent takes the files of
   the commands of the runner out of the environment, and a start by hand with no number has its own job.
   command: `sh -c 'test "$(grep -c "env -u GITHUB_STEP_SUMMARY -u GITHUB_OUTPUT -u GITHUB_ENV -u GITHUB_PATH -u GITHUB_STATE" .github/workflows/run.yml)" = 3'`
   command: `grep -q 'name: Say that the start names no number' .github/workflows/run.yml`
5. The workflow `review-code` is the one of the version: a probe that fails prints a line, and the denied
   commands of the first read are printed.
   command: `grep -q 'the command diffs of Charter gave no answer' .github/workflows/review-code.yml`
   command: `grep -q 'first-record.json" || true' .github/workflows/review-code.yml`
6. The workflow `review-intents` is the one of the version.
   command: `grep -q 'In each case it starts' .github/workflows/review-intents.yml`
7. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.40`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`

## Manual checks

8. The two reviewers post their reports on the change request of this work item, which runs them with the
   new workflows. The first run of a work item after the merge then ends with a change request, and the
   check "verdict" passes on it.
   who: the leader reads that both reports are there, and reads the outcome of that run. Not automatic: the
   reviewers and the run work with the model, and the workflow `run` starts from the main branch, so its
   new file works only after the merge of this change request.
