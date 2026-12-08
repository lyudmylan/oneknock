// The judgement at the result, with a channel that keeps its messages in a list.
import { expect, test } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import type { Model, ModelOutput, ModelSetting } from "../../src/core/model.ts";
import type { Event } from "../../src/core/event.ts";
import { judgeEvent } from "../../src/core/judge.ts";
import { costLimitRule, judgeResult, NO_MODEL_RULE, type Result } from "../../src/core/result.ts";
import { parseConfiguration } from "../../src/configuration.ts";
import type { Rule } from "../../src/core/rule.ts";
import { judgeTimeLimit, TIME_LIMIT_RULE } from "../../src/core/time-limit.ts";
import { MemoryCostSum } from "../../src/cost/memory.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";

const T = new Date("2026-11-20T08:00:00Z");
const LIMIT = 600;
const at = (seconds: number): Date => new Date(T.getTime() + seconds * 1000);

const urgentGetsKnock: Rule = {
  name: "an urgent event gets a knock",
  when: { value: "urgent", equals: true },
  action: "knock",
};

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

function event(values: Partial<Event> = {}): Event {
  return {
    state: "open",
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    urgent: false,
    ...values,
  };
}

function result(values: Partial<Result> = {}): Result {
  return {
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    inconclusive: false,
    text: "the text of the result",
    ...values,
  };
}

// intents/agent-result.md, check 1
test("a result that is marked as inconclusive gets a knock", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  const judgement = await judgeResult(result({ inconclusive: true }), channel, store);
  const expected: Message = {
    level: "knock",
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    rule: "the result is marked as inconclusive",
    text: "the text of the result",
  };
  expect(judgement).toEqual({ state: "waiting", message: expected });
  expect(channel.messages).toEqual([expected]);
});

// intents/agent-result.md, check 2
test("with no model a result that no rule decides gets a knock", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await judgeResult(result(), channel, store);
  expect(channel.messages).toEqual([
    {
      level: "knock",
      identity: "event-1",
      startTime: "2026-11-20T08:00:00Z",
      rule: "no model judges the result yet",
      text: "the text of the result",
    },
  ]);
});

// intents/agent-result.md, check 3
test("a result ends the wait for the time limit", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await judgeResult(result(), channel, store);
  expect(channel.messages).toHaveLength(1);
  expect(await judgeTimeLimit(at(LIMIT), LIMIT, channel, store)).toEqual({ sent: [], failed: [] });
  expect(channel.messages).toHaveLength(1);
});

// intents/agent-result.md, check 4
test("a result for an event that has its knock gets a quiet message", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event({ urgent: true }), [urgentGetsKnock], channel, store, T);
  const judgement = await judgeResult(result({ inconclusive: true }), channel, store);
  expect(judgement.state).toBe("knocked");
  expect(channel.messages).toHaveLength(2);
  expect(channel.messages[0]?.level).toBe("knock");
  expect(channel.messages[1]).toEqual({
    level: "quiet message",
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    rule: "the event got its knock before the result",
    text: "the text of the result",
  });
});

// intents/agent-result.md, check 5
test("a result after the knock of the time limit gets a quiet message", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await judgeTimeLimit(at(LIMIT), LIMIT, channel, store);
  expect(channel.messages[0]?.rule).toBe(TIME_LIMIT_RULE);
  const judgement = await judgeResult(result(), channel, store);
  expect(judgement.state).toBe("knocked");
  expect(channel.messages).toHaveLength(2);
  expect(channel.messages[1]).toEqual({
    level: "quiet message",
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    rule: "the event got its knock before the result",
    text: "the text of the result",
  });
});

// intents/agent-result.md, check 6
test("a result for a closed event gets a quiet message", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await judgeEvent(event({ state: "closed" }), [urgentGetsKnock], channel, store, T);
  const judgement = await judgeResult(result(), channel, store);
  expect(judgement.state).toBe("closed");
  expect(channel.messages).toEqual([
    {
      level: "quiet message",
      identity: "event-1",
      startTime: "2026-11-20T08:00:00Z",
      rule: "the event closed before the result",
      text: "the text of the result",
    },
  ]);
});

