// The sum of the cost of the model calls for each day in UTC. intents/work-item-102.md, check 5.
import { expect, test } from "vitest";

import { dayOf } from "../../src/core/cost.ts";
import { MemoryCostSum } from "../../src/cost/memory.ts";

test("a new day in UTC starts the sum at zero", async () => {
  expect(dayOf(new Date("2026-11-20T23:59:59.999Z"))).toBe("2026-11-20");
  expect(dayOf(new Date("2026-11-21T00:00:00Z"))).toBe("2026-11-21");
  // 01:00 at UTC+2 on the 21st is still the 20th in UTC.
  expect(dayOf(new Date("2026-11-21T01:00:00+02:00"))).toBe("2026-11-20");
  const sum = new MemoryCostSum();
  expect(await sum.total("2026-11-20")).toBe(0);
  await sum.add("2026-11-20", 0.5);
  await sum.add("2026-11-20", 0.25);
  expect(await sum.total("2026-11-20")).toBe(0.75);
  expect(await sum.total(dayOf(new Date("2026-11-21T00:00:00Z")))).toBe(0);
});
