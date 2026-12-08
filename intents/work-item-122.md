# Intent: the small points of the milestone are corrected or dropped with a reason

Work item: #122. Approval: a person merges the change request that adds this file.

## Goal

Each small point of this milestone is corrected or dropped with a reason.

## In scope

The 23 points of the list of the issue. Ten are corrected, and thirteen are dropped with the reason below. The change request repeats each dropped point with its reason, one line each, so a person can tick the list of the issue.

Files: `tests/on-call/defaults.test.ts`, `tests/configuration.test.ts`, `tests/process.test.ts`, `tests/core/result.test.ts`, `src/core/channel.ts`, `src/channel/retry.ts`, `src/channel/recording.ts`, `src/channel/ntfy.ts`, `src/channel/bark.ts`, the tests of these channels in `tests/channel/`, `src/store/postgres.ts`, `tests/store/postgres.test.ts`, `tests/setup-agent/skill.test.ts`, `tests/knowledge-agent/skill.test.ts`, `tests/on-call/alert-rules.test.ts`, `on-call/alert-rules.yml` (a comment only), `docs/architecture.md` (the rows "Channel", "Record store" and "Use case"), `README.md` and `docs/product.md` only where a sentence becomes stale, and `skills/oneknock-setup/SKILL.md` only if a new test shows that its text differs from the code.

Corrected:

- #121, the paragraph of check 10: the test finds the paragraph about use cases in `docs/architecture.md` by a block that is no table row and that holds both `use case` and `on-call/configuration.json`, not by the phrase "is a set of defaults for them". The test keeps its name.
- #121, the path of the default file: a new test reads the default configuration in a child process of Node whose working directory is a temporary folder outside the repository. The child gets the default rules and the time limit of 600, so the path is built from the location of `src/configuration.ts` and not from the working directory.
- #128, check 7 of `intents/work-item-102.md`: a test of the process shows that a configuration file with a wrong `costLimitPerDay` ends the process with the exit code 1 and an error that names the field. A test of the judgement shows the sentence "no effect without `model`": a configuration with `costLimitPerDay` and no `model` gives a result that no rule decides the knock with the reason of no model (`NO_MODEL_RULE`), not the reason of the cost limit.
- #129, a late effect of a dropped write: `Channel.send` takes an optional second argument `signal` (an `AbortSignal`). `RetryChannel` gives each try its own signal and aborts it when the write passes its time limit. The recording channel checks the signal after the open and before the write, and writes no line when the signal is aborted. So a dropped write that lands after the next try adds no second line. `ntfy` and `bark` pass the signal to `fetch`. A channel that ignores the signal keeps working. The interface stays generic and the core gets no term of a channel. One sentence in the row "Channel" says it.
- #136, the wait for the advisory lock of the migrations: `migrate` sets `lock_timeout` on its connection before `pg_advisory_lock`. The limit is the same 10 seconds as the wait for a connection, and a test can set it lower through an optional argument. `migrate` sets `lock_timeout` back before the connection returns to the pool. A wait that passes the limit fails with the code of PostgreSQL (`55P03`). `connectPostgres` turns it into its error that holds no part of the address, and the wait of the start (`src/store/wait.ts`) tries again as for each other error. One sentence in the row "Record store" says it.
- #149, a short literal token: the test of the setup skill checks each place where a token goes, not only long strings. Each value after `Bearer`, after `credentials:`, and in an assignment of `ONEKNOCK_TOKEN` must be the variable `$ONEKNOCK_TOKEN` or a placeholder in angle brackets. Alertmanager reads the token from `credentials_file` only. The check of strings of 32 characters stays.
- #149, the table of defaults: a test reads the rows "urgent label" and "time limit" of the table of `skills/oneknock-setup/SKILL.md` and compares them with `on-call/configuration.json`: the label, its value, and `timeLimitSeconds`.
- #149, the option keys of step 2: a test takes the keys that step 2 names for `claude`, `jev`, `ntfy`, `bark` and `recording`. It builds a configuration with each set from the example configuration and passes it to `parseConfiguration`. Each set passes. `jev` with `outputPricePerMillion` fails, and so does `recording` with `server`.
- #150, the second run: the test of the knowledge skill checks the sentence of step 5: only the files whose sources changed are changed, and the files of new services are added.
- #154, the clause `for`: no rule has a clause `for`, so one evaluation that holds fires the alert. Choice, open to the leader: no `for`. Reason: an event reaches oneknock at the first evaluation, and oneknock (its rules, the model and the threshold) decides whether a person is needed. A wait in the detector would only delay the knock of a real fault. The choice stands in the row "Use case" of `docs/architecture.md`, and a comment in `on-call/alert-rules.yml` says it. A test checks that the file holds no `for:` and that the row states the choice.

Dropped, each with its reason:

