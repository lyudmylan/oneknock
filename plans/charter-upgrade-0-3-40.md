# Plan: this repo moves to Charter 0.3.40 (#79)

Intent: `intents/charter-upgrade-0-3-40.md`, checks 1 to 8.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.40 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.38 and with the text of 0.3.40.
2. Its output: the workflows `run`, `review-code` and `review-intents` are updated; the workflows `tests`,
   `verdict` and `milestone` and the two templates are the same; the version line of the contract moves.
   It names no new field.
3. Compare the rules file of 0.3.38 with the one of 0.3.40. They have the same text, so `AGENTS.md` does
   not change.
4. Run the commands of checks 1 to 7 with the scripts of Charter 0.3.40.

## Files

- `charter.toml`
- `.github/workflows/run.yml`
- `.github/workflows/review-code.yml`
- `.github/workflows/review-intents.yml`
- `intents/charter-upgrade-0-3-40.md`
- `plans/charter-upgrade-0-3-40.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 7 are commands.
