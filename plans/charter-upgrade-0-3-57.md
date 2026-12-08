# Plan: this repo moves to Charter 0.3.57 (#152)

Intent: `intents/charter-upgrade-0-3-57.md`, checks 1 to 8.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.57 in the root of the repo.
2. Its output: the workflows `verdict` and `review-intents` are updated; the four other workflows and the
   two templates are the same; the version line of the contract moves. It names no new field.
3. Compare the rules file of 0.3.55 with the one of 0.3.57. They have the same text, so `AGENTS.md` does
   not change.
4. Change no line of a workflow by hand.
5. Commit, then run the commands of checks 1 to 6 with the scripts of Charter 0.3.57.

## Files

- `charter.toml`
- `.github/workflows/verdict.yml`
- `.github/workflows/review-intents.yml`
- `intents/charter-upgrade-0-3-57.md`
- `plans/charter-upgrade-0-3-57.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 6 are commands.
