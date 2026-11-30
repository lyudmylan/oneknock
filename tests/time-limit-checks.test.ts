// The checks of the time limits, each interval.
import { expect, test } from "vitest";

import { startTimeLimitChecks, waitForChecks } from "../src/time-limit-checks.ts";

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// intents/time-limit-knock.md, check 18
test("a check does not start while the check before it runs", async () => {
  let running = 0;
  let overlap = false;
  let calls = 0;
  const stop = startTimeLimitChecks(
    10,
    async () => {
      calls += 1;
      running += 1;
      if (running > 1) {
        overlap = true;
      }
      await pause(100);
      running -= 1;
      return { sent: [], failed: [] };
    },
    () => {},
  );
  await pause(350);
  stop();
  await pause(150);
  expect(overlap).toBe(false);
  expect(calls).toBeGreaterThanOrEqual(2);
});

// intents/time-limit-knock.md, check 19
test("each failed message gives one line", async () => {
  const lines: string[] = [];
  const message = (identity: string): { level: "knock"; identity: string; startTime: string; rule: string } => ({
    level: "knock",
    identity,
    startTime: "2026-11-20T08:00:00Z",
    rule: "r",
  });
  let done = false;
  const stop = startTimeLimitChecks(
    10,
    async () => {
      if (done) {
        return { sent: [], failed: [] };
      }
      done = true;
      return { sent: [], failed: [message("event-1"), message("event-2")] };
    },
    (line) => lines.push(line),
  );
  await pause(100);
  stop();
  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain("event-1");
  expect(lines[0]).toContain("2026-11-20T08:00:00Z");
  expect(lines[1]).toContain("event-2");
});

// intents/time-limit-knock.md, check 20
test("a check that throws does not end the checks", async () => {
  const lines: string[] = [];
  let calls = 0;
  const stop = startTimeLimitChecks(
    10,
    async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("the store broke");
      }
      return { sent: [], failed: [] };
    },
    (line) => lines.push(line),
  );
  await pause(150);
  stop();
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("the store broke");
  expect(calls).toBeGreaterThanOrEqual(2);
});

// intents/time-limit-knock.md, check 21
test("the checks end at the stop", async () => {
  let calls = 0;
  const stop = startTimeLimitChecks(
    10,
    async () => {
      calls += 1;
      return { sent: [], failed: [] };
    },
    () => {},
  );
  await pause(60);
  stop();
  await pause(20);
  const after = calls;
  await pause(100);
  expect(calls).toBe(after);
});

// intents/work-item-63.md, check 1
test("the end of the checks waits for the check that runs", async () => {
  let release: () => void = () => {};
  let started = 0;
  const stop = startTimeLimitChecks(
    10,
    async () => {
      started += 1;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return { sent: [], failed: [] };
    },
    () => {},
  );
  await pause(60);
  expect(started).toBe(1);
  let settled = false;
  const waiting = stop().then(() => {
    settled = true;
  });
  await pause(30);
  expect(settled).toBe(false);
  release();
  await waiting;
  expect(settled).toBe(true);
  await pause(60);
  expect(started).toBe(1);

  const idle = startTimeLimitChecks(1000, async () => ({ sent: [], failed: [] }), () => {});
  await idle();

  let calls = 0;
  const throwing = startTimeLimitChecks(
    10,
    async () => {
      calls += 1;
      await pause(40);
      throw new Error("the store broke");
    },
    () => {},
  );
  await pause(30);
  await throwing();
  expect(calls).toBe(1);
});

// intents/work-item-63.md, check 2
test("the stop waits for the check that runs, up to a limit", async () => {
  let release: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    release = resolve;
  });
  let settled = false;
  const waiting = waitForChecks(done, 2000).then(() => {
    settled = true;
  });
  await pause(50);
  expect(settled).toBe(false);
  release();
  await waiting;
  expect(settled).toBe(true);
});

// intents/work-item-63.md, check 2
test("the stop does not wait for a check that never ends", async () => {
  const started = Date.now();
  await waitForChecks(new Promise<void>(() => {}), 50);
  const elapsed = Date.now() - started;
  expect(elapsed).toBeGreaterThanOrEqual(40);
  expect(elapsed).toBeLessThan(1000);
});
