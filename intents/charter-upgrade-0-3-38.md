# Intent: this repo moves to Charter 0.3.38

Work item: #77. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.38, and the workflows `run` and `verdict` are the ones of that version.

## In scope

- Why: a run with no person starts the next work item of the milestone. The versions after 0.3.33 stop
  such a run earlier when it cannot give a result. A run stops before an agent works when the secret
  `CHARTER_RUN_TOKEN` has no value. On a first run, a script reads the form of the intent of the planner;
  with a fault of form the planner works one more time, and a fault after that stops the run before the
  developer works. The brief of the planner names the paths that a run cannot change. The check "verdict"
  shows the message of its collector when the collector could not run.
- `charter.toml`: the version 0.3.38. The leader approved the line before the change. No other line of the
  contract changes.
- `.github/workflows/run.yml` and `.github/workflows/verdict.yml`: the files that `charter-update` of
  0.3.38 writes.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The merge of a change request with no person: the approver of the low tier stays a person, the flag
  `review.code_blocks` stays false, and the repo gets no new secret.
- The workflows `tests`, `review-intents`, `review-code` and `milestone`, the two templates, and the rules
  file `AGENTS.md`: the command names the workflows and the templates as the same, and the rules file of
  0.3.38 has the same text as the one of 0.3.33.
- Each change of an issue of the tracker.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

Each command is the one of Charter 0.3.38.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.38.
   command: `grep -q '^version = "0\.3\.38"$' charter.toml`
4. The workflow `run` is the one of the version: it stops when the secret of the run has no value, it
   reads the form of the intent of the planner, it holds the second try of the planner, and it gives the
   settings of the run to the brief of the planner.
   command: `grep -q 'the secret CHARTER_RUN_TOKEN has no value' .github/workflows/run.yml`
   command: `grep -q 'name: Read the form of the intent of the planner' .github/workflows/run.yml`
   command: `grep -q 'name: Run the planner again' .github/workflows/run.yml`
   command: `grep -q -e '--root \. --settings "\$RUN/settings\.json" --out "\$RUN/planner-brief\.md"' .github/workflows/run.yml`
5. The workflow `verdict` is the one of the version: with no verdict, the check holds the message of the
   collector.
   command: `grep -q 'TEXT=collect\.txt' .github/workflows/verdict.yml`
6. The update command finds nothing to change. It prints the line
   `nothing to change: the repo is at Charter 0.3.38`.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`

## Manual checks

7. The first run of a work item after the merge shows the step `Read the form of the intent of the
   planner` in its list of steps, and the check "verdict" passes on the change request of that run.
   who: the leader reads the list of steps of that run. Not automatic: the two workflows start from the
   main branch, so the new files work only after the merge of this change request.
