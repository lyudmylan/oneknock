// The tries of a channel. intents/work-item-103.md, checks 1 to 6.
import { expect, test } from "vitest";

import { RetryChannel } from "../../src/channel/retry.ts";
import type { Channel, ChannelAnswer, Message } from "../../src/core/channel.ts";
import { MemoryRejectionRecord } from "../../src/store/rejection-record.ts";

const message: Message = {
  level: "knock",
  identity: "event-1",
  startTime: "2026-11-20T08:00:00Z",
  rule: "an urgent event gets a knock",
  text: "SECRET RESULT TEXT",
};

/** A channel that fails on demand: each call takes the next answer of the list, and "throw" throws. */
function scripted(answers: (ChannelAnswer | "throw")[]): Channel & { writes: Message[] } {
  const writes: Message[] = [];
  return {
    writes,
    async send(sent: Message): Promise<ChannelAnswer> {
      writes.push(sent);
      const answer = answers[writes.length - 1] ?? "accepted";
      if (answer === "throw") {
        throw new Error("the write threw");
      }
      return answer;
    },
  };
}

function wrap(
  inner: Channel,
  values: { tries?: number; timeLimitMs?: number } = {},
): { channel: RetryChannel; lines: string[]; waits: number[] } {
  const lines: string[] = [];
  const waits: number[] = [];
  const channel = new RetryChannel(inner, {
    tries: values.tries ?? 3,
    waitMs: 7,
    timeLimitMs: values.timeLimitMs ?? 1000,
    writeError: (line) => lines.push(line),
    sleep: async (ms) => {
      waits.push(ms);
    },
  });
  return { channel, lines, waits };
}

// intents/work-item-110.md, check 5
test("each try of a push gives a row with its number and its answer", async () => {
  const record = new MemoryRejectionRecord();
  const lines: string[] = [];
  const channel = new RetryChannel(scripted(["throw", "failed", "accepted"]), {
    tries: 3,
    waitMs: 7,
    timeLimitMs: 1000,
    writeError: (line) => lines.push(line),
    sleep: async () => {},
    record,
    now: () => new Date("2026-11-20T08:00:00Z"),
  });
  const steps = [{ call: "read", output: "text" }];
  expect(await channel.send({ ...message, steps })).toBe("accepted");
  const { pushTries } = await record.rows();
  expect(pushTries.map((row) => [row.attempt, row.answer])).toEqual([
    [1, "failed"],
    [2, "failed"],
    [3, "accepted"],
  ]);
  expect(pushTries[0]).toEqual({
    team: "first",
    at: new Date("2026-11-20T08:00:00Z"),
    message: { level: "knock", identity: "event-1", startTime: "2026-11-20T08:00:00Z", text: "SECRET RESULT TEXT", steps },
    attempt: 1,
    answer: "failed",
  });
  // The lines of the failed tries stay as they are.
  expect(lines).toHaveLength(2);
});

// intents/work-item-110.md, check 13
test("a failed write of the row of a try gives a line and keeps the answer", async () => {
  const lines: string[] = [];
  const channel = new RetryChannel(scripted([]), {
    tries: 3,
    waitMs: 7,
    timeLimitMs: 1000,
    writeError: (line) => lines.push(line),
    record: {
      async pushTry(): Promise<void> {
        throw new Error("the write failed");
      },
    },
  });
  expect(await channel.send(message)).toBe("accepted");
  expect(lines).toEqual(["channel try 1 of 3 for event event-1 (2026-11-20T08:00:00Z) was not recorded"]);
});

// intents/work-item-110.md, check 15
test("with no record the tries write as before", async () => {
  const lines: string[] = [];
  const channel = new RetryChannel(scripted(["throw", "failed", "accepted"]), {
    tries: 3,
    waitMs: 7,
    timeLimitMs: 1000,
    writeError: (line) => lines.push(line),
    sleep: async () => {},
  });
  expect(await channel.send(message)).toBe("accepted");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain("try 1 of 3");
  expect(lines[0]).toContain("the write threw");
  expect(lines[1]).toContain("try 2 of 3");
});

test("a failed write is tried again until it is accepted", async () => {
  const inner = scripted(["throw", "failed", "accepted"]);
  const { channel } = wrap(inner);
  expect(await channel.send(message)).toBe("accepted");
  expect(inner.writes).toEqual([message, message, message]);
});