// intents/agent-result.md, check 7
test("a result for an event that is not known starts nothing", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  const judgement = await judgeResult(result(), channel, store);
  expect(judgement).toEqual({ state: "unknown", message: undefined });
  expect(channel.messages).toEqual([]);
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  expect(await store.waitingSince(T)).toEqual([{ identity: "event-1", startTime: "2026-11-20T08:00:00Z" }]);
});

// intents/agent-result.md, check 8
test("a second result for one event starts nothing", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await judgeResult(result(), channel, store);
  const second = await judgeResult(result({ inconclusive: true }), channel, store);
  expect(second).toEqual({ state: "has result", message: undefined });
  expect(channel.messages).toHaveLength(1);
});

// intents/agent-result.md, check 9
test("two results at the same time give one message", async () => {
  const messages: Message[] = [];
  const channel: Channel = {
    async send(message: Message): Promise<"accepted"> {
      await new Promise((resolve) => setTimeout(resolve, 50));
      messages.push(message);
      return "accepted";
    },
  };
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], listChannel(), store, T);
  const states = await Promise.all([
    judgeResult(result(), channel, store),
    judgeResult(result(), channel, store),
  ]);
  expect(messages).toHaveLength(1);
  expect(states.map((judgement) => judgement.state).sort()).toEqual(["has result", "waiting"]);
});

// intents/agent-result.md, check 10
test("a result whose message failed is judged again", async () => {
  const messages: Message[] = [];
  let calls = 0;
  const channel: Channel = {
    async send(message: Message): Promise<"accepted"> {
      calls += 1;
      if (calls === 1) {
        throw new Error("the channel failed");
      }
      messages.push(message);
      return "accepted";
    },
  };
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await expect(judgeResult(result(), channel, store)).rejects.toThrow("the channel failed");
  expect(await store.waitingSince(at(LIMIT))).toEqual([
    { identity: "event-1", startTime: "2026-11-20T08:00:00Z" },
  ]);
  const second = await judgeResult(result(), channel, store);
  expect(second.state).toBe("waiting");
  expect(messages).toHaveLength(1);
  expect(messages[0]?.level).toBe("knock");
});

// intents/work-item-103.md, check 7
test("a result whose message failed is judged again at the next call", async () => {
  const messages: Message[] = [];
  let answer: "accepted" | "failed" = "failed";
  const channel: Channel = {
    async send(message: Message): Promise<"accepted" | "failed"> {
      if (answer === "accepted") {
        messages.push(message);
      }
      return answer;
    },
  };
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await expect(judgeResult(result(), channel, store)).rejects.toThrow("failed");
  answer = "accepted";
  const second = await judgeResult(result(), channel, store);
  expect(second.state).toBe("waiting");
  expect(messages).toHaveLength(1);
});

// intents/work-item-67.md, checks 1 to 4
async function openWithSteps(channel: Channel, store: MemoryEventStore, count: number): Promise<void> {
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  for (let i = 1; i <= count; i++) {
    await store.addStep("event-1", "2026-11-20T08:00:00Z", { call: `call ${i}`, output: `output ${i}` });
  }
}
const TWO = [
  { call: "call 1", output: "output 1" },
  { call: "call 2", output: "output 2" },
];

test("a knock from an inconclusive result holds the steps", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await openWithSteps(channel, store, 2);
  await judgeResult(result({ inconclusive: true }), channel, store);
  expect(channel.messages).toHaveLength(1);
  expect(channel.messages[0]?.rule).toBe("the result is marked as inconclusive");
  expect(channel.messages[0]?.steps).toEqual(TWO);
});

test("a knock from a result that no rule decides holds the steps", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await openWithSteps(channel, store, 2);
  await judgeResult(result(), channel, store);
  expect(channel.messages).toHaveLength(1);
  expect(channel.messages[0]?.rule).toBe("no model judges the result yet");
  expect(channel.messages[0]?.steps).toEqual(TWO);
});

test("a knock from a result for an event with no step holds no steps", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await openWithSteps(channel, store, 0);
  await judgeResult(result(), channel, store);
  expect(channel.messages).toHaveLength(1);
  expect("steps" in channel.messages[0]!).toBe(false);
});

