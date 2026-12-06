# Intent: this repo moves to Charter 0.3.48

Work item: #92. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.48, and the six workflows are the ones of that version.

## In scope

- Why: on change request #91 the rule on documents failed, and no agent answered it. A person wrote the
  missing line and started the verdict by hand. With the version 0.3.48 the answer of an agent on the change
  request of a run reads the failed rule on documents and corrects it. The version also gives a milestone
  the scope of its release and the record of its release, so a set of work items can end as one release
  with one record.
- `charter.toml`: the version 0.3.48. The leader approved the line before the change. No other line of the
  contract changes, and the version needs no new field.
- `.github/workflows/run.yml`: the decision on an answer says whether the rule on documents fails, and the
  brief of the answer then names the fault.
- `.github/workflows/milestone.yml`: the workflow writes the scope of the release into one block of the
  description of the milestone. When no work item of the milestone is open, it tests the main branch and
  writes the record of the release on a draft release page. One job, `record`, has write access to the
  contents of the repo for this page. That job runs no agent and no file of the product, and it makes no
  tag: a person publishes the draft.
- `.github/workflows/tests.yml`: the workflow `milestone` can call it for the main branch.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The workflows `verdict`, `review-intents` and `review-code`: the command names them as the same.
- The two templates and the rules file `AGENTS.md`: the command names the templates as the same, and the
  rules file of 0.3.48 has the same text as the one of 0.3.45.
- The two actions of the quality steps of this repo, `actions/setup-node` and `pnpm/action-setup`: the
  command keeps these lines as they are, with a release name and no commit.
- A tag and a published release.
- The approver of a tier, the flag `review.code_blocks` and the secrets of the repo: they stay as they are.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.48.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.48.
   command: `grep -q '^version = "0\.3\.48"$' charter.toml`
4. The workflow `run` is the one of the version: the answer gets the result of the rule on documents.
   command: `grep -qF 'KIND+=(--documents)' .github/workflows/run.yml`
   command: `grep -qF 'documents: ${{ steps.answer.outputs.documents }}' .github/workflows/run.yml`
5. The workflow `milestone` is the one of the version: it writes the scope and the record, and it tests
   the main branch with the workflow `tests`.
   command: `grep -q 'charter_milestone.py" scope' .github/workflows/milestone.yml`
   command: `grep -q 'charter_milestone.py" release' .github/workflows/milestone.yml`
   command: `grep -q 'uses: ./.github/workflows/tests.yml' .github/workflows/milestone.yml`
6. The workflow `tests` can be called by another workflow.
   command: `grep -q '^  workflow_call:$' .github/workflows/tests.yml`
7. One job of the workflow `milestone` has write access to the contents of the repo, and no job of another
   workflow got it with this change.
   command: `sh -c 'test "$(grep -c "contents: write" .github/workflows/milestone.yml)" = 1'`
   command: `sh -c '! grep -q "contents: write" .github/workflows/tests.yml'`
8. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.48`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`

## Manual checks

9. The two reviewers post their reports on the change request of this work item. After the merge, the next
   start of the workflow `milestone` by hand writes the block of the scope into the description of the
   milestone. When no work item of that milestone is open after it, a draft release page holds the record
   of the release, and the repo holds no new tag.
   who: the leader reads that both reports are there, reads the description of the milestone, and reads the
   draft. Not automatic: the workflow `milestone` starts from the main branch, so its new file works only
   after the merge of this change request, and the code host writes the description and the draft.
10. On the first change request of a run whose rule on documents fails, an agent answers the fault.
   who: the leader reads the commits and the text of that change request. Not automatic: the answer works
   with the model, and the workflow `run` starts from the main branch.
