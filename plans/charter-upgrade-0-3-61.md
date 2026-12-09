# Plan: this repo moves to Charter 0.3.61 (#165)

Intent: `intents/charter-upgrade-0-3-61.md`, checks 1 to 9.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. Run `charter-update` of Charter 0.3.61 in the root of the repo, with the templates of 0.3.58 as the old
   templates.
2. Its output: the workflows `run`, `review-intents` and `review-code` are updated; the three other
   workflows and the two templates are the same; the version line of the contract moves. It names two
   changed paragraphs of the rules file.
3. `AGENTS.md` had the text of the rules file of 0.3.58. Add the two sentences of 0.3.61 by hand, so that it
   has the text of the rules file of 0.3.61.
4. Change no line of a workflow by hand.
5. Commit, then run the commands of checks 1 to 7 with the scripts of Charter 0.3.61.

## Files

- `charter.toml`
- `AGENTS.md`
- `.github/workflows/run.yml`
- `.github/workflows/review-intents.yml`
- `.github/workflows/review-code.yml`
- `intents/charter-upgrade-0-3-61.md`
- `plans/charter-upgrade-0-3-61.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 7 are commands.