test("a failed read of the steps unmarks the result, so the next call sends the knock", async () => {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await openWithSteps(channel, store, 2);
  const read = store.steps.bind(store);
  let failed = false;
  store.steps = async (identity, startTime) => {
    if (!failed) {
      failed = true;
      throw new Error("the read failed");
    }
    return read(identity, startTime);
  };
  await expect(judgeResult(result(), channel, store)).rejects.toThrow("the read failed");
  expect(channel.messages).toHaveLength(0);
  await judgeResult(result(), channel, store);
  expect(channel.messages).toHaveLength(1);
  expect(channel.messages[0]?.steps).toEqual(TWO);
});

test("a knock from a result and a knock at the time limit hold steps", async () => {
  const closed = listChannel();
  const closedStore = new MemoryEventStore();
  await judgeEvent(event({ state: "closed" }), [urgentGetsKnock], closed, closedStore, T);
  await closedStore.addStep("event-1", "2026-11-20T08:00:00Z", { call: "c", output: "o" });
  await judgeResult(result(), closed, closedStore);
  expect(closed.messages).toHaveLength(1);
  expect(closed.messages[0]?.level).toBe("quiet message");
  expect(closed.messages[0]).not.toHaveProperty("steps");

  const knocked = listChannel();
  const knockedStore = new MemoryEventStore();
  await judgeEvent(event({ urgent: true }), [urgentGetsKnock], knocked, knockedStore, T);
  await knockedStore.addStep("event-1", "2026-11-20T08:00:00Z", { call: "c", output: "o" });
  await judgeResult(result(), knocked, knockedStore);
  expect(knocked.messages).toHaveLength(2);
  expect(knocked.messages[0]).not.toHaveProperty("steps");
  expect(knocked.messages[1]?.level).toBe("quiet message");
  expect(knocked.messages[1]).not.toHaveProperty("steps");

  const limit = listChannel();
  const limitStore = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], limit, limitStore, T);
  await limitStore.addStep("event-1", "2026-11-20T08:00:00Z", { call: "c", output: "o" });
  await judgeTimeLimit(at(LIMIT), LIMIT, limit, limitStore);
  expect(limit.messages).toHaveLength(1);
  expect(limit.messages[0]?.rule).toBe(TIME_LIMIT_RULE);
  // Since #83 a knock at the time limit holds the steps of its event too.
  expect(limit.messages[0]?.steps).toEqual([{ call: "c", output: "o" }]);
});

// intents/work-item-100.md, checks 1 to 5
const setting = (judge: Model["judge"], threshold = 0.7, timeLimitMs = 1000): ModelSetting => ({
  model: { judge },
  instruction: "Judge whether a person is needed.",
  threshold,
  timeLimitMs,
});
const giving = (confidence: number): Model["judge"] => async () => ({ confidence, output: "full output", cost: 0.01 });

async function judgeWith(
  model: ModelSetting,
  values: Partial<Result> = {},
): Promise<{ messages: Message[]; steps: number }> {
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await store.addStep("event-1", "2026-11-20T08:00:00Z", { call: "check", output: "ok" });
  await judgeResult(result(values), channel, store, model);
  return { messages: channel.messages, steps: channel.messages[0]?.steps?.length ?? 0 };
}

test("a number at the threshold or above gets a knock", async () => {
  for (const confidence of [0.7, 0.95]) {
    const { messages, steps } = await judgeWith(setting(giving(confidence)));
    expect(messages).toHaveLength(1);
    expect(messages[0]?.level).toBe("knock");
    expect(messages[0]?.rule).toBe(`the model confidence ${confidence} is at or above the threshold 0.7`);
    expect(messages[0]?.text).toBe("the text of the result");
    expect(steps).toBe(1);
  }
});

test("a number below the threshold gets a quiet message that names the number and the threshold", async () => {
  const { messages } = await judgeWith(setting(giving(0.2)));
  expect(messages).toEqual([
    {
      level: "quiet message",
      identity: "event-1",
      startTime: "2026-11-20T08:00:00Z",
      rule: "the model confidence 0.2 is below the threshold 0.7",
      text: "the text of the result",
    },
  ]);
});

