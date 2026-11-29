# Intent: oneknock accepts an event in the format of Alertmanager

Work item: #58. Approval: a person merges the change request that adds this file.

## Goal

oneknock accepts a call in the format of Alertmanager and judges each alert of the call as one event, so
the monitoring of a team sends its alerts to oneknock with no part in between.

## In scope

An event format reads the body of one call and gives the events of that call, each with the four values
that `docs/architecture.md` names. One call of Alertmanager holds a group: the value `version` with the
text `4`, the list `alerts`, and more values. Each item of `alerts` holds the values `status`, `labels`,
`annotations`, `startsAt`, `endsAt`, `generatorURL` and `fingerprint`.

- `src/format/event-format.ts`, new, outside the core: the interface `EventFormat` with one function,
  `read`. It takes the body of a call after the JSON parse. It gives back the list `events`, or the
  text `error`.
- `src/format/alertmanager.ts`, new: the function `alertmanagerFormat`. It takes two options,
  `urgentLabel` and `urgentValue`, and it gives back an `EventFormat`.
  - The body must be an object with `version` equal to the text `4` and with a list `alerts`. Each
    other body is an error.
  - Each item of `alerts` gives one event, in the order of the list. An empty list gives no event and
    no error.
  - The map of an item: `fingerprint` is the identity. `startsAt` is the start time. The status `firing`
    is the state open, and the status `resolved` is the state closed. The event is urgent when the
    label with the name `urgentLabel` has the value `urgentValue`. An item with no such label is not
    urgent.
  - An item is faulty when it is no object, when its status is not one of the two, when `fingerprint`
    or `startsAt` is missing or is not text or is empty, or when `labels` is no object.
  - One faulty item makes the whole call an error, and the call gives no event. The error names the
    position of the item in the list, from 1, and the reason.
  - The format reads no other value of the call.
- `src/first-format.ts`, new: the first map as data, until the configuration of a team exists. It holds
  one format under the name `alertmanager`, with the label `severity` and the value `critical`.
- `src/http/endpoint.ts`: the options of the endpoint get an optional value `formats`, a map from a
  name to an `EventFormat`. The file names no format: it knows only the names in the options.
  - `POST /events/<name>` with a name of the map: the endpoint reads the body with this format.
  - When the format gives an error, the answer is 400 with this error, and nothing is judged.
  - Else the endpoint gives each event to the core, in order, with one time of arrival for the whole
    call. The answer is 200 with `{"messages": [...]}`: for each event the level of its message, or
    null.
  - When the channel fails for an event, the endpoint goes on with the next events, and the answer at
    the end is 500 with `{"error": "the channel failed"}`. So the same call again sends the knock that
    failed, and no second message for the other events.
  - A name that the map does not hold gets 404. A method other than POST gets 405. The limit of the
    body and the answer for a body that is not JSON stay as they are for `POST /events`.
  - `POST /events` with the four values stays as it is.
- `src/main.ts`: the endpoint gets the formats of `src/first-format.ts`.
- `product-test/run.ts`: a scenario can hold one more optional value, `path`. The runner sends each
  item of `events` as the body of one call to this address. Without it the address is `/events`.
- `product-test/scenarios/`, two new scenarios. Each one has the `path` `/events/alertmanager`, and each
  call holds each value that the first paragraph of this section names.
  - `09-alertmanager-group.json`: "a group in the format of Alertmanager gets a knock for its severe
    alert". One call with two firing alerts: the first has the label `severity` with `critical`, and
    the second has it with `warning`. The known answer is one knock with the rule
    `an urgent event gets a knock`. Its identity is the fingerprint of the first alert, and its start
    time is the `startsAt` of that alert.
  - `10-alertmanager-resolved.json`: "a resolved alert closes its event, and the time limit gives no
    knock". It sets `ONEKNOCK_TIME_LIMIT_SECONDS` to `1` and `waitMs` to 3000. Two calls: a group with
    one firing alert with `warning`, and then a group with the same alert as resolved. The known answer
    is no message.
