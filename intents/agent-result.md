# Intent: oneknock accepts the result of the agent, and a result ends the wait for the time limit

Work item: #61. Approval: a person merges the change request that adds this file.

## Goal

oneknock accepts the result of the agent of the team for an event and judges at the result with rules,
so a result ends the wait for the time limit.

## In scope

A result names its event with the identity and the start time. It has two more values: `inconclusive`,
true when the agent marks its result as inconclusive, and `text`, the text of the result. From this work
item on, an event waits while it is open, has no knock and has no result.

- `src/core/event-store.ts`: the interface `EventStore` gets two operations, and each one takes the
  identity and the start time.
  - `markResult` gives back the state that the event had before the call, as one of five texts. They are
    tried in this order: `unknown` for an event that the store does not know, `has result`, `closed`,
    `knocked`, `waiting`. For `closed`, `knocked` and `waiting` it stores that the event has its result.
    For `unknown` and `has result` it changes nothing.
  - `unmarkResult`: the event has no result again.
  - `waitingSince` and `markKnocked` follow the new meaning of "waits": an event with a result is not in
    the list, and `markKnocked` returns false for it.
- `src/store/memory.ts`: `MemoryEventStore` has the two operations.
- `src/core/channel.ts`: a message gets an optional value `text`. A message that comes from a result
  holds the text of the result. Each other message has no `text`.
- `src/core/result.ts`, new: the type `Result` and the function `judgeResult`. It takes a result, the
  channel and the store, and it calls `markResult` first. It gives back the state before the call and
  the message, if one was sent. The state decides:
  - `unknown`: no message. The call starts nothing.
  - `has result`: no message. A second result for one event starts nothing.
  - `closed`: one quiet message with the rule `the event closed before the result`.
  - `knocked`: one quiet message with the rule `the event got its knock before the result`. The knock
    came at the arrival or at the time limit. So one event gets one knock at most.
  - `waiting` and `inconclusive` true: one knock with the rule `the result is marked as inconclusive`.
  - `waiting` and `inconclusive` false: one knock with the rule `no model judges the result yet`. This
    holds until the judgement of the model exists.
  - The four rule texts are constants of the file.
  - When the channel fails, the core calls `unmarkResult` and passes the failure on. So the same result
    is judged again at its next call, and the event waits again until then.
- `src/http/endpoint.ts`: the address `POST /results`.
  - The body is a JSON object with four values. `identity`, `startTime` and `text` are text that is
    not empty, and `inconclusive` is true or false. A missing or wrong value gets 400 with an error
    that names the value, and nothing is judged.
  - The answer is 200 with `{"message": <level>}`, or with null when no message was sent.
  - For the state `unknown` the endpoint also gives one line to `writeError`, with the address, the
    identity and the start time.
  - A failure of the channel gets 500 with `{"error": "the channel failed"}`. A method other than POST
    gets 405. The limit of the body and the answer for a body that is not JSON are as for `/events`.
- `product-test/run.ts`: a scenario can hold `steps` in place of `events`.
  - A step is a call, with `path` and `body`, or a wait, with `waitMs`. The runner does the steps in
    the order of the list. Each call must get the answer 200.
  - A scenario that holds `events` and `steps`, or none of the two, fails with a reason.
  - `settings`, and `waitMs` after the last step, work as today.
- `product-test/scenarios/`, four new scenarios with `steps`. Each event in them is open, and it is not
  urgent if the scenario names no other. Each result has `inconclusive` false if the scenario names no
  other. The message of a result holds the text of that result.
  - `11-result-ends-the-wait.json`: "a result ends the wait for the time limit". The time limit is 1
    second. An event, its result, and a wait of 3000 milliseconds. The known answer is one knock with
    the rule `no model judges the result yet`.
  - `12-inconclusive-result-knock.json`: "a result that is marked as inconclusive gets a knock". An
    event and its result with `inconclusive` true. The known answer is one knock with the rule
    `the result is marked as inconclusive`.
  - `13-late-result-quiet-message.json`: "a result after the knock of the time limit gets a quiet
    message". The time limit is 1 second. An event, a wait of 3000 milliseconds, and its result. The
    known answer is the knock of the time limit, and then one quiet message with the rule
    `the event got its knock before the result`.
  - `14-result-for-urgent-event.json`: "a result for an urgent event gets a quiet message". An urgent
    event and its result. The known answer is the knock of the event, and then one quiet message with
    the rule `the event got its knock before the result`.
- `docs/architecture.md`:
  - The section "How the core behaves" gets three sentences. A result for an event that has its knock
    gets a quiet message and no second knock. A second result for one event starts nothing. Until the
    judgement of the model exists, a result that no rule decides gets a knock.
  - The row "Core" names the judgement at the result. The row "HTTP endpoint" names the address
    `POST /results` and its answers. The row "Result input" says that the plain form exists and that
    the way of each kind of agent is planned. The row "Channel" names the value `text` of a message.
    The row "Test of the product" names the steps of a scenario.
- `docs/product.md`, the section "Parts": two sentences say what the repository holds today, and they
  change to the state after this work item.
  - In the item on the core: "Its first code judges an event with one rule, and it judges at the time
    limit and at the result with rules. The rest is not built yet."
  - In the last paragraph: "The repository holds the first code of the core, an HTTP endpoint for
    events and results that reads the format of Alertmanager, a store of events in memory and a
    recording channel today, and oneknock starts as one process."

## Out of scope

