# Intent: a knock at the time limit holds the steps of its event

Work item: #83. Approval: a person merges the change request that adds this file.

## Goal

A knock at the time limit holds the steps that the agent sent for its event until that moment, so the
person sees what the agent did.

## In scope

Part of the group #6. A knock that comes from a result already holds the steps of its event (`src/core/result.ts`);
the knock at the time limit does the same.

- `src/core/time-limit.ts`: `judgeTimeLimit` reads the steps of an event from the store after it marks the
  event as knocked, and puts them in the value `steps` of the knock, in the order of their arrival, as
  they came, with no text of oneknock about them.
  - An event with no step gets its knock as today: the knock has no value `steps`. (The knock from a
    result holds an empty list in this case; the knock at the time limit stays as it was, so no knock
    that exists today changes.)
  - When the read of the steps fails, the core unmarks the event, puts the message in `failed`, and goes
    on with the next event, as it does for a failed send. So the next check sends the knock.
- `tests/core/time-limit.test.ts`: the new tests of the checks below.
- `product-test/scenarios/`: one new scenario, `18-time-limit-knock-holds-steps.json`: an open event that
  is not urgent, two steps with `/steps`, no result, the time limit `1` second and `waitMs` of 3000. The
  known answer is one knock with the rule `the time limit passed with no result` and the two steps in
  order. The scenario `06-time-limit-knock.json` stays as it is and shows the event with no step.
- `docs/architecture.md`: the section "How the core behaves" says that a knock at the time limit holds the
  steps of its event, in the order of their arrival, and holds none when the event has no step; the rows
  "Core" and "Channel" say it too (the value `steps` of a message comes from a result and from the time
  limit). The sentence about a step that arrives after the knock stays true: it starts no new message.
- `docs/product.md`: the parts say that a knock at the time limit holds the steps as a knock from a result
  does.

## Out of scope

The steps in a quiet message. A step that arrives after the knock of the time limit: it starts no new
message. A text of oneknock about the steps: oneknock writes no brief, and a knock holds the steps as they
came (decision in the group #6). The way of one kind of agent to send its steps. A change of the
interface `EventStore`, of the endpoint, of the settings, or of a file that a run with no person cannot
change (`charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`,
`package.json`, `pnpm-lock.yaml`).

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. An open event with two steps and no result: the knock at the time limit holds the two steps, in the
   order of their arrival.
   test: `tests/core/time-limit.test.ts::a knock at the time limit holds the steps of its event`
2. An open event with no step: the knock at the time limit has no value `steps`, as today.
   test: `tests/core/time-limit.test.ts::a knock at the time limit for an event with no step holds no steps`
3. Two events wait, and only the first has steps: each knock holds the steps of its own event.
   test: `tests/core/time-limit.test.ts::each knock at the time limit holds only the steps of its own event`
4. A step that arrives after the knock of the time limit starts no new message.
   test: `tests/core/time-limit.test.ts::a step after the knock at the time limit starts no message`
5. A store whose read of the steps fails once: the first check sends nothing and gives the message in
   `failed`, the next check sends the knock with the steps.
   test: `tests/core/time-limit.test.ts::a failed read of the steps is tried again at the next check`
6. The checks of the time limit that exist stay green, and the core still imports nothing outside the
   core and holds no on-call term.
   test: `tests/core/time-limit.test.ts::an event with no result gets a knock when the time limit passes`
   test: `tests/core/boundary.test.ts::the core imports no file outside the core`
   test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
7. The test of the product passes with the scenarios of the folder: the new scenario
   `18-time-limit-knock-holds-steps.json` shows the knock at the time limit with its steps, and
   `06-time-limit-knock.json` shows the knock with no step.
   command: `node product-test/run.ts`
8. The two tests that run the scenarios of the repository pass with the new scenario.
   test: `tests/product-test/run.test.ts::the command passes on the scenarios of the repository`

## Manual checks

None.
