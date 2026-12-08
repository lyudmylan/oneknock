# Plan: this repo moves to Charter 0.3.58 (#155)

Intent: `intents/charter-upgrade-0-3-58.md`, checks 1 to 8.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.58 in the root of the repo.
2. Its output: the workflows `run`, `review-intents` and `review-code` are updated; the three other
   workflows and the two templates are the same; the version line of the contract moves. It names four
   new optional fields, `models.*`; the contract gets none of them, so the defaults hold.
3. Compare the rules file of 0.3.57 with the one of 0.3.58. They have the same text, so `AGENTS.md` does
   not change.
4. Change no line of a workflow by hand.
5. Commit, then run the commands of checks 1 to 6 with the scripts of Charter 0.3.58.

## Files

- `charter.toml`
- `.github/workflows/run.yml`
- `.github/workflows/review-intents.yml`
- `.github/workflows/review-code.yml`
- `intents/charter-upgrade-0-3-58.md`
- `plans/charter-upgrade-0-3-58.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 6 are commands.
