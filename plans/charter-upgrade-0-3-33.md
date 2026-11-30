# Plan: this repo moves to Charter 0.3.33 (#72)

Intent: `intents/charter-upgrade-0-3-33.md`, checks 1 to 8.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.33 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.29 and with the text of 0.3.33.
2. Its output: the two reviewer workflows and the template of an intent are updated; the workflows
   `tests`, `verdict`, `run` and `milestone` and the template of a plan are the same; the version line of
   the contract moves. It names no new field.
3. Compare the rules file of 0.3.29 with the one of 0.3.33. They have the same text, so `AGENTS.md` does
   not change.
4. Run the commands of checks 1 to 7 with the scripts of Charter 0.3.33.

## Files

- `charter.toml`
- `.github/workflows/review-code.yml`
- `.github/workflows/review-intents.yml`
- `intents/_template.md`
- `intents/charter-upgrade-0-3-33.md`
- `plans/charter-upgrade-0-3-33.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 7 are commands.