test("an accepted message is never sent a second time", async () => {
  const inner = scripted(["accepted", "accepted"]);
  const { channel, lines, waits } = wrap(inner, { tries: 5 });
  expect(await channel.send(message)).toBe("accepted");
  expect(inner.writes).toHaveLength(1);
  expect(lines).toEqual([]);
  expect(waits).toEqual([]);
});

test("after the last failed try the answer is failed", async () => {
  const inner = scripted(["failed", "throw", "failed", "failed"]);
  const { channel } = wrap(inner, { tries: 3 });
  expect(await channel.send(message)).toBe("failed");
  expect(inner.writes).toHaveLength(3);
  const once = scripted(["throw"]);
  expect(await wrap(once, { tries: 1 }).channel.send(message)).toBe("failed");
  expect(once.writes).toHaveLength(1);
});

test("the wait between two tries is the setting", async () => {
  const { channel, waits } = wrap(scripted(["failed", "failed", "failed"]), { tries: 3 });
  await channel.send(message);
  // Three tries have two waits between them, and none after the last try.
  expect(waits).toEqual([7, 7]);
});

test("a write that never ends counts as failed at its time limit", async () => {
  let writes = 0;
  let late: (answer: ChannelAnswer) => void = () => {};
  const inner: Channel = {
    send(): Promise<ChannelAnswer> {
      writes += 1;
      return new Promise<ChannelAnswer>((resolve) => {
        late = resolve;
      });
    },
  };
  const { channel, lines } = wrap(inner, { tries: 2, timeLimitMs: 30 });
  const started = Date.now();
  expect(await channel.send(message)).toBe("failed");
  expect(Date.now() - started).toBeLessThan(2000);
  expect(writes).toBe(2);
  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain("time limit");
  // A late answer of a dropped write starts no try.
  late("accepted");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(writes).toBe(2);
});

test("each failed try gives one line", async () => {
  const { channel, lines } = wrap(scripted(["throw", "failed", "accepted"]), { tries: 3 });
  await channel.send(message);
  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain("try 1 of 3");
  expect(lines[0]).toContain("event-1");
  expect(lines[0]).toContain("the write threw");
  expect(lines[1]).toContain("try 2 of 3");
  for (const line of lines) {
    expect(line).not.toContain("SECRET RESULT TEXT");
    expect(line).not.toContain("\n");
  }
});

test("a dropped write that lands late starts no try and the next try is its own write", async () => {
  // intents/work-item-103.md, check 5. A channel that ignores the signal still lands late: its late effect is
  // outside the wrapper, and the wrapper starts no try for it.
  const landed: string[] = [];
  const releases: (() => void)[] = [];
  const inner: Channel = {
    send(sent: Message): Promise<ChannelAnswer> {
      return new Promise<ChannelAnswer>((resolve) => {
        releases.push(() => {
          landed.push(sent.identity);
          resolve("accepted");
        });
      });
    },
  };
  const { channel } = wrap(inner, { tries: 2, timeLimitMs: 20 });
  expect(await channel.send(message)).toBe("failed");
  expect(releases).toHaveLength(2);
  releases.forEach((release) => release());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(releases).toHaveLength(2);
  expect(landed).toHaveLength(2);
});

// intents/work-item-122.md, check 5
test("the signal of a write is aborted at its time limit", async () => {
  const signals: AbortSignal[] = [];
  const inner: Channel = {
    send(_sent: Message, signal?: AbortSignal): Promise<ChannelAnswer> {
      if (signal !== undefined) signals.push(signal);
      // The second try answers at once; the first never ends.
      return signals.length === 2 ? Promise.resolve("accepted") : new Promise<ChannelAnswer>(() => undefined);
    },
  };
  const { channel, lines } = wrap(inner, { tries: 2, timeLimitMs: 20 });
  expect(await channel.send(message)).toBe("accepted");
  expect(signals).toHaveLength(2);
  // Each try has its own signal: the first is aborted with the reason of the limit, the second is not.
  expect(signals[0]).not.toBe(signals[1]);
  expect(signals[0]?.aborted).toBe(true);
  expect(String(signals[0]?.reason)).toContain("time limit");
  expect(signals[1]?.aborted).toBe(false);
  expect(lines).toHaveLength(1);
});
