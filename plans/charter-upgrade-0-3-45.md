# Plan: this repo moves to Charter 0.3.45 (#88)

Intent: `intents/charter-upgrade-0-3-45.md`, checks 1 to 9.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.45 in the root of the repo. It compares each generated file with
   the text of Charter 0.3.40 and with the text of 0.3.45.
2. Its output: the six workflows are updated; the two templates are the same; the version line of the
   contract moves. It names no new field.
3. Compare the rules file of 0.3.40 with the one of 0.3.45. They have the same text, so `AGENTS.md` does
   not change.
4. Compare each commit that a workflow names for an outside action with the commit of the named release on
   the code host.
5. Run the commands of checks 1 to 8 with the scripts of Charter 0.3.45.

## Files

- `charter.toml`
- `.github/workflows/tests.yml`
- `.github/workflows/verdict.yml`
- `.github/workflows/review-intents.yml`
- `.github/workflows/review-code.yml`
- `.github/workflows/run.yml`
- `.github/workflows/milestone.yml`
- `intents/charter-upgrade-0-3-45.md`
- `plans/charter-upgrade-0-3-45.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 8 are commands.
