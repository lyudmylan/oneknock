// The recording channel writes messages to a file, and a reader gets them back.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import { readMessages, RecordingChannel } from "../../src/channel/recording.ts";
import { RetryChannel } from "../../src/channel/retry.ts";
import type { Channel, ChannelAnswer, Message } from "../../src/core/channel.ts";

// intents/urgent-event-knock.md, check 7
test("a reader gets the messages back in the order of arrival", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-recording-"));
  try {
    const path = join(folder, "messages.jsonl");
    const knock: Message = {
      level: "knock",
      identity: "event-1",
      startTime: "2026-11-20T08:00:00Z",
      rule: "an urgent event gets a knock",
    };
    const quiet: Message = {
      level: "quiet message",
      identity: "event-2",
      startTime: "2026-11-20T08:05:00Z",
      rule: "an event gets a quiet message",
    };
    expect(await readMessages(path)).toEqual([]);
    const channel = new RecordingChannel(path);
    await channel.send(knock);
    await channel.send(quiet);
    expect(await readMessages(path)).toEqual([knock, quiet]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// intents/work-item-103.md, check 9
test("the recording channel answers accepted", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-recording-"));
  try {
    const channel = new RecordingChannel(join(folder, "messages.jsonl"));
    const message: Message = { level: "knock", identity: "event-1", startTime: "2026-11-20T08:00:00Z", rule: "r" };
    expect(await channel.send(message)).toBe("accepted");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// intents/review-corrections.md, check 4
test("a line that is not complete gives an error with its place", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-recording-"));
  try {
    const path = join(folder, "messages.jsonl");
    await writeFile(path, '{"level":"knock"}\n{"level":"qu', "utf8");
    await expect(readMessages(path)).rejects.toThrow(`${path}: line 2`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// intents/work-item-122.md, check 5
test("a write whose signal is aborted adds no line", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-recording-"));
  try {
    const path = join(folder, "messages.jsonl");
    const message: Message = { level: "knock", identity: "event-1", startTime: "2026-11-20T08:00:00Z", rule: "r" };
    const channel = new RecordingChannel(path);
    await expect(channel.send(message, AbortSignal.abort(new Error("stopped")))).rejects.toThrow("stopped");
    expect(await readMessages(path)).toEqual([]);
    // A signal aborted while the open waits passes the check before the open; the check after the open stops the write.
    const controller = new AbortController();
    const pending = channel.send(message, controller.signal);
    controller.abort(new Error("stopped during the open"));
    await expect(pending).rejects.toThrow("stopped during the open");
    expect(await readMessages(path)).toEqual([]);
    // A first try that reaches the channel after the time limit of its write lands after the second try: it writes no second line.
    let opens = 0;
    const slowFirst: Channel = {
      async send(sent: Message, signal?: AbortSignal): Promise<ChannelAnswer> {
        opens += 1;
        if (opens === 1) {
          await new Promise((resolve) => setTimeout(resolve, 80));
        }
        return channel.send(sent, signal);
      },
    };
    const retry = new RetryChannel(slowFirst, { tries: 2, waitMs: 0, timeLimitMs: 20, writeError: () => {} });
    expect(await retry.send(message)).toBe("accepted");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(opens).toBe(2);
    expect((await readFile(path, "utf8")).split("\n").filter((line) => line !== "")).toHaveLength(1);
    expect(await readMessages(path)).toEqual([message]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
