# Intent: this repo moves to Charter 0.3.45

Work item: #88. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.45, and the six workflows are the ones of that version.

## In scope

- Why: the first merge by the verdict in this repo, on change request #87, came before the answer on the
  small points ended, so one correction of that answer is not on the main branch. The two runs before it
  went to the leader, one for a changed line of a test and one for a dropped finding. The version 0.3.45
  takes these faults away. The verdict does not merge the change request of a run while the factory can
  still start the answer on the small points. The reviewer of the code judges a changed test and the reason
  of a dropped finding, and the verdict merges when it accepts each one. A note on the intent of a planned
  run is left with its own line and is no dropped finding. The evidence record names its commit.
- `charter.toml`: the version 0.3.45. The leader approved the line before the change. No other line of the
  contract changes, and the version needs no new field.
- `.github/workflows/verdict.yml`: a verdict that waits for a check with no result is a check in progress
  and no failure, and a later verdict gives that same check its new state.
- `.github/workflows/run.yml`: a start by hand that names a text that is no number ends with its reason.
- `.github/workflows/review-code.yml` and `.github/workflows/review-intents.yml`: the line of a denied
  command in the log holds at most 200 characters of its input.
- The six workflows name each outside action of Charter by its full commit, with the release in a comment.
  The three commits are the ones of the named releases on the code host.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The two actions of the quality steps of this repo, `actions/setup-node` and `pnpm/action-setup`: the
  command keeps these lines as they are, with a release name and no commit.
- The two templates and the rules file `AGENTS.md`: the command names the templates as the same, and the
  rules file of 0.3.45 has the same text as the one of 0.3.40.
- The small points of change request #87, and each change of an issue of the tracker.
- The approver of a tier, the flag `review.code_blocks` and the secrets of the repo: they stay as they are.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.45.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.45.
   command: `grep -q '^version = "0\.3\.45"$' charter.toml`
4. The workflow `verdict` is the one of the version: a verdict that waits is a check in progress, and the
   check holds the mark of the verdict.
   command: `grep -q '3) STATE=(-f status=in_progress)' .github/workflows/verdict.yml`
   command: `grep -q 'external_id=charter-verdict' .github/workflows/verdict.yml`
5. The workflow `run` is the one of the version: a start that names no number ends with its reason.
   command: `grep -q 'the start names no number of an issue, so no run starts' .github/workflows/run.yml`
6. The workflows of the two reviewers are the ones of the version: each line of a denied command is cut.
   command: `sh -c 'test "$(grep -c "tojson | .\[0:200\]" .github/workflows/review-code.yml)" = 2'`
   command: `sh -c 'test "$(grep -c "tojson | .\[0:200\]" .github/workflows/review-intents.yml)" = 1'`
7. Each workflow names the actions `actions/checkout` and `anthropics/claude-code-action` by a full commit.
   command: `sh -c '! grep -rhE "uses: (actions/checkout|anthropics/claude-code-action)@" .github/workflows | grep -vqE "@[0-9a-f]{40} # v[0-9.]+$"'`
8. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.45`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`

## Manual checks

9. The two reviewers post their reports on the change request of this work item, which runs them with the
   new workflows. The first run of a work item after the merge then waits for the answer on the small
   points before its merge, and the commit of that answer is on the main branch after the merge.
   who: the leader reads that both reports are there, and reads the outcome of that run. Not automatic: the
   reviewers and the run work with the model, and the workflows `run` and `verdict` start from the main
   branch, so their new files work only after the merge of this change request.
