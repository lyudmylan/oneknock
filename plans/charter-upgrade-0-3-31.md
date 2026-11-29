# Plan: this repo moves to Charter 0.3.31 (#70)

Intent: `intents/charter-upgrade-0-3-31.md`, checks 1 to 6.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.31 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.29 and with the text of 0.3.31.
2. Its output: the workflow `review-code` is updated; the other four workflows and the two templates are
   the same; the version line of the contract moves. It names no new field and no new rule.
3. Compare the rules file of 0.3.29 with the one of 0.3.31. They have the same text, so `AGENTS.md` does
   not change.
4. Run the commands of checks 1 to 5 with the scripts of Charter 0.3.31.

## Files

- `charter.toml`
- `.github/workflows/review-code.yml`
- `intents/charter-upgrade-0-3-31.md`
- `plans/charter-upgrade-0-3-31.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 5 are commands.