test("a failure of the model gets a knock with its reason", async () => {
  const cases: [Model["judge"], string, number?][] = [
    [async () => ({ failure: "no output stored" }), "no output stored"],
    [async () => { throw new Error("the service is down"); }, "the service is down"],
    [() => new Promise<ModelOutput>(() => {}), "time limit", 20],
    [async () => ({ output: "no number here", cost: 0 }) as unknown as ModelOutput, "no number"],
    [giving(1.5), "no number"],
    [giving(Number.NaN), "no number"],
  ];
  for (const [judge, reason, limit] of cases) {
    const { messages, steps } = await judgeWith(setting(judge, 0.7, limit ?? 1000));
    expect(messages).toHaveLength(1);
    expect(messages[0]?.level).toBe("knock");
    expect(messages[0]?.rule).toContain("the model gave no judgement");
    expect(messages[0]?.rule).toContain(reason);
    expect(messages[0]?.text).toBe("the text of the result");
    expect(steps).toBe(1);
  }
});

// intents/work-item-101.md, checks 4 and 6
test("knowledge over the limit gets a knock with its reason", async () => {
  let calls = 0;
  const model = setting(async () => {
    calls += 1;
    return { confidence: 0, output: "", cost: 0 };
  });
  model.knowledge = {
    async read() {
      throw new Error("the knowledge is over its limit of 10 bytes");
    },
  };
  const { messages, steps } = await judgeWith(model);
  expect(calls).toBe(0);
  expect(messages).toEqual([
    {
      level: "knock",
      identity: "event-1",
      startTime: "2026-11-20T08:00:00Z",
      rule: "the model gave no judgement: the knowledge was not read: the knowledge is over its limit of 10 bytes",
      text: "the text of the result",
      steps: [{ call: "check", output: "ok" }],
    },
  ]);
  expect(steps).toBe(1);
});

test("with no knowledge setting the model gets no knowledge", async () => {
  const inputs: unknown[] = [];
  await judgeWith(
    setting(async (input) => {
      inputs.push(input);
      return { confidence: 0.1, output: "o", cost: 0 };
    }),
  );
  expect(inputs).toEqual([
    { identity: "event-1", startTime: "2026-11-20T08:00:00Z", text: "the text of the result", knowledge: [] },
  ]);
});

test("a result that a rule decides does not call the model", async () => {
  let calls = 0;
  const model = setting(async () => {
    calls += 1;
    return { confidence: 0, output: "", cost: 0 };
  });
  // Marked as inconclusive: knock.
  const inconclusive = await judgeWith(model, { inconclusive: true });
  expect(inconclusive.messages[0]?.rule).toBe("the result is marked as inconclusive");
  // Event that has its knock, and event that is closed: quiet message.
  for (const state of ["knocked", "closed"] as const) {
    const channel = listChannel();
    const store = new MemoryEventStore();
    await judgeEvent(event({ urgent: state === "knocked" }), [urgentGetsKnock], channel, store, T);
    if (state === "closed") {
      await judgeEvent(event({ state: "closed" }), [urgentGetsKnock], channel, store, T);
    }
    await judgeResult(result(), channel, store, model);
  }
  expect(calls).toBe(0);
});

test("a model call whose message failed is judged again", async () => {
  const channel: Channel = {
    async send(): Promise<"accepted"> {
      throw new Error("send failed");
    },
  };
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], listChannel(), store, T);
  await expect(judgeResult(result(), channel, store, setting(giving(0.9)))).rejects.toThrow("send failed");
  expect(await store.markResult("event-1", "2026-11-20T08:00:00Z")).toBe("waiting");
});

// intents/work-item-102.md, checks 1 to 4 and 6
const START = "2026-11-20T08:00:00Z";
const DAY = new Date("2026-11-20T10:00:00Z");

/** A model that records its calls and gives the outputs in order; the last one repeats. */
function recordingModel(outputs: ModelOutput[]): { setting: (limit: number | undefined) => ModelSetting; calls: number } {
  const recorder = { calls: 0 } as { setting: (limit: number | undefined) => ModelSetting; calls: number };
  recorder.setting = (limit) => ({
    model: {
      judge: async () => {
        const output = outputs[Math.min(recorder.calls, outputs.length - 1)] as ModelOutput;
        recorder.calls += 1;
        return output;
      },
    },
    instruction: "Judge whether a person is needed.",
    threshold: 0.7,
    timeLimitMs: 1000,
    costLimitPerDay: limit,
  });
  return recorder;
}

