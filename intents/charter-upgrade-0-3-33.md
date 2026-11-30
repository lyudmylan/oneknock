# Intent: this repo moves to Charter 0.3.33

Work item: #72. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.33, and the two reviewer workflows and the template of an intent are the
ones of that version.

## In scope

- Why: on an earlier change request the reviewer of the code left out eight of the changed files, and a
  person started the second read by hand. The versions after 0.3.29 give the reviewer one diff file for
  each changed file, and the workflow starts one second read by itself when the report names files as not
  read. They also drop a small point on the intent of a planned run with a reason, where 0.3.29 moved it to
  the issue of the small points. This rule is in the brief that the script of a run gives to its agent, and
  the rules file does not change: it names the three ways, and each of them stays.
- `charter.toml`: the version 0.3.33. The leader approved the line before the change. No other line of the
  contract changes.
- `.github/workflows/review-code.yml` and `.github/workflows/review-intents.yml`: the files that
  `charter-update` of 0.3.33 writes.
- `intents/_template.md`: the file that the command writes, with one new sentence under "Acceptance
  checks".
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The merge of a change request with no person: the approver of the low tier stays a person, the flag
  `review.code_blocks` stays false, and the repo gets no new secret.
- The workflows `tests`, `verdict`, `run` and `milestone`, the template of a plan, and the rules file
  `AGENTS.md`: the command names the workflows and the template as the same, and the rules file of 0.3.33
  has the same text as the one of 0.3.29.
- Each change of an issue of the tracker.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.33.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.33.
   command: `grep -q '^version = "0\.3\.33"$' charter.toml`
4. The workflow `review-code` is the one of the version: it gives the diff of each changed file to the
   reviewer, and it holds the second read.
   command: `grep -q 'name: Give the diff of each changed file to the reviewer' .github/workflows/review-code.yml`
   command: `grep -q 'name: Read the files that the first report did not read' .github/workflows/review-code.yml`
5. The workflow `review-intents` is the one of the version: its posted report starts at the marker line
   that a line `Commit:` follows.
   command: `grep -q 'from the last marker line that a line' .github/workflows/review-intents.yml`
6. The template of an intent holds the new sentence.
   command: `grep -q '^Each check proves one sentence of the goal or of the scope\.$' intents/_template.md`
7. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.33`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`

## Manual checks

8. The two reviewers post their reports on the change request of this work item, which runs them with the
   new workflows. Each report starts at its marker line, and the report of the reviewer of the code holds
   the line `Files not read:`.
   who: the leader reads that both reports are there. Not automatic: the reviewers run with the model.
