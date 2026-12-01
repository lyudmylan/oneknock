# Plan: this repo moves to Charter 0.3.38 (#77)

Intent: `intents/charter-upgrade-0-3-38.md`, checks 1 to 7.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.38 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.33 and with the text of 0.3.38.
2. Its output: the workflows `run` and `verdict` are updated; the workflows `tests`, `review-intents`,
   `review-code` and `milestone` and the two templates are the same; the version line of the contract
   moves. It names no new field.
3. Compare the rules file of 0.3.33 with the one of 0.3.38. They have the same text, so `AGENTS.md` does
   not change.
4. Run the commands of checks 1 to 6 with the scripts of Charter 0.3.38.

## Files

- `charter.toml`
- `.github/workflows/run.yml`
- `.github/workflows/verdict.yml`
- `intents/charter-upgrade-0-3-38.md`
- `plans/charter-upgrade-0-3-38.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 6 are commands.