async function judgeMany(
  model: ModelSetting,
  count: number,
  sum: MemoryCostSum,
  options: { now?: Date; inconclusive?: boolean } = {},
): Promise<Message[]> {
  const channel = listChannel();
  const store = new MemoryEventStore();
  for (let index = 1; index <= count; index += 1) {
    const identity = `event-${index}`;
    await judgeEvent(event({ identity }), [urgentGetsKnock], channel, store, T);
    await store.addStep(identity, START, { call: "check", output: "ok" });
    await judgeResult(
      { identity, startTime: START, text: `text ${index}`, inconclusive: options.inconclusive ?? false },
      channel,
      store,
      model,
      { sum, now: options.now ?? DAY },
    );
  }
  return channel.messages;
}

test("a result at the cost limit of the day gets a knock with its reason and calls no model", async () => {
  const recorder = recordingModel([{ confidence: 0.1, output: "o", cost: 0.6 }]);
  const sum = new MemoryCostSum();
  const messages = await judgeMany(recorder.setting(1), 3, sum);
  // The check comes before the call: the second call carries the sum above the limit, the third gets the knock.
  expect(recorder.calls).toBe(2);
  expect(messages.map((message) => message.level)).toEqual(["quiet message", "quiet message", "knock"]);
  expect(messages[2]).toEqual({
    level: "knock",
    identity: "event-3",
    startTime: START,
    rule: costLimitRule(1.2, 1),
    text: "text 3",
    steps: [{ call: "check", output: "ok" }],
  });
  expect(messages[2]?.rule).toContain("limit of the cost of the day is reached");
  expect(messages[2]?.rule).toContain("1.2");
});

test("the cost of a call is added to the sum of the day", async () => {
  const recorder = recordingModel([{ confidence: 0.2, output: "o", cost: 0.25 }]);
  const sum = new MemoryCostSum();
  const messages = await judgeMany(recorder.setting(10), 2, sum);
  expect(messages.map((message) => message.rule)).toEqual([
    "the model confidence 0.2 is below the threshold 0.7",
    "the model confidence 0.2 is below the threshold 0.7",
  ]);
  expect(await sum.total("2026-11-20")).toBe(0.5);
});

test("a failed call that reports a cost counts in the sum", async () => {
  const sum = new MemoryCostSum();
  const failing = recordingModel([{ failure: "no number", cost: 0.4 }]);
  await judgeMany(failing.setting(10), 1, sum);
  expect(await sum.total("2026-11-20")).toBe(0.4);
  const silent = recordingModel([{ failure: "no number" }]);
  await judgeMany(silent.setting(10), 1, sum);
  expect(await sum.total("2026-11-20")).toBe(0.4);
  const thrown: ModelSetting = { ...silent.setting(10), model: { judge: () => Promise.reject(new Error("down")) } };
  await judgeMany(thrown, 1, sum);
  expect(await sum.total("2026-11-20")).toBe(0.4);
  // The sum is at the limit, so the next result gets the knock for the limit.
  const messages = await judgeMany(failing.setting(0.4), 1, sum);
  expect(messages[0]?.rule).toBe(costLimitRule(0.4, 0.4));
});

test("with no cost limit the model is called whatever the sum", async () => {
  const recorder = recordingModel([{ confidence: 0.2, output: "o", cost: 5 }]);
  const sum = new MemoryCostSum();
  await sum.add("2026-11-20", 1000);
  const messages = await judgeMany(recorder.setting(undefined), 3, sum);
  expect(recorder.calls).toBe(3);
  expect(messages.every((message) => message.level === "quiet message")).toBe(true);
});

test("the cost limit does not change an inconclusive result", async () => {
  const recorder = recordingModel([{ confidence: 0.2, output: "o", cost: 5 }]);
  const sum = new MemoryCostSum();
  await sum.add("2026-11-20", 100);
  const messages = await judgeMany(recorder.setting(1), 1, sum, { inconclusive: true });
  expect(messages[0]?.rule).toBe("the result is marked as inconclusive");
  expect(recorder.calls).toBe(0);
});

const KNOWLEDGE_FILE = { path: "a.md", text: "a" };

