# Plan: this repo moves to Charter 0.3.55 (#145)

Intent: `intents/charter-upgrade-0-3-55.md`, checks 1 to 10.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.55 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.54 and with the text of 0.3.55.
2. Its output: the workflows `review-intents` and `review-code` are updated; the four other workflows and
   the two templates are the same; the version line of the contract moves. It names no new field.
3. Compare the rules file of 0.3.54 with the one of 0.3.55. They have the same text, so `AGENTS.md` does
   not change.
4. Change no line of a workflow by hand.
5. Commit, then run the commands of checks 1 to 8 with the scripts of Charter 0.3.55.

## Files

- `charter.toml`
- `.github/workflows/review-intents.yml`
- `.github/workflows/review-code.yml`
- `intents/charter-upgrade-0-3-55.md`
- `plans/charter-upgrade-0-3-55.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 8 are commands.
