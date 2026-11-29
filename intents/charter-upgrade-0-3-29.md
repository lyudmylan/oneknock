# Intent: this repo moves to Charter 0.3.29

Work item: #64. Approval: a person merges the change request that adds this file.

## Goal

The contract names Charter 0.3.29, and the workflows and the rules file are the ones of that version. The
contract says that the factory starts the agent that answers the findings of the reviewers on the change
request of a run.

## In scope

- Why: the leader wants the work items of this repo to move with fewer steps by a person. The versions
  after 0.3.21 add the start of a milestone with one action, a run that writes the intent of an issue that
  names none, a closed list of questions for the intent reviewer, the answer on the small points after the
  review loop, and the line `Files not read:` in the report of the reviewer of the code.
- `charter.toml`: the version 0.3.29, and the new table `[run]` with `answer_start = "factory"`. The leader
  approved the two lines before the change.
- `.github/workflows/review-intents.yml`, `.github/workflows/review-code.yml` and
  `.github/workflows/run.yml`: the files that `charter-update` of 0.3.29 writes.
- `.github/workflows/milestone.yml`: a new file that the command writes. The leader starts this workflow by
  hand with the name of a milestone; it starts the work items of the milestone one at a time.
- `AGENTS.md`: the four paragraphs that the rules file of 0.3.29 changed, added by hand, because the
  command changes no file that holds content of this repo. They are: the tier of the intent of a planned
  run; the plan of a milestone and the "done" line; the planner of a run; the closed list of questions and
  the small points.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The merge of a change request with no person: the approver of the low tier stays a person, the flag
  `review.code_blocks` stays false, and the repo gets no new secret.
- The workflows `tests` and `verdict` and the two templates: the command names them as the same.
- The field `checks.test_paths`: it is optional, and the verdict uses the common forms without it.
- The first start of the workflow `milestone`, and each change of an issue of the tracker.

## Acceptance checks

## Automatic checks

Each command is the one of Charter 0.3.29.

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The contract names the version 0.3.29.
   command: `grep -q '^version = "0\.3\.29"$' charter.toml`
4. The contract says that the factory starts the answer.
   command: `grep -q '^answer_start = "factory"$' charter.toml`
5. Each of the four workflows is the one of the version: the intent reviewer gets the answers of code, the
   reviewer of the code names the files that it did not read, the run has its planner and its step for the
   small points, and the workflow `milestone` exists.
   command: `grep -q 'name: Give the answers of code to the reviewer' .github/workflows/review-intents.yml`
   command: `grep -q 'Files not read: none' .github/workflows/review-code.yml`
   command: `grep -q 'name: Run the planner' .github/workflows/run.yml`
   command: `grep -q 'name: Move the small points to their issue' .github/workflows/run.yml`
   command: `grep -q '^name: milestone$' .github/workflows/milestone.yml`
6. The rules file holds the four paragraphs.
   command: `grep -q 'The intent of a planned run takes the tier' AGENTS.md`
   command: `grep -q 'The plan of a milestone is the milestone of the tracker' AGENTS.md`
   command: `grep -q 'the planner of a run writes the intent' AGENTS.md`
   command: `grep -q 'answers a closed list of questions' AGENTS.md`
7. A second run of the update command finds nothing to change.
   command: `sh -c 'charter-update --check | grep -q "nothing to change"'`

## Manual checks

8. The two reviewers post their reports on the change request of this work item, which runs them with the
   new workflows.
   who: the leader reads that both reports are there. Not automatic: the reviewers run with the model.