- `docs/architecture.md`:
  - The row "Event format" names the interface, the format of Alertmanager and the first map. It gives
    one choice with its reason: one faulty alert refuses the whole call, so a call has one result and
    no part of a group is judged alone.
  - The row "HTTP endpoint" names the address `POST /events/<name>` and its answers. The row "Test of
    the product" names the value `path` of a scenario.
- The change request has the line `No document change: the product document states this behaviour`.

## Out of scope

The token of a sender, and a format that follows from the token. The configuration of a team: the label
and the value for urgent stay in the first map until then. A group that Alertmanager cut with
`max_alerts`: the value `truncatedAlerts` is not read. The labels and the annotations of an alert in
the text of a knock. The lines for the configuration file of Alertmanager: they come with the setup of
a team. A second format. A change of a package file, of the contract, or of an intent that is already
merged.

## Acceptance checks

## Automatic checks

In checks 1 to 5 the format has the label `severity` and the value `critical`, if the check names no
other.

1. A call with a firing alert with `critical` and a resolved alert with `warning` gives two events in
   this order. The first is open and urgent, and the second is closed and not urgent. Each has the
   fingerprint of its alert as the identity and its `startsAt` as the start time.
   test: `tests/format/alertmanager.test.ts::a group gives one event for each of its alerts`
2. A format with the label `priority` and the value `p1`: an alert with this label and this value is
   urgent. An alert with `severity` of `critical` and no label `priority` is not urgent.
   test: `tests/format/alertmanager.test.ts::the label and the value of the options decide urgent`
3. Each of these bodies gives an error and no event: a list, a text, an object with no `version`, an
   object with the `version` `3`, an object with no `alerts`, an object where `alerts` is no list.
   test: `tests/format/alertmanager.test.ts::a call that is not in the format gives an error`
4. A call with one right alert and one faulty alert gives an error that names the position 2, and no
   event. The test tries each kind of faulty item that the scope names.
   test: `tests/format/alertmanager.test.ts::one faulty alert makes the whole call an error`
5. A call with an empty list `alerts` gives no event and no error.
   test: `tests/format/alertmanager.test.ts::a call with an empty list gives no event`
6. The first map holds a format with the name `alertmanager`. With it, a firing alert with `severity` of
   `critical` is urgent, and one with `warning` is not.
   test: `tests/first-format.test.ts::the first map names the label severity and the value critical`
7. `POST /events/alertmanager` with a firing alert with `critical` and a firing alert with `warning`:
   the answer is 200 with `{"messages": ["knock", null]}`. The channel holds one knock, with the
   fingerprint and the `startsAt` of the first alert.
   test: `tests/http/endpoint.test.ts::a call in a format gets one judgement for each event`
8. A call that the format refuses gets 400 with the error of the format. The channel holds no message,
   and the store holds no event.
   test: `tests/http/endpoint.test.ts::a call that the format refuses starts nothing`
9. A call with two urgent alerts, and a channel that fails for the first message only: the answer is
   500, and the channel holds the knock of the second alert. The same call again gets 200 with
   `{"messages": ["knock", null]}`, and the channel holds two knocks.
   test: `tests/http/endpoint.test.ts::a failed knock in a call does not stop the other events`
10. A call with two alerts that are not urgent, and a `now` that gives a later time at each of its
    calls: the store holds both events with the first time.
    test: `tests/http/endpoint.test.ts::the events of one call have one time of arrival`
11. `POST /events/other`, where the map holds no such name, gets 404. `GET /events/alertmanager` gets
    405.
    test: `tests/http/endpoint.test.ts::an unknown format or another method gets an error`
12. A scenario with a `path`: the runner sends its calls to this address. A scenario with no `path`: the
    runner sends them to `/events`.
    test: `tests/product-test/run.test.ts::a scenario names the address of its calls`
13. The two checks on the core still pass.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
    test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
14. The file of the endpoint names no format.
    command: `sh -c '! grep -qi alertmanager src/http/endpoint.ts'`
15. The test of the product passes with the scenarios of the folder, the two new ones included.
    command: `node product-test/run.ts`

The checks of the earlier intents stay as they are and still pass with `pnpm test`.

The scenarios of the test of the product that show this work item are the two new ones:
`09-alertmanager-group.json` and `10-alertmanager-resolved.json`.

## Manual checks

None.