- #133, the text of a change request uses old numbers of checks: it is no file of the repository, so this run cannot correct it, and a person corrects it on the code host.
- #135, the options `timeout` and `maxRetries` of the client: the test `an error of the package is a failure` answers 429 and 529, which the package tries again by default, and sees one request. The test of the time limit sees one request after the limit. Together they show both options by behaviour, and a read of private options of the package would tie the test to its inner form.
- #136, the Docker provider of the product test: no change of code. The job `product` of the code host covers it, and a person reads its result before the approval.
- #148, no scenario of the product test shows the new tool: the point asks a person to decide whether the limit of the runner in the intent is enough, so this run makes no decision.
- #148, the lookup of a stored hash is not in constant time: the row "HTTP endpoint" of `docs/architecture.md` and a comment in `src/http/endpoint.ts` already say so, with the reason (the key is the SHA-256 of the sent token). The leader can read it there.
- #148, the stale text of change request #148: it is no file of the repository, so a person corrects it on the code host.
- #148, the wording of check 7 that changed after the approval: `intents/**` is closed to this run, and the decision belongs to the person at the merge.
- #149, the product test passes only where Docker is present: this is a limit of the machine, not a fault of the code. The job `product` of the code host runs it.
- #150, the form of the key `generated` against version 0.3 of the format: the text of the format is not in the repository, and this run has no network. A person who reads the format confirms it.
- #150, check 2 tests the text of the skill and not a written file: a written file comes from a model and differs between runs. The test of the example folder checks the form of the files, and the manual check 10 of `intents/work-item-116.md` reads the written files.
- #150, the product test did not run on the machine of the author: the job `product` of the code host runs it.
- #154, nothing automatic proves that Prometheus loads the group: the proof needs Docker (`lab/check.ts` and `promtool`). The commands of checks 3 and 6 of `intents/work-item-118.md` run where Docker is present.
- #154, the tests read YAML with regular expressions: Node has no YAML reader, and the dependencies hold none. Adding a package changes `package.json` and `pnpm-lock.yaml`, which are closed to this run. A person decides whether to add one.

## Out of scope

- A change of the behaviour of the product that no point of the list names.
- A new scenario of the product test.
- A YAML package, a change of the dependencies, and any other file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. The text of a change request on the code host and the boxes of the issue are not files of the repository.
- A change of the default values of `on-call/configuration.json` or of the expressions of the alert rules.

## Acceptance checks

Each automatic check proves one corrected point of the list. The manual check 16 proves that each point of the list is corrected or dropped with a reason.

## Automatic checks

1. The test of the paragraph about use cases finds it by `use case` and the name of the default file, not by a phrase that a reword breaks.
   test: `tests/on-call/defaults.test.ts::the documents name the default file of the on-call use case`
2. The default file is found from a working directory outside the repository.
   test: `tests/configuration.test.ts::the default file is found from another working directory`
3. A wrong `costLimitPerDay` in the file ends the process with the exit code 1 and an error that names the field.
   test: `tests/process.test.ts::oneknock does not start with a wrong cost limit`
4. With `costLimitPerDay` and no `model`, a result that no rule decides gets the knock of no model, not the knock of the cost limit.
   test: `tests/core/result.test.ts::the cost limit has no effect without a model`
5. The retry wrapper aborts the signal of a write at its time limit, and a dropped write that lands late adds no second line to the recording file.
   test: `tests/channel/retry.test.ts::the signal of a write is aborted at its time limit`
   test: `tests/channel/recording.test.ts::a write whose signal is aborted adds no line`
6. The push channels pass the signal to the request, so an aborted signal ends the request.
   test: `tests/channel/ntfy.test.ts::an aborted signal ends the push`
   test: `tests/channel/bark.test.ts::an aborted signal ends the push`
7. The tests of the tries that exist stay green, and the core stays free of terms of a channel and of the use case.
   test: `tests/channel/retry.test.ts::a dropped write that lands late starts no try and the next try is its own write`
   test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
8. A migration that waits for the lock that a second client holds ends with an error at its limit. After the second client releases the lock, a migration runs, and a later query on the same pool has no `lock_timeout` left.
   test: `tests/store/postgres.test.ts::a migration that waits for the lock of another client ends at its limit`
9. Each place of a token in the setup skill holds the variable or a placeholder, so a short literal token fails the test.
   test: `tests/setup-agent/skill.test.ts::the skill applies nothing and keeps no token in a file`
10. The defaults of the table of the setup skill for the urgent label and the time limit equal the default file.
    test: `tests/setup-agent/skill.test.ts::the defaults of the table equal the default configuration file`
11. The option keys that step 2 of the setup skill names for each kind of model and channel pass the check of the configuration, and a key of the other kind fails.
    test: `tests/setup-agent/skill.test.ts::the option keys of step 2 pass the check of the configuration`
12. The knowledge skill says that a second run changes only the files whose sources changed and adds the files of new services.
    test: `tests/knowledge-agent/skill.test.ts::the skill changes on a second run only what is out of date`
13. No alert rule has a clause `for`, and the row "Use case" states the choice with its reason.
    test: `tests/on-call/alert-rules.test.ts::no rule has a for clause and the documents state the choice`
14. The product test keeps the answers of its scenarios. The scenario `28-retries-send-no-message-twice.json` shows that the tries of the recording channel still write each message once.
    command: `node product-test/run.ts`
15. The quality gate and the contract checks pass, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
    command: `charter-check all charter.toml`

## Manual checks

16. Each of the 23 points of the list of the issue is corrected, or the change request has a line `Dropped finding: <reason>` for it; then the leader ticks the list of the issue. who: the leader. Not automatic: the text of a change request and the boxes of the issue are not files of the repository.
