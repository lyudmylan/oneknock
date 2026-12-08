# Plan: each small point of the milestone is corrected or dropped with a reason (#159)

Intent: `intents/work-item-159.md`, checks 1 to 5; manual checks 6 to 8 are for the leader and the approver.

## Steps

1. Read the two points of the issue against the repository. Neither names a fault of a file: the first asks the approver to read the job `product` of the code host, the second asks the leader to decide. Both are dropped with the reasons of the intent; no file of the code, of the tests or of the documents changes.
2. Confirm that the reasons hold: the tests named by checks 1 to 3 exist and pass, and the product test passes for each scenario where Docker is present, or fails only for the scenarios with `database: true` with an error of `docker run` in a sandbox with no Docker.
3. Run `pnpm typecheck`, `pnpm test` and `node product-test/run.ts`.
4. Write `.charter-run/change-request.md` with one line `Dropped finding: <reason>` for each point, the line `No document change: <reason>`, and the section for the leader. These lines are drafts of the agent: an agent that is not the author reviews them, and the leader confirms them before ticking the list of the issue (intent, check 6).

## Files

- `plans/work-item-159.md`: this plan.
- `.charter-run/change-request.md`: the text of the change request, an output of the run and no file of the repository.

## Tests

- No test is added or changed. Checks 1 to 3 use the existing tests:
  `tests/product-test/run.test.ts`: `the command passes on the scenarios of the repository` and `a scenario that needs the database gets its address and the database is removed at the end`;
  `tests/on-call/alert-rules.test.ts`: `no rule has a for clause and the documents state the choice`.
