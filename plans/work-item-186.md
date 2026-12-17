# Plan: each short fault of the lab ends before its alert can fire (#186)

Intent: `intents/work-item-186.md`, checks 1 to 6 (check 7 is the manual run of a person).

## The way

Each short fault sends its bad requests in two bursts: one right after `start`, and one a pause later, and then
`end` at once. The first burst gives the series of the bad answers its first sample in Prometheus, and that
sample is not counted in a rate, because `rate()` needs two samples of a series. The pause is longer than one
scrape (5 seconds), so at least one scrape falls in it, and the samples of the pause are equal, so the rate is 0
and no rule fires. The sample that shows the second burst is read after `end`, so the evaluation that fires the
alert, and its `startTime`, come after `end`.

### The format change

Today `requests` is sent at each interval of the command (`--interval-ms`, 1000 ms by default), so a short fault
cannot hold a pause of 5 seconds with no request. A short fault gets an optional field `intervalMs`: a whole number
above 0, the pause between the repeats of `requests` while the fault is on. After the stop, `after` uses the
interval of the command, as today. The field is allowed only in a `short-fault` scenario; a wrong value stops the
run with exit code 1, an error that names the file and the field, and no result file. A file without the field
behaves as today.

The step between the second burst and `end`: `stopAfterMs` is `intervalMs` plus 1, so after the second burst the
command makes one pause of 1 ms (the pause that reaches the stop) and then sends `end`. A pause that reaches the stop
comes right after the requests, with no read of the record before it: on the real lab a read of the record is a
`docker compose exec`, which takes a part of a second, and during it a scrape could see the second burst while the
fault is on. A knock is then seen at the next read, one step later; the guard sends `end` in each case. This holds
for each short fault; for a file without `intervalMs` the requests, the pauses and `end` are the same as today, only
that one read moves to after `end`.

### The values

Both: `intervalMs` 6500 and `stopAfterMs` 6501. The pause is one scrape interval of 5000 ms plus a margin of 1500
ms. Reason of the margin: the scrapes of Prometheus are not exactly 5 seconds apart, and the margin of at least 1
second of the intent leaves room for that; 1500 ms keeps the whole fault short.

`short-chaos-failures`: `requests` holds 10 entries `GET /products/1`, `after` stays one `GET /products/1`.
`short-chaos-latency`: `requests` holds one `GET /products/1`, and no `after`. One entry only, because the command
sends the entries of a burst one after the other, and a second slow answer of 3 seconds would end 3 seconds after
the first; a scrape between them would see a part of the second burst while the fault is on.

### Timeline of `short-chaos-failures` (t in seconds from the answer of `start`)

- t = 0: chaos mode on (`failure_rate` 1.0, `error_status` 503); first burst: 10 answers 503, done in well under 1
  second. The series `status="503"` exists from here.
- 0 to 6.5: the pause of 6500 ms. At least one scrape falls in it and reads the value 10: the first sample, not
  counted in a rate. Each later scrape of the pause reads 10 too, so the rate is 0.
- t = 6.5: second burst, 10 answers 503 (the counter goes to 20), the pause of 1 ms, then `end`
  (`POST /chaos/disable`); `faultEndedAt` is taken after its answer. Then `after` sends one `GET /products/1` (200)
  each second.
- The earliest scrape that reads 20 is the first one after the second burst, at most 5 seconds after `end`; the
  evaluation that fires `ServerErrorShareHigh` comes at or after it, at most 5 seconds later: between about 6.5 and
  16.5. Alertmanager waits `group_wait` 1 second, so the alert reaches oneknock and the agent at 7.5 or later.
- How long it fires: the 503 counter shows an increase while a sample of the value 10 is in the window of one
  minute. The last such sample is the last scrape before the second burst, at 1.5 or later, so the alert holds
  until 61.5 or later: at least 55 seconds after `end`.
- The count: in the window, the 503 increase is 10. The 200 answers of `after` are 1 each second, and the series
  `status="200"` gets its first sample only after `end`, so at most 55 of them count by 55 seconds after `end`. The
  share is at least 10 / (10 + 40) = 20 percent at 40 seconds after `end`, and at least 10 / (10 + 55), about 15
  percent, at the end of the window: above 5 percent, also with the extrapolation of `rate()` and a few reads of the
  agent. So the result of the agent (14 to 24 seconds, plus `group_wait`, one scrape and one evaluation) comes while
  the alert fires.

