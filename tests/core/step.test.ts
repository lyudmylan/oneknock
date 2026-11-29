// The step of the agent in the core.
import { expect, test } from "vitest";

import { recordStep } from "../../src/core/step.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";

const start = "2026-11-20T08:00:00Z";
const step = { identity: "event-1", startTime: start, call: "read the log", output: "ok" };

// intents/work-item-67.md, check 5
test("a step for an event that is not known starts nothing", async () => {
  const store = new MemoryEventStore();
  expect(await recordStep(step, store)).toBe(false);
  expect(await store.steps("event-1", start)).toEqual([]);
  await store.open("event-1", start, new Date(start));
  expect(await store.steps("event-1", start)).toEqual([]);
  expect(await recordStep(step, store)).toBe(true);
  expect(await store.steps("event-1", start)).toEqual([{ call: "read the log", output: "ok" }]);
});
