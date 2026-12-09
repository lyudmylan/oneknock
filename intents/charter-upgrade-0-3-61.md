# Intent: this repo moves to Charter 0.3.61

Work item: #165. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.61, the workflows of the run and of the two reviewers have the text of that
version, and the rules file `AGENTS.md` has the text of the rules file of that version.

## In scope

- Why: the version 0.3.61 adds a gate `private` to the verdict. The gate reads the text that a change request
  adds (each added line, the title, the text and each commit message) against the text patterns of the
  organization. A hit makes the verdict not ready, and a person decides. The version also lets a later move of
  Charter go with no intent and no plan, and it stops the answers of the factory when the newest answer of an
  agent gives a finding to a person.
- `charter.toml`: the version 0.3.61, from 0.3.58. The leader approved the move before the change. No other
  line of the contract changes.
- `.github/workflows/run.yml`, `.github/workflows/review-intents.yml` and
  `.github/workflows/review-code.yml`: the text that the command `charter-update` of the version writes.
  No person changes a line of a workflow by hand.
- `AGENTS.md`: the two sentences that the rules file of 0.3.61 adds. A person adds them by hand, because
  `charter-update` changes no rules file. After the change, `AGENTS.md` has the text of the rules file of
  0.3.61.
- One change request, with the intent and the plan in it: this first move is still checked by the scripts of
  0.3.58, which ask for an intent and a plan. The merge of a person is the approval of the intent.

## Out of scope

- The three other workflows and the two templates: the command `charter-update` names each of them as the
  same.
- The approver of a tier, the flag `review.code_blocks`, the limit of review rounds, the models and the
  secrets of the repo: they stay as they are.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.61.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.61.
   command: `grep -q '^version = "0\.3\.61"$' charter.toml`
4. The update command finds nothing to change: each workflow and each template has the text of the
   version, so no line of a workflow comes from a hand.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`
5. The change holds no other workflow and no template.
   command: `sh -c 'git fetch -q origin main && git diff --quiet origin/main...HEAD -- .github/workflows/tests.yml .github/workflows/verdict.yml .github/workflows/milestone.yml intents/_template.md plans/_template.md'`
6. The contract changes in its version line only: one line goes and one line comes.
   command: `sh -c 'git fetch -q origin main && test "$(git diff -U0 origin/main...HEAD -- charter.toml | grep -c "^[+-][^+-]")" = 2'`
7. The rules file holds the two new sentences of 0.3.61.
   command: `sh -c 'grep -q "A move of Charter, a change of the" AGENTS.md && grep -q "Left on the intent:" AGENTS.md'`

## Manual checks

8. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
9. On the first change request after the merge, the verdict names the gate `private` and its result.
   who: the leader reads the verdict. Not automatic: a change request runs the verdict of the main branch only
   after the merge of this change request.
