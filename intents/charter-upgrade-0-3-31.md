# Intent: this repo moves to Charter 0.3.31

Work item: #70. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.31, and the workflow `review-code` is the one of that version.

## In scope

- Why: on an earlier change request the reviewer of the code left out eight of the changed files, and a
  person started the second read by hand. The versions after 0.3.29 give the reviewer one diff file for
  each changed file, and the workflow starts one second read by itself when the report names files as not
  read.
- `charter.toml`: the version 0.3.31. The leader approved the line before the change. No other line of the
  contract changes.
- `.github/workflows/review-code.yml`: the file that `charter-update` of 0.3.31 writes.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The merge of a change request with no person: the approver of the low tier stays a person, the flag
  `review.code_blocks` stays false, and the repo gets no new secret.
- The other workflows, the two templates and the rules file `AGENTS.md`: the command names the workflows
  and the templates as the same, and the rules file of 0.3.31 has the same text as the one of 0.3.29.
- Each change of an issue of the tracker.

## Acceptance checks

## Automatic checks

Each command is the one of Charter 0.3.31.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.31.
   command: `grep -q '^version = "0\.3\.31"$' charter.toml`
4. The workflow `review-code` is the one of the version: it gives the diff of each changed file to the
   reviewer, and it holds the second read.
   command: `grep -q 'name: Give the diff of each changed file to the reviewer' .github/workflows/review-code.yml`
   command: `grep -q 'name: Read the files that the first report did not read' .github/workflows/review-code.yml`
5. A second run of the update command finds nothing to change. The command prints the line
   `nothing to change: the repo is at Charter 0.3.31`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`

## Manual checks

6. The reviewer of the code posts its report on the change request of this work item, which runs it with
   the new workflow, and the report holds the line `Files not read:`.
   who: the leader reads that the report is there. Not automatic: the reviewer runs with the model.
