# Intent: oneknock accepts the steps of the agent, and a knock from a result holds them

Work item: #67. Approval: a person merges the change request that adds this file.

## Goal

The agent of the team sends each step to oneknock while it works on an event, and a knock that comes
from a result holds the steps of that event, so the person sees what the agent did.

## In scope

A step is one tool call of the agent with its output. It names its event with the identity and the start
time. It has two more values: `call`, the text of the tool call, and `output`, the text of its output.

- `src/core/event-store.ts`: the interface `EventStore` gets two operations, and each one takes the
  identity and the start time.
  - `addStep` takes a step and gives back true when the store knows the event, and false when it does
    not. For a known event it appends the step after the steps that it already has, whatever the state
    of the event is. For an unknown event it changes nothing.
  - `steps` gives back the steps of the event in the order of their arrival, or an empty list.
- `src/store/memory.ts`: `MemoryEventStore` has the two operations. The steps live in memory.
- `src/core/channel.ts`: a message gets an optional value `steps`, the list of the steps of its event.
  Only a knock that comes from a result has it. Each other message has no `steps`.
- `src/core/step.ts`, new: the type `Step` and the function `recordStep`. It takes a step and the store,
  and it gives back whether the event is known. It judges nothing, sends nothing and starts nothing.
- `src/core/result.ts`: a knock that comes from a result, in the two states where the state decides a
  knock, gets `steps`, read from the store after `markResult`. A quiet message gets no `steps`. The rules
  and their texts do not change.
- `src/http/endpoint.ts`: the address `POST /steps`.
  - The body is a JSON object with four values, each one text. `identity`, `startTime` and `call` are
    not empty, and `output` may be empty. A missing or wrong value gets 400 with an error that names the
    value, and nothing is stored.
  - The answer is 200 with `{"known": true}` when the step is stored. For an event that is not known the
    answer is 200 with `{"known": false}`, nothing is stored, and the endpoint gives one line to
    `writeError`, with the address, the identity and the start time.
  - A method other than POST gets 405. The limit of the body and the answer for a body that is not JSON
    are as for `/events` and `/results`.
- `product-test/scenarios/`, one new scenario with `steps`: `15-result-knock-holds-steps.json`, "a knock
  from a result holds the steps of its event". An open event that is not urgent, two steps in a known
  order, and its result with `inconclusive` true. The known answer is one knock with the rule
  `the result is marked as inconclusive`, with the text of the result and with the two steps in their
  order.
- `docs/architecture.md`:
  - The section "How the core behaves" gets one sentence: a knock that comes from a result holds the
    steps of its event, in the order of their arrival; a step for an event that is not known starts
    nothing.
  - The rows "Core", "HTTP endpoint", "Result input", "Channel" and "Record store" name the steps and
    `POST /steps`, and the row "HTTP endpoint" no longer says that the steps are planned. The row
    "Record store" says that the steps are in memory until it exists.
- `docs/product.md`, the section "Parts": the sentences about what the repository holds today change to
  the state after this work item, and name the steps.

## Out of scope

The judgement during the run of the agent, and the check of the result against the steps: later
versions. The steps in a knock at the time limit, and in a quiet message. The way of one kind of agent
to send its steps. The token of a sender. The record store: the steps live in memory until it exists. A
limit on the number or on the size of the steps. A change of a package file, of the contract, or of an
intent that is already merged.

## Acceptance checks

## Automatic checks

In checks 1 to 4 the event is open and not urgent, and the time limit is 600 seconds.

1. An event, two steps and its result with `inconclusive` true: the channel holds one knock, and its
   `steps` are the two steps in the order of their arrival.
   test: `tests/core/result.test.ts::a knock from an inconclusive result holds the steps`
2. An event, two steps and its result with `inconclusive` false: the knock with the rule
   `no model judges the result yet` holds the two steps.
   test: `tests/core/result.test.ts::a knock from a result that no rule decides holds the steps`
3. An event with no step and its result: the knock has `steps` as an empty list.
   test: `tests/core/result.test.ts::a knock from a result with no step holds an empty list`
4. A quiet message that comes from a result (the event closed, or had its knock) has no `steps`, and a
   knock at the time limit and a knock at the arrival have none.
   test: `tests/core/result.test.ts::only a knock from a result holds steps`
5. `recordStep` for an event that the store does not know gives back false, and the store holds no step.
   The same event as open after it is a new event with no steps.
   test: `tests/core/step.test.ts::a step for an event that is not known starts nothing`
6. The store in memory keeps the steps of each event apart and in the order of `addStep`, for an open
   event, a closed event and an event with a result; `steps` gives an empty list for an event with none.
   test: `tests/store/memory.test.ts::the store keeps the steps of an event in order`
7. `POST /steps` for an open event: the answer is 200 with `{"known": true}`, the channel holds nothing,
   and the store holds the step.
   test: `tests/http/endpoint.test.ts::a step is stored through the endpoint`
8. `POST /steps` for an event that is not known: the answer is 200 with `{"known": false}`, the channel
   holds nothing, and `writeError` gets one line with the identity and the start time.
   test: `tests/http/endpoint.test.ts::a step for an event that is not known gets one line`
9. Each of these bodies gets 400 with an error that names the value, and the store holds nothing: a body
   with no `identity`, with no `startTime`, with no `call`, with no `output`, with `output` as a number,
   and with an empty `call`. A step with an empty `output` is stored.
   test: `tests/http/endpoint.test.ts::a step with a missing or wrong value gets an error`
10. `GET /steps` gets 405. A body that is not JSON gets 400 and a body over the limit gets 413, and the
    store holds nothing.
    test: `tests/http/endpoint.test.ts::another method, a body that is not JSON, and a body too large on the address of steps get an error`
11. Through the endpoint: an event, two steps, and a result with `inconclusive` true give one knock that
    holds the two steps.
    test: `tests/http/endpoint.test.ts::a knock from a result through the endpoint holds the steps`
12. The two checks on the core still pass with the new file of the core.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
    test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
13. The test of the product passes with the scenarios of the folder, the new one included. The scenario
    that shows the change is `15-result-knock-holds-steps.json`.
    command: `node product-test/run.ts`
14. The two tests that run the scenarios of the repository pass with the new scenario.
    test: `tests/product-test/run.test.ts::the command passes on the scenarios of the repository`
    test: `tests/product-test/run.test.ts::the two first scenarios pass`
15. The quality checks pass, and the checks of the earlier intents stay as they are.
    command: `pnpm typecheck && pnpm test`

## Manual checks

None.