The way of one kind of agent to send its result, and how that agent marks a result as inconclusive: a
later work item. The judgement of the model. The steps of the agent. The token of a sender. A result
for an event that is not known, in the record store: it comes with the record store, and the line on the
error output is in scope. The text of a result in a push to a phone. A second try of a failed message by
oneknock itself. A change of a package file, of the contract, or of an intent that is already merged.

## Acceptance checks

## Automatic checks

In checks 1 to 10 each event is open and not urgent, if the check names no other. The time limit is 600
seconds, and the event arrives at the time T.

1. An event and its result with `inconclusive` true: the channel holds one knock with the rule
   `the result is marked as inconclusive` and with the text of the result.
   test: `tests/core/result.test.ts::a result that is marked as inconclusive gets a knock`
2. An event and its result with `inconclusive` false: the channel holds one knock with the rule
   `no model judges the result yet`.
   test: `tests/core/result.test.ts::a result that no rule decides gets a knock until the model exists`
3. An event and its result: a check of the time limit at T plus 600 seconds sends nothing.
   test: `tests/core/result.test.ts::a result ends the wait for the time limit`
4. An urgent event with its knock, and its result with `inconclusive` true: the second message is a
   quiet message with the rule `the event got its knock before the result` and with the text.
   test: `tests/core/result.test.ts::a result for an event that has its knock gets a quiet message`
5. An event, a check of the time limit at T plus 600 seconds, and its result: the second message is a
   quiet message with the rule `the event got its knock before the result`.
   test: `tests/core/result.test.ts::a result after the knock of the time limit gets a quiet message`
6. An event as open and then as closed, and its result: the channel holds one quiet message with the
   rule `the event closed before the result`.
   test: `tests/core/result.test.ts::a result for a closed event gets a quiet message`
7. A result for an event that the store does not know: no message, and the state is `unknown`. The same
   event as open after it is a new event that waits.
   test: `tests/core/result.test.ts::a result for an event that is not known starts nothing`
8. An event and two results for it: the channel holds one message, and the state of the second call is
   `has result`.
   test: `tests/core/result.test.ts::a second result for one event starts nothing`
9. Two calls with the same result start at the same time, with a channel that answers after a pause: the
   channel holds one message.
   test: `tests/core/result.test.ts::two results at the same time give one message`
10. A channel that fails at the first message and works after it: the first call with a result fails,
    and a check of the time limit at T plus 600 seconds finds the event in the list of the store. The
    second call with the same result sends one knock.
    test: `tests/core/result.test.ts::a result whose message failed is judged again`
11. The store in memory. `markResult` gives each of the five texts for an event in that state. An event
    with a result is not in the list of `waitingSince`, and `markKnocked` returns false for it. After
    `unmarkResult` the event is in the list again.
    test: `tests/store/memory.test.ts::the store keeps that an event has its result`
12. `POST /results` for an event that waits, with `inconclusive` true: the answer is 200 with
    `{"message": "knock"}`, and the channel holds the knock with the text of the result.
    test: `tests/http/endpoint.test.ts::a result gets its judgement through the endpoint`
13. Each of these bodies gets 400 with an error that names the value, and the channel holds nothing: a
    body with no `identity`, with no `startTime`, with no `inconclusive`, with no `text`, with
    `inconclusive` as text, and with an empty `text`.
    test: `tests/http/endpoint.test.ts::a result with a missing or wrong value gets an error`
14. `POST /results` for an event that is not known: the answer is 200 with `{"message": null}`, and
    `writeError` gets one line with the identity and the start time.
    test: `tests/http/endpoint.test.ts::a result for an event that is not known gets null and one line`
15. A channel that fails at the first message: `POST /results` gets 500. The same call again gets 200
    with `{"message": "knock"}`.
    test: `tests/http/endpoint.test.ts::a failed message of a result gets the answer 500`
16. `GET /results` gets 405.
    test: `tests/http/endpoint.test.ts::another method on the address of results gets an error`
17. A scenario with three steps, a call to one address, a wait of 300 milliseconds and a call to another
    address: the process gets the two calls at their addresses in this order, and the second call comes
    300 milliseconds or more after the first one.
    test: `tests/product-test/run.test.ts::a scenario does its steps in order`
18. A scenario with `events` and `steps`, and a scenario with none of the two: each fails with a reason.
    test: `tests/product-test/run.test.ts::a scenario holds events or steps`
19. The two checks on the core still pass with the new file of the core.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
    test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
20. The test of the product passes with the scenarios of the folder, the four new ones included.
    command: `node product-test/run.ts`
21. The two tests that run the scenarios of the repository pass with the four new scenarios.
    test: `tests/product-test/run.test.ts::the command passes on the scenarios of the repository`
    test: `tests/product-test/run.test.ts::the two first scenarios pass`
22. `POST /results` with a body that is not JSON gets 400, and with a body over the limit it gets 413,
    as `POST /events` does. The channel holds nothing.
    test: `tests/http/endpoint.test.ts::a result with a body that is not JSON or too large gets an error`
23. A scenario with `steps`, with `settings` and with a `waitMs` of 1000, and a process that writes its
    message 300 milliseconds after a call: the process has the settings in its environment, and the
    scenario passes.
    test: `tests/product-test/run.test.ts::a scenario with steps keeps its settings and its wait`

The checks of the earlier intents stay as they are and still pass with `pnpm test`.

The scenarios of the test of the product that show this work item are the four new ones:
`11-result-ends-the-wait.json`, `12-inconclusive-result-knock.json`,
`13-late-result-quiet-message.json` and `14-result-for-urgent-event.json`.

## Manual checks

None.
