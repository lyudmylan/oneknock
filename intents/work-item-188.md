# Intent: the README shows the result of the lab run

Work item: #188. Approval: a person merges the change request that adds this file.

## Goal

The README shows the result of the lab run. The repository publishes the result of the real lab run of the first version as it is: the count of false positives, the count of false negatives, the wrong run with its cause, and the limits of the run. A reader of `README.md` sees what the lab showed and what it did not show.

## In scope

- **A new part of `README.md`** with the heading `### The result of the lab run of 2026-12-17`, on a line of its own, placed right after the part "Run the lab scenarios" and inside the part "Start the lab". It holds only the facts of the issue, as they are, with no number rounded or left out:
  - **The run.** Date 2026-12-17, commit `1bebeed` of `main`. Six scenarios, 3 runs each, 18 runs; each scenario started in a clean lab. The agent: Claude Code with the model `claude-opus-5-5`. The model that judges: `claude-haiku-5-5`, thinking off, threshold 0.5. The lab service: faultline 0.2.0. 9 runs have the known answer "a person is needed" (`person`) and 9 have "no person is needed" (`no-person`).
  - **The counts.** False negatives: 0. False positives: 1. Right runs: 17 of 18. Scenarios right in each of their 3 runs: 5 of 6.
  - **A plain sentence on the limit of zero**: the limit holds for false negatives and does not hold for false positives, because one knock in 18 runs did not need a person. So the first version is not done by the measure of `docs/product.md`, and the line "The first version is in progress." of the part "State" stays as it is.
  - **A table with one row for each scenario**: the scenario, its known answer, the action of each of its 3 runs, what decided it, and the numbers of the model:
    - `d1` (one product fails), person needed: knock in 3 of 3, by the model, 0.97, 0.97, 0.95.
    - `d2` (an order with one product fails), person needed: knock in 3 of 3, by the model, 0.97, 0.96, 0.97.
    - `downtime` (full stop), person needed: knock in 3 of 3, by the rule "an urgent event gets a knock", no model.
    - `healthy`, no person needed: no alert and no message in 3 of 3.
    - `short-chaos-failures`, no person needed: quiet message in 3 of 3, by the model, 0.10, 0.12, 0.05; in each run the agent reported that the fault had stopped.
    - `short-chaos-latency`, no person needed: right in 2 of 3. Run 1: no alert fired, no message. Run 2: knock, model 0.60. Run 3: quiet message, model 0.35.
  - **The wrong run** (`short-chaos-latency`, run 2): the agent saw that chaos mode was off; its report was not sure (the cause has probably stopped, but no product request came after it to show that answers are fast again). The instruction for the model says that a person is needed when the result is unclear or only guesses; the model gave 0.60, above the threshold 0.5, and oneknock knocked. In run 3 the report was almost the same and the model gave 0.35. So for a result that is not sure, the number of the model lies near the threshold, and the action can differ from run to run.
  - **The three limits of the run**, as a numbered list: (1) run 1 of `short-chaos-latency` fired no alert, so it is right but did not test the judgement; the mean answer time was near the limit of 1 second of the alert rule, so the alert does not fire each time. (2) In run 2 and run 3 of both short faults, the alert started 2 to 4 seconds before the fault ended, because the measurement existed from run 1; in each of these runs the agent still read the lab after the fault was off. (3) In `short-chaos-latency`, the restart of the lab service between run 2 and run 3 raised `TargetDown`, and oneknock knocked by the urgent rule; the scenario command leaves this knock out of run 3 because the alert started before the run. It is a knock that the lab itself caused, and the counts do not hold it.
  - **The earlier runs** with 3 runs of each scenario, one line each: 2026-12-16, commit `ffe6f7b`: 15 of 18 right, 3 false positives, 0 false negatives; two knocks came from the restart of the lab service (corrected by #183), one from the model on a short slowness. 2026-12-16, commit `bb8a63e`: 15 of 18 right, 3 false positives, 0 false negatives; in each of the 3 the agent read the lab while the short fault was still on (corrected by #186).
  - **How to repeat the run**: the steps of "Start the lab" (start the five parts, start the agent of the lab with `node lab/agent.ts`), then the command that the part "Run the lab scenarios" already gives, `node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3`, at the commit of the run. The part says that the numbers of the model can differ from one run to the next, so a repeat can give another action for a result that is not sure.
  - **Where the evidence is**: the records, the logs and the text of each result of the agent stay with a person and are not in the repository.
- **The sentence "The published result of the first version comes later, from runs with the agent and a model."** in the part "Run the lab scenarios" goes. In its place, one sentence points to the new part.
- **The opening of `README.md`**: after the paragraph that says that the repository publishes both counts as they are, one sentence gives the two counts of the run of 2026-12-17 (0 false negatives, 1 false positive in 18 runs) and points to the new part.
- **`docs/product.md` and `docs/architecture.md`**: only a sentence that says that the published result is still to come changes, to point to the part of the README. Today no such sentence is known in either file; the developer checks both and names in the plan each sentence that changes, or that none does. The limit of zero and the definition of "done" of the first version (`docs/product.md`, "The first version ... is done when ...") do not change.
- **A test of the documents** in `tests/lab/documents.test.ts`, as the acceptance checks list.

## Out of scope

- A change of code (`src/**`, `lab/*.ts`), of a scenario of `lab/scenarios/`, of an alert rule, of the threshold, of the instruction for the model, or of any value of `lab/configuration.json` or `on-call/configuration.json`.
- A change of the limit of zero in `docs/product.md`, and of the line "The first version is in progress." of `README.md`.
- A correction of the wrong run or of the three limits: each is a work item of its own, if the leader opens one.
- The evidence files of the run (records, logs, the text of each result of the agent). A person holds them; they do not go into the repository.
- A new lab run.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Part of the group #12.

## Acceptance checks

Each check proves one sentence of the goal or of the scope. Check 1 proves the counts, the run and the sentence on the limit of zero. Check 2 proves the table of the scenarios. Check 3 proves the wrong run and the three limits. Check 4 proves how to repeat the run, the earlier runs and the evidence. Check 5 proves that the sentence "comes later" is gone from the three documents, that the opening points to the part, and that the limit of zero is kept. Check 6 proves that the behaviour does not change and the gates pass. Check 7 is the reading of a person against the evidence.

## Automatic checks

1. The part `### The result of the lab run of 2026-12-17` of `README.md` names the date, the commit `1bebeed`, the six scenarios with 3 runs each and 18 runs, the agent `claude-opus-5-5`, the model `claude-haiku-5-5` with thinking off and threshold 0.5, faultline 0.2.0, false negatives 0, false positives 1, 17 of 18 right runs, 5 of 6 scenarios right in each run, and a sentence that the limit of zero holds for false negatives and does not hold for false positives.
   test: `tests/lab/documents.test.ts::the README publishes the counts of the lab run of 2026-12-17 and says that the limit of zero does not hold for false positives`
2. The part has one row for each of the six scenarios of `lab/scenarios/`, each with its known answer, what decided it, and the numbers of the model as the facts give them: 0.97, 0.97, 0.95 for `d1`; 0.97, 0.96, 0.97 for `d2`; the urgent rule for `downtime`; no message for `healthy`; 0.10, 0.12, 0.05 for `short-chaos-failures`; and for `short-chaos-latency` no alert in run 1, 0.60 with a knock in run 2, 0.35 in run 3.
   test: `tests/lab/documents.test.ts::the README result of the lab run has one row for each scenario with its action and the numbers of the model`
3. The part names the wrong run, `short-chaos-latency` run 2, with the report of the agent that was not sure, the instruction for the model on an unclear result, the numbers 0.60 and 0.35 against the threshold 0.5, and the three limits: no alert in run 1, the alert that started 2 to 4 seconds before the end of the fault, and the knock of `TargetDown` after the restart that the counts do not hold.
   test: `tests/lab/documents.test.ts::the README result of the lab run names the wrong run with its cause and the three limits of the run`
4. The part gives the command `node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3` and `node lab/agent.ts`, the two earlier runs with commits `ffe6f7b` and `bb8a63e` and their counts, and says that the evidence files stay with a person and are not in the repository.
   test: `tests/lab/documents.test.ts::the README result of the lab run says how to repeat it, the earlier runs and where the evidence is`
5. No text of `README.md`, `docs/product.md` or `docs/architecture.md` holds "The published result of the first version comes later". The opening of `README.md` gives 0 false negatives and 1 false positive and points to the new part. `docs/product.md` still says that the limit for each error is zero and that the first version is done when the count of each error is zero, and `README.md` still says "The first version is in progress."
   test: `tests/lab/documents.test.ts::the documents no longer say that the result of the lab comes later and keep the limit of zero`
6. The behaviour of the product does not change. The change is in the documents and a test of them only, so no scenario of the product test shows it. The product test passes and keeps the answers of all its scenarios. The tests of today, the quality gate and the contract checks pass, also the text checks of `README.md`, `docs/product.md` and `docs/architecture.md`.
   command: `node product-test/run.ts`
   command: `pnpm test`
   command: `charter-gate quality --contract charter.toml`
   command: `charter-check all charter.toml`

## Manual checks

7. Each number and each statement of the new part matches the evidence of the run of 2026-12-17: the result file, the records, the logs and the text of each result of the agent. drafted by the agent, reviewed by an agent that is not the author, confirmed by the leader, who holds the evidence files. Not automatic: the evidence files are not in the repository, and a run of an agent cannot read them.
