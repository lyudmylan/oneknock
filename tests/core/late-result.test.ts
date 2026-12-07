// The late result: intents/work-item-110.md, checks 4 and 8.
import { expect, test } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import { judgeEvent } from "../../src/core/judge.ts";
import type { LateResultRow, RejectionRecord } from "../../src/core/rejection-record.ts";
import { CLOSED_BEFORE_RESULT_RULE, KNOCKED_BEFORE_RESULT_RULE, judgeResult, type Result } from "../../src/core/result.ts";
import type { Rule } from "../../src/core/rule.ts";
import { judgeTimeLimit } from "../../src/core/time-limit.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";
import { MemoryRejectionRecord } from "../../src/store/rejection-record.ts";

const T = new Date("2026-11-20T08:00:00Z");
const START = "2026-11-20T08:00:00Z";
const urgent: Rule = { name: "an urgent event gets a knock", when: { value: "urgent", equals: true }, action: "knock" };

function listChannel(): Channel & { messages: Message[] } {
  const messages: Message[] = [];
  return {
    messages,
    async send(message: Message): Promise<"accepted"> {
      messages.push(message);
      return "accepted";
    },
  };
}

const result = (text: string): Result => ({ identity: "event-1", startTime: START, inconclusive: false, text });

test("a late result gives a row with its text", async () => {
  const record = new MemoryRejectionRecord();
  const now = new Date(T.getTime() + 5000);

  // After the knock of the time limit.
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent({ state: "open", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, store, T);
  await judgeTimeLimit(new Date(T.getTime() + 700_000), 600, channel, store);
  await judgeResult(result("after the knock"), channel, store, undefined, undefined, undefined, { record, now });

  // After the close of the event.
  const closedStore = new MemoryEventStore();
  await judgeEvent({ state: "open", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, closedStore, T);
  await judgeEvent({ state: "closed", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, closedStore, T);
  await judgeResult(result("after the close"), channel, closedStore, undefined, undefined, undefined, { record, now });

  // A result in time is not late.
  const waitingStore = new MemoryEventStore();
  await judgeEvent({ state: "open", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, waitingStore, T);
  await judgeResult(result("in time"), channel, waitingStore, undefined, undefined, undefined, { record, now });

  const { lateResults } = await record.rows();
  expect(lateResults).toEqual([
    { team: "first", at: now, identity: "event-1", startTime: START, text: "after the knock", reason: KNOCKED_BEFORE_RESULT_RULE },
    { team: "first", at: now, identity: "event-1", startTime: START, text: "after the close", reason: CLOSED_BEFORE_RESULT_RULE },
  ]);
});

test("a failed write of the row of a late result reaches the caller", async () => {
  const record: Pick<RejectionRecord, "lateResult"> = {
    async lateResult(_row: LateResultRow): Promise<void> {
      throw new Error("the write failed");
    },
  };
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent({ state: "open", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, store, T);
  await judgeEvent({ state: "closed", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, store, T);
  await expect(
    judgeResult(result("late"), channel, store, undefined, undefined, undefined, { record, now: T }),
  ).rejects.toThrow("the write failed");
  // The message was sent and stays sent: the result is marked, so a second result starts nothing.
  expect(channel.messages.map((message) => message.rule)).toEqual([CLOSED_BEFORE_RESULT_RULE]);
  expect((await judgeResult(result("again"), channel, store)).state).toBe("has result");
});

// intents/work-item-110.md, check 14
test("with no record a late result judges as before", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent({ state: "open", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, store, T);
  await judgeEvent({ state: "closed", identity: "event-1", startTime: START, urgent: false }, [urgent], channel, store, T);
  await judgeResult(result("late"), channel, store);
  expect(channel.messages.map((message) => message.rule)).toEqual([CLOSED_BEFORE_RESULT_RULE]);
  expect((await judgeResult(result("again"), channel, store)).state).toBe("has result");
});
