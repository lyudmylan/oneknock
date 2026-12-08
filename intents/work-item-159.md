# Intent: the small points of the milestone are corrected or dropped with a reason

Work item: #159. Approval: a person merges the change request that adds this file.

## Goal

Each small point of this milestone is corrected or dropped with a reason.

## In scope

The two points of the list of the issue. Both come from change request #158, and both ask a person to read or to decide; neither names a fault of a file of the repository. So both are dropped with the reason below, and no file of the code, of the tests or of the documents changes. The change request repeats each point with its reason on one line of the form `Dropped finding: <reason>`, so a person can tick the list of the issue.

Dropped, each with its reason:

- #158, check 14 needs Docker and 3 scenarios fail in the sandbox: the three scenarios that fail there are `29-restart-keeps-the-steps.json`, `30-judgement-record-holds-the-model-row.json` and `31-rejected-call-is-recorded.json`. Each holds `database: true`, and the default provider of the database of the runner starts PostgreSQL with Docker; the sandbox of a run refuses the socket of Docker (`docker run failed: ... permission denied`), so they fail before oneknock starts. This is a limit of the machine of the run, not a fault of the code, and it is the choice of Docker that the row "Test of the product" of `docs/architecture.md` already states. Two things already cover the scenarios: the test `the command passes on the scenarios of the repository` of `tests/product-test/run.test.ts` runs each scenario of the repository, these three included, with a PostgreSQL from the binaries of the machine in place of Docker; and the job `product` of the code host runs `node product-test/run.ts` with Docker on each change request. Reading the result of that job is a step of the person who approves, on the code host, and no file of the repository can do it.
- #158, the choice of no clause `for` in the alert rules (scope for #154) is open to the leader: the choice and its reason already stand in the row "Use case" of `docs/architecture.md` and in a comment of `on-call/alert-rules.yml`, and the test `no rule has a for clause and the documents state the choice` holds both. The point asks the leader to confirm or to change a choice; a run with no person makes no such decision. If the leader wants a clause `for`, that is a new work item with its own intent.

## Out of scope

- A change of the behaviour of the product, of a scenario of the product test, or of the provider of the database of the runner (for example a skip of the scenarios that need Docker, which would hide a failure).
- A clause `for` in `on-call/alert-rules.yml`, or a change of the expressions of the alert rules: it is the decision of the leader that the second point leaves open.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them. The text of a change request on the code host, the result of its job `product`, and the boxes of the issue are not files of the repository.

## Acceptance checks

The automatic checks show that the reasons of the dropped points hold in the repository as it is. The manual checks prove that each point of the list is dropped with a reason and that a person reads and decides what the points ask.

## Automatic checks

1. Each scenario of the repository, the three that need a database included, passes with a PostgreSQL that does not come from Docker; so the failures of the sandbox come from Docker and not from the code.
   test: `tests/product-test/run.test.ts::the command passes on the scenarios of the repository`
2. A scenario that needs the database gets its address from the provider of the runner, and the database is removed at the end; this is the path that the job `product` takes with Docker.
   test: `tests/product-test/run.test.ts::a scenario that needs the database gets its address and the database is removed at the end`
3. No alert rule has a clause `for`, and the row "Use case" and the comment of the rules state the choice with its reason, so the leader can read it there.
   test: `tests/on-call/alert-rules.test.ts::no rule has a for clause and the documents state the choice`
4. The product test keeps the answers of its scenarios; no scenario changes. Where Docker is present, each scenario passes; in a sandbox with no Docker, only the scenarios with `database: true` fail, with an error of `docker run`. The scenario `29-restart-keeps-the-steps.json` is the one that shows the point: it passes in the job `product`.
   command: `node product-test/run.ts`
5. The quality gate and the contract checks pass.
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

6. Each of the two points of the list of the issue has a line `Dropped finding: <reason>` in the change request; the agent drafts the lines, an agent that is not the author reviews them, and the leader confirms them and then ticks the list of the issue. who: the leader. Not automatic: the text of a change request and the boxes of the issue are not files of the repository.
7. The job `product` of the code host is green on the change request, so the three scenarios that need Docker, `29-restart-keeps-the-steps.json`, `30-judgement-record-holds-the-model-row.json` and `31-rejected-call-is-recorded.json`, pass there. who: the person who approves the change request. Not automatic: a run with no network cannot read the result of a job of the code host, and the sandbox of a run has no Docker.
8. The leader confirms the choice of no clause `for` in the alert rules, or opens a new work item to change it. who: the leader. Not automatic: it is a decision of the product, which a run with no person does not make.
