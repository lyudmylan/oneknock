# Plan: this repo moves to Charter 0.3.54 (#142)

Intent: `intents/charter-upgrade-0-3-54.md`, checks 1 to 9.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.54 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.52 and with the text of 0.3.54.
2. Its output: the six workflows and the two templates are the same; the version line of the contract
   moves. It names no new field.
3. Compare the rules file of 0.3.52 with the one of 0.3.54. They have the same text, so `AGENTS.md` does
   not change.
4. Commit, then run the commands of checks 1 to 6 with the scripts of Charter 0.3.54. Checks 5 and 6
   compare the commit of the branch with the point where the branch left `main`.

## Files

- `charter.toml`
- `intents/charter-upgrade-0-3-54.md`
- `plans/charter-upgrade-0-3-54.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 6 are commands.
