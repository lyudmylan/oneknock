# Plan: this repo moves to Charter 0.3.29 (#64)

Intent: `intents/charter-upgrade-0-3-29.md`, checks 1 to 8.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.29 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.21 and with the text of 0.3.29.
2. Its output: the two reviewer workflows and the workflow `run` are updated, and no file of this repo was
   changed by hand; the workflow `milestone` is written; the workflows `tests` and `verdict` and the two
   templates are the same; the version line of the contract moves. It names one new rule,
   `[tools.issue_tracker]`, and no new field.
3. Add the table `[run]` with `answer_start = "factory"` to the contract, by hand.
4. Compare the rules file of 0.3.21 with the one of 0.3.29, and put the four changed paragraphs into
   `AGENTS.md`, by hand. After this step `AGENTS.md` has the same text as the rules file of 0.3.29.
5. Run the commands of checks 1 to 7 with the scripts of Charter 0.3.29.

## Files

- `charter.toml`
- `AGENTS.md`
- `.github/workflows/review-intents.yml`
- `.github/workflows/review-code.yml`
- `.github/workflows/run.yml`
- `.github/workflows/milestone.yml`
- `intents/charter-upgrade-0-3-29.md`
- `plans/charter-upgrade-0-3-29.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 7 are commands.
