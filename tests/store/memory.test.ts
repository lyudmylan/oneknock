// The store of events in memory.
import { expect, test } from "vitest";

import { MemoryEventStore } from "../../src/store/memory.ts";

const start = "2026-11-20T08:00:00Z";
const arrival = new Date("2026-11-20T08:00:00Z");

// intents/event-repeats.md, check 8
test("the store knows an event by its identity and its start time", async () => {
  const store = new MemoryEventStore();
  expect(await store.open("event-1", start, arrival)).toBe(true);
  expect(await store.open("event-1", start, arrival)).toBe(false);
  await store.close("event-1", start);
  expect(await store.open("event-1", start, arrival)).toBe(false);
  await store.forget("event-1", start);
  expect(await store.open("event-1", start, arrival)).toBe(true);
  expect(await store.open("event-1", "2026-11-20T09:00:00Z", arrival)).toBe(true);
  expect(await store.open("event-2", start, arrival)).toBe(true);
  await store.close("event-3", start);
  expect(await store.open("event-3", start, arrival)).toBe(false);
});

// intents/time-limit-knock.md, check 10
test("the store gives the events that wait since a given time", async () => {
  const at = (seconds: number): Date => new Date(arrival.getTime() + seconds * 1000);
  const store = new MemoryEventStore();
  await store.open("late", start, at(20));
  await store.open("second", start, at(10));
  await store.open("first", start, at(5));
  await store.open("closed", start, at(1));
  await store.close("closed", start);
  await store.open("marked", start, at(2));
  expect(await store.markKnocked("marked", start)).toBe(true);
  await store.open("gone", start, at(3));
  await store.forget("gone", start);

  const names = async (time: Date): Promise<string[]> =>
    (await store.waitingSince(time)).map((event) => event.identity);
  expect(await names(at(10))).toEqual(["first", "second"]);
  expect(await names(at(4))).toEqual([]);
  expect(await store.waitingSince(at(5))).toEqual([{ identity: "first", startTime: start }]);

  // A second open does not change the time of the arrival.
  expect(await store.open("late", start, at(0))).toBe(false);
  expect(await names(at(10))).toEqual(["first", "second"]);

  expect(await store.markKnocked("first", start)).toBe(true);
  expect(await store.markKnocked("first", start)).toBe(false);
  expect(await store.markKnocked("closed", start)).toBe(false);
  expect(await store.markKnocked("unknown", start)).toBe(false);
  expect(await names(at(10))).toEqual(["second"]);

  await store.unmarkKnocked("first", start);
  expect(await names(at(10))).toEqual(["first", "second"]);
});

// intents/agent-result.md, check 11
test("the store keeps that an event has its result", async () => {
  const at = (seconds: number): Date => new Date(arrival.getTime() + seconds * 1000);
  const store = new MemoryEventStore();
  expect(await store.markResult("none", start)).toBe("unknown");
  await store.open("waiting", start, at(0));
  await store.open("knocked", start, at(1));
  await store.markKnocked("knocked", start);
  await store.open("closed", start, at(2));
  await store.close("closed", start);
  await store.open("both", start, at(3));
  await store.markKnocked("both", start);
  await store.close("both", start);

  expect(await store.markResult("waiting", start)).toBe("waiting");
  expect(await store.markResult("waiting", start)).toBe("has result");
  expect(await store.markResult("knocked", start)).toBe("knocked");
  expect(await store.markResult("closed", start)).toBe("closed");
  // The order of the texts: closed comes before knocked.
  expect(await store.markResult("both", start)).toBe("closed");
  expect(await store.markResult("none", start)).toBe("unknown");

  await store.open("other", start, at(4));
  await store.open("third", start, at(5));
  expect(await store.markResult("third", start)).toBe("waiting");
  const names = async (): Promise<string[]> =>
    (await store.waitingSince(at(10))).map((event) => event.identity);
  expect(await names()).toEqual(["other"]);
  expect(await store.markKnocked("third", start)).toBe(false);

  await store.unmarkResult("third", start);
  expect(await names()).toEqual(["other", "third"]);
  expect(await store.markKnocked("third", start)).toBe(true);
});

// intents/work-item-67.md, check 6
test("the store keeps the steps of an event in order", async () => {
  const store = new MemoryEventStore();
  const s = (call: string) => ({ call, output: `${call} output` });
  await store.open("open", start, arrival);
  await store.open("closed", start, arrival);
  await store.close("closed", start);
  await store.open("result", start, arrival);
  await store.markResult("result", start);
  await store.open("none", start, arrival);
  for (const name of ["open", "closed", "result"]) {
    expect(await store.addStep(name, start, s(`${name} 1`))).toBe(true);
    expect(await store.addStep(name, start, s(`${name} 2`))).toBe(true);
  }
  expect(await store.addStep("unknown", start, s("x"))).toBe(false);
  for (const name of ["open", "closed", "result"]) {
    expect(await store.steps(name, start)).toEqual([s(`${name} 1`), s(`${name} 2`)]);
  }
  expect(await store.steps("none", start)).toEqual([]);
  expect(await store.steps("unknown", start)).toEqual([]);
});

// intents/work-item-86.md, check 5
test("the store gives the open events in the order of their storing", async () => {
  const store = new MemoryEventStore();
  await store.open("a", start, arrival);
  await store.open("b", start, arrival);
  await store.open("c", start, arrival);
  await store.close("b", start);
  await store.markKnocked("c", start);
  await store.close("d", start);
  expect(await store.openEvents()).toEqual([
    { identity: "a", startTime: start },
    { identity: "c", startTime: start },
  ]);
});