### Timeline of `short-chaos-latency`

- t = 0: chaos mode on (`failure_rate` 0, `extra_latency_ms` 3000); first burst: one `GET /products/1`, its
  answer comes at about 3. A request counts in `http_request_duration_seconds_*` only when it has ended, so the
  series of `/products/1` exists from about 3.
- 3 to 9.5: the pause of 6500 ms. At least one scrape reads count 1, sum 3: the first sample.
- 9.5: the second burst, one `GET /products/1`; it is in flight until about 12.5, and the scrapes until then still
  read count 1. At 12.5 its answer comes (count 2, sum 6), the pause of 1 ms, then `end`; `faultEndedAt`.
- The earliest scrape that reads count 2 is after `end`; the evaluation that fires `MeanAnswerTimeHigh` (mean 3
  seconds) is between about 12.5 and 22.5, and the alert reaches oneknock 1 second after it.
- How long it fires: until the last sample of count 1 (a scrape at 7.5 or later) leaves the window, so until 67.5
  or later, at least 55 seconds after `end`. No `after`, for the reason in `README.md`.
- A limit that the leader sees: with one slow answer in the window, two fast reads of the agent on a path that is not
  `/metrics` or `/health` bring the mean below 1 second and close the event before the result. Today 5 slow answers
  held it. The manual check shows whether the model judges the runs.

### When the lab service already had the series at its restart

With this way, the alert would fire during the pause: the first burst would then show as an increase from 0 at the
first scrape after it, while the fault is on. The fields of the result show that case (a start time of an alert
before `faultEndedAt`), and the manual check finds it.

### The result

Each run of a `short-fault` scenario gets two fields in `runs`: `faultEndedAt`, the time after the answer of the
last `end` request (also when the guard sent it after a knock, a short wait or a failure), as an ISO 8601 text in UTC,
and `alertStartTimes`, the `startTime` of each alert of the messages of the run, each one time, in the order of the
messages, as they are in the record. A run of another state gets neither. The time comes from a new method of the
interface `Lab`, `now()` (the real lab: `Date.now()`), so the fake lab of the tests can fix it.

## Steps

1. `lab/scenarios.ts`: the field `intervalMs` in `Scenario`, `FIELDS` and `readScenario`; the method `now` of
   `Lab` and of `realLab`; in `runScenario`, the interval of the fault while it is on, no read of the record before
   a pause that reaches the stop, and the time after `end` (in the loop and in the guard); the two fields of
   `RunResult` for a short fault.
2. `lab/scenarios/short-chaos-failures.json` and `lab/scenarios/short-chaos-latency.json`: the new values.
3. The tests (below), and `now()` in the fake lab.
4. `README.md` ("Run the lab scenarios"), the row "oneknock lab" of `docs/architecture.md`, and the short faults in
   `docs/product.md`.
5. `pnpm typecheck`, `pnpm test`, and `node product-test/run.ts`.

## Files

- `lab/scenarios.ts`
- `lab/scenarios/short-chaos-failures.json`
- `lab/scenarios/short-chaos-latency.json`
- `tests/lab/scenarios.test.ts`
- `tests/lab/documents.test.ts`
- `README.md`
- `docs/architecture.md`
- `docs/product.md`
- `plans/work-item-186.md`

## Tests

- `tests/lab/scenarios.test.ts::a short fault with its own interval sends its requests at that interval and its after requests at the interval of the command` (check 1).
- `tests/lab/scenarios.test.ts::a wrong interval of a short fault stops the run and writes no result file` (check 2).
- `tests/lab/scenarios.test.ts::each short fault of the repository sends its requests in two bursts more than one scrape apart and ends right after the second` (check 3).
- `tests/lab/scenarios.test.ts::the result of a run of a short fault names the time when the fault ended and the start time of each alert of the run` (check 4).
- `tests/lab/documents.test.ts::the documents say that each short fault ends before its alert can fire` (check 5).
- The fake lab `FakeLab` of `tests/lab/scenarios.test.ts` gets the method `now`. No test of today changes its
  expectation: the steps of a short fault without `intervalMs` stay the same.