test("the cost limit does not change a result that a rule decides", async () => {
  // Rules decide at the event only; no rule kind decides at the result. So the case is the result of an event that
  // a rule already decided (here a knock): no model call and no cost knock, though the sum is above the limit.
  const recorder = recordingModel([{ confidence: 0.9, output: "o", cost: 5 }]);
  const sum = new MemoryCostSum();
  await sum.add("2026-11-20", 100);
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event({ urgent: true }), [urgentGetsKnock], channel, store, T);
  await judgeResult(result(), channel, store, recorder.setting(1), { sum, now: DAY });
  expect(recorder.calls).toBe(0);
  expect(channel.messages.map((message) => message.rule)).toEqual([
    "an urgent event gets a knock",
    "the event got its knock before the result",
  ]);
  expect(channel.messages.some((message) => message.rule === costLimitRule(100, 1))).toBe(false);
});

test("the cost limit gives no new knock for a closed event or an event that got its knock", async () => {
  const recorder = recordingModel([{ confidence: 0.9, output: "o", cost: 5 }]);
  const sum = new MemoryCostSum();
  await sum.add("2026-11-20", 100);
  const closed = listChannel();
  const closedStore = new MemoryEventStore();
  await judgeEvent(event({ state: "closed" }), [urgentGetsKnock], closed, closedStore, T);
  const closedJudgement = await judgeResult(result(), closed, closedStore, recorder.setting(1), { sum, now: DAY });
  expect(closedJudgement.message?.level).toBe("quiet message");
  expect(closedJudgement.message?.rule).toBe("the event closed before the result");
  const knocked = listChannel();
  const knockedStore = new MemoryEventStore();
  await judgeEvent(event({ urgent: true }), [urgentGetsKnock], knocked, knockedStore, T);
  const knockedJudgement = await judgeResult(result(), knocked, knockedStore, recorder.setting(1), { sum, now: DAY });
  expect(knockedJudgement.message?.level).toBe("quiet message");
  expect(knocked.messages.filter((message) => message.level === "knock")).toHaveLength(1);
  expect(recorder.calls).toBe(0);
  expect(await sum.total("2026-11-20")).toBe(100);
});

test("at the cost limit the knowledge is not read", async () => {
  let reads = 0;
  const recorder = recordingModel([{ confidence: 0.2, output: "o", cost: 5 }]);
  const base = recorder.setting(1);
  const setting: ModelSetting = {
    ...base,
    knowledge: {
      read: async () => {
        reads += 1;
        return [KNOWLEDGE_FILE];
      },
    },
  };
  const sum = new MemoryCostSum();
  await sum.add("2026-11-20", 1);
  const messages = await judgeMany(setting, 1, sum);
  expect(messages[0]?.rule).toBe(costLimitRule(1, 1));
  expect(reads).toBe(0);
  expect(recorder.calls).toBe(0);
});

test("a new day starts a new sum, so the model is called again", async () => {
  const recorder = recordingModel([{ confidence: 0.2, output: "o", cost: 2 }]);
  const sum = new MemoryCostSum();
  await judgeMany(recorder.setting(1), 1, sum);
  expect(recorder.calls).toBe(1);
  await judgeMany(recorder.setting(1), 1, sum, { now: new Date("2026-11-21T00:00:00Z") });
  expect(recorder.calls).toBe(2);
});

// intents/work-item-122.md, check 4; intents/work-item-102.md, check 7
test("the cost limit has no effect without a model", async () => {
  // A configuration with a cost limit and no model gives no model setting, as `src/main.ts` builds it. The limit is
  // carried only by the model setting, so without a model it never reaches the judgement; the sum of 100 is not read.
  const configuration = parseConfiguration({ costLimitPerDay: 0.01 });
  expect(configuration.costLimitPerDay).toBe(0.01);
  expect(configuration.model).toBeUndefined();
  const sum = new MemoryCostSum();
  await sum.add("2026-11-20", 100);
  const channel = listChannel();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await judgeResult(result(), channel, store, configuration.model, { sum, now: DAY });
  expect(channel.messages.map((message) => message.rule)).toEqual([NO_MODEL_RULE]);
  expect(channel.messages[0]?.rule).not.toContain("limit of the cost");
});
