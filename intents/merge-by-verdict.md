# Intent: a change request of the low tier that a run built merges by the verdict

Work item: #81. Approval: a person merges the change request that adds this file.

## Goal

The contract gives the merge of the low tier to the verdict: a change request of the low tier that a run
built merges with no action of a person, when the verdict is ready and each condition of the merge by the
verdict holds.

## In scope

- Why: the leader decided on 2026-12-02 to turn on the merge by the verdict in this repo, with the low
  tier as the contract has it. The runs of the last work items ended with a ready verdict, and the leader
  merged each of them with no change.
- `charter.toml`: the approver of the low tier is `agent`. The leader approved the line before the change.
- `charter.toml`: the flag `review.code_blocks` is true, and its comment says that the reviewer of the
  code is past its shadow period. The leader approved the line before the change. From the merge of this
  change request on, an open finding of the reviewer of the code at the threshold or above keeps each
  change request not ready, also one that a person wrote.
- One change request, with the intent and the plan in it: the change has no code of the product, and the
  merge of a person is the approval of the intent.

## Out of scope

- The high tier. Its approver stays the leader, and its paths stay the same: the contract, the rules file,
  the intents, the workflows and the settings of the agent. A change request that changes one of them waits
  for the leader.
- The secret `CHARTER_MERGE_TOKEN`. The leader creates the token and saves it in the settings of the repo;
  no agent sees its value. Without the secret the verdict merges nothing, and a person merges.
- Each change of a workflow: the workflow `verdict` of this repo already holds the step of the merge.
- The conditions of the merge by the verdict. The scripts of the version that the contract names hold them.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass.
   command: `charter-gate quality --contract charter.toml`
3. The approver of the low tier is `agent`, the flag `review.code_blocks` is true, and the high tier is as
   before: its approver is the leader, and its paths are the five of the contract.
   command: `python3 -c 'import tomllib; c = tomllib.load(open("charter.toml", "rb")); assert c["tiers"]["low"]["approver"] == "agent"; assert c["review"]["code_blocks"] is True; assert c["tiers"]["high"]["approver"] == "leader"; assert c["tiers"]["high"]["paths"] == ["charter.toml", "AGENTS.md", "intents/**", ".github/**", ".claude/settings.json"]'`
4. The comment of the flag no longer says that the reviewer of the code is in its shadow period.
   command: `sh -c '! grep -q "is in its shadow period" charter.toml'`
5. The workflow `verdict` holds the step of the merge, so this change needs no change of a workflow.
   command: `grep -q 'secrets.CHARTER_MERGE_TOKEN' .github/workflows/verdict.yml`

## Manual checks

6. The first change request of the low tier that a run builds after the merge of this change request, with
   the secret saved, merges by the verdict: its evidence record holds a line that starts with
   `merge: the verdict merges`, and no person merged it.
   who: the leader reads the record of that change request. Not automatic: the merge needs the secret that
   a person creates, and a run of an agent with the model.
