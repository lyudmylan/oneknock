// The record of the judgements: intents/work-item-109.md, checks 1 to 6 and 10.
import { expect, test } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import type { Event } from "../../src/core/event.ts";
import { CLOSED_EVENT_RULE, judgeEvent, KNOWN_EVENT_RULE, NO_RULE_RULE } from "../../src/core/judge.ts";
import type { JudgementRecord, JudgementRow, Recording } from "../../src/core/judgement-record.ts";
import type { KnowledgeSource, Model, ModelOutput, ModelSetting } from "../../src/core/model.ts";
import {
  costLimitRule,
  INCONCLUSIVE_RULE,
  judgeResult,
  modelFailureRule,
  modelKnockRule,
  NO_MODEL_RULE,
  SECOND_RESULT_RULE,
  UNKNOWN_EVENT_RULE,
  type Result,
} from "../../src/core/result.ts";
import type { Rule } from "../../src/core/rule.ts";
import { judgeTimeLimit, TIME_LIMIT_RULE } from "../../src/core/time-limit.ts";
import { parseConfiguration } from "../../src/configuration.ts";
import { MemoryCostSum } from "../../src/cost/memory.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";
import { MemoryJudgementRecord } from "../../src/store/judgement-record.ts";

const T = new Date("2026-11-20T08:00:00Z");
const START = "2026-11-20T08:00:00Z";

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
  return { state: "open", identity: "event-1", startTime: START, urgent: false, ...values };
}

function result(values: Partial<Result> = {}): Result {
  return { identity: "event-1", startTime: START, inconclusive: false, text: "the text of the result", ...values };
}

function setting(output: ModelOutput | Error, extra: Partial<ModelSetting> = {}): ModelSetting {
  const model: Model = {
    async judge(): Promise<ModelOutput> {
      if (output instanceof Error) throw output;
      return output;
    },
  };
  return {
    model,
    description: { kind: "stored", options: { file: "models.json" } },
    instruction: "Judge whether a person is needed.",
    threshold: 0.7,
    timeLimitMs: 1000,
    ...extra,
  };
}

function recordingOf(record: JudgementRecord): Recording {
  return { record, rules: [urgentGetsKnock] };
}

test("an event at its arrival gives one row with its values and the rule that decided", async () => {
  const record = new MemoryJudgementRecord();
  const urgent = event({ urgent: true });
  await judgeEvent(urgent, [urgentGetsKnock], listChannel(), new MemoryEventStore(), T, recordingOf(record));
  const rows = await record.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    team: "first",
    moment: "event",
    at: T,
    identity: "event-1",
    startTime: START,
    event: urgent,
    rules: [urgentGetsKnock],
    rule: urgentGetsKnock.name,
    action: "knock",
    model: null,
    modelOutput: null,
    cost: null,
  });
});

test("a result judged by the model gives one row with every input and the output", async () => {
  const record = new MemoryJudgementRecord();
  const store = new MemoryEventStore();
  const channel = listChannel();
  await judgeEvent(event(), [urgentGetsKnock], channel, store, T);
  await store.addStep("event-1", START, { call: "read the log", output: "disk at 91 percent" });
  const knowledge: KnowledgeSource = {
    async read() {
      return [
        { path: "a.md", text: "first" },
        { path: "b.md", text: "second" },
      ];
    },
  };
  const model = setting(
    { confidence: 0.9, output: "a person is needed", cost: 0.25, model: "stored-model-1" },
    { knowledge },
  );
  const now = new Date("2026-11-20T09:00:00Z");
  await judgeResult(result(), channel, store, model, { sum: new MemoryCostSum(), now }, { ...recordingOf(record), now });
  const rows = await record.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    moment: "result",
    at: now,
    resultText: "the text of the result",
    inconclusive: false,
    steps: [{ call: "read the log", output: "disk at 91 percent" }],
    knowledge: [
      { path: "a.md", text: "first" },
      { path: "b.md", text: "second" },
    ],
    rules: [urgentGetsKnock],
    model: { kind: "stored", options: { file: "models.json" } },
    instruction: "Judge whether a person is needed.",
    threshold: 0.7,
    rule: modelKnockRule(0.9, 0.7),
    confidence: 0.9,
    modelOutput: "a person is needed",
    modelName: "stored-model-1",
    cost: 0.25,
    action: "knock",
  });
});

test("a knock at the time limit gives one row with its steps", async () => {
  const record = new MemoryJudgementRecord();
  const store = new MemoryEventStore();
  await judgeEvent(event(), [urgentGetsKnock], listChannel(), store, T);
  await store.addStep("event-1", START, { call: "read the log", output: "disk at 91 percent" });
  const now = new Date(T.getTime() + 600_000);
  await judgeTimeLimit(now, 600, listChannel(), store, recordingOf(record));
  const rows = await record.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    moment: "time limit",
    at: now,
    steps: [{ call: "read the log", output: "disk at 91 percent" }],
    timeLimitSeconds: 600,
    rule: TIME_LIMIT_RULE,
    action: "knock",
  });
});

test("a repeat of an open event is recorded with its reason and sends no message", async () => {
  const record = new MemoryJudgementRecord();
  const store = new MemoryEventStore();
  const channel = listChannel();
  const recording = recordingOf(record);
  await judgeEvent(event({ urgent: true }), [urgentGetsKnock], channel, store, T, recording);
  await judgeEvent(event({ urgent: true }), [urgentGetsKnock], channel, store, T, recording);
  await judgeEvent(event({ identity: "event-2" }), [urgentGetsKnock], channel, store, T, recording);
  await judgeEvent(event({ identity: "event-3", state: "closed" }), [urgentGetsKnock], channel, store, T, recording);
  await judgeResult(result({ identity: "unknown" }), channel, store, undefined, undefined, { ...recording, now: T });
  await judgeResult(result(), channel, store, undefined, undefined, { ...recording, now: T });
  await judgeResult(result(), channel, store, undefined, undefined, { ...recording, now: T });
  expect(channel.messages).toHaveLength(2);
  const rows = await record.rows();
  expect(rows.map((row) => [row.rule, row.action])).toEqual([
    [urgentGetsKnock.name, "knock"],
    [KNOWN_EVENT_RULE, "none"],
    [NO_RULE_RULE, "none"],
    [CLOSED_EVENT_RULE, "none"],
    [UNKNOWN_EVENT_RULE, "none"],
    [expect.stringContaining("got its knock before") as unknown, "quiet message"],
    [SECOND_RESULT_RULE, "none"],
  ]);
});

test("a failed model call keeps its reason and its cost in the row", async () => {
  const store = new MemoryEventStore();
  const channel = listChannel();
  const record = new MemoryJudgementRecord();
  const recording = { ...recordingOf(record), now: T };
  const sum = new MemoryCostSum();
  const costs = { sum, now: T };
  for (const identity of ["failing", "inconclusive", "no-model", "limit"]) {
    await judgeEvent(event({ identity }), [], channel, store, T);
  }
  await judgeResult(result({ identity: "failing" }), channel, store, setting({ failure: "no answer", cost: 0.1 }), costs, recording);
  await judgeResult(result({ identity: "inconclusive", inconclusive: true }), channel, store, setting({ failure: "x" }), costs, recording);
  await judgeResult(result({ identity: "no-model" }), channel, store, undefined, costs, recording);
  await sum.add("2026-11-20", 5);
  await judgeResult(
    result({ identity: "limit" }),
    channel,
    store,
    setting({ confidence: 0.9, output: "o", cost: 1 }, { costLimitPerDay: 1 }),
    costs,
    recording,
  );
  const rows = await record.rows();
  expect(rows[0]).toMatchObject({
    rule: modelFailureRule("no answer"),
    cost: 0.1,
    confidence: null,
    modelOutput: null,
    action: "knock",
  });
  expect(rows[1]).toMatchObject({ rule: INCONCLUSIVE_RULE, cost: null, modelOutput: null, modelName: null, knowledge: [] });
  expect(rows[2]).toMatchObject({ rule: NO_MODEL_RULE, model: null, instruction: null, threshold: null, cost: null });
  expect(rows[3]).toMatchObject({ rule: costLimitRule(5.1, 1), cost: null, modelOutput: null, action: "knock" });
});

test("a failed write of the record reaches the caller", async () => {
  const broken: JudgementRecord = {
    async write(_row: JudgementRow): Promise<void> {
      throw new Error("the write failed");
    },
  };
  const recording = recordingOf(broken);
  const store = new MemoryEventStore();
  await expect(judgeEvent(event(), [urgentGetsKnock], listChannel(), store, T, recording)).rejects.toThrow("the write failed");
  await expect(
    judgeResult(result(), listChannel(), store, undefined, undefined, { ...recording, now: T }),
  ).rejects.toThrow("the write failed");
  const waiting = new MemoryEventStore();
  await waiting.open("event-9", START, T);
  await expect(judgeTimeLimit(new Date(T.getTime() + 700_000), 600, listChannel(), waiting, recording)).rejects.toThrow(
    "the write failed",
  );
});

test("a failed channel keeps the row with the action that was asked", async () => {
  const record = new MemoryJudgementRecord();
  const failing: Channel = {
    async send(): Promise<"failed"> {
      return "failed";
    },
  };
  await expect(
    judgeEvent(event({ urgent: true }), [urgentGetsKnock], failing, new MemoryEventStore(), T, recordingOf(record)),
  ).rejects.toThrow();
  expect(await record.rows()).toMatchObject([{ rule: urgentGetsKnock.name, action: "knock" }]);
});

test("a failure of the steps after a paid call keeps the row with the cost", async () => {
  const record = new MemoryJudgementRecord();
  const store = new MemoryEventStore();
  await store.open("event-3", START, T);
  store.steps = async (): Promise<never> => {
    throw new Error("the steps failed");
  };
  const model = setting({ confidence: 0.9, output: "o", cost: 0.25 });
  await expect(
    judgeResult(result({ identity: "event-3" }), listChannel(), store, model, undefined, { ...recordingOf(record), now: T }),
  ).rejects.toThrow("the steps failed");
  expect(await record.rows()).toMatchObject([{ moment: "result", cost: 0.25, action: "knock" }]);
});

test("a row built from a setting that holds a key or a password holds neither", async () => {
  const jevKey = "jev-key-0123456789abcdef";
  const claudeKey = "claude-key-0123456789abcdef";
  const saved = { jev: process.env["ONEKNOCK_JEV_API_KEY"], claude: process.env["ONEKNOCK_CLAUDE_API_KEY"] };
  process.env["ONEKNOCK_JEV_API_KEY"] = jevKey;
  process.env["ONEKNOCK_CLAUDE_API_KEY"] = claudeKey;
  try {
    const models = [
      { kind: "jev", options: { model: "jev-1", url: "https://jev.example/judge", inputPricePerMillion: 1 } },
      { kind: "claude", options: { model: "claude-x", inputPricePerMillion: 1, outputPricePerMillion: 2 } },
    ];
    for (const { kind, options } of models) {
      const configuration = parseConfiguration({
        model: { kind, options, instruction: "Judge.", threshold: 0.7, timeLimitMs: 1000 },
      });
      const description = configuration.model?.description;
      expect(description).toEqual({ kind, options });
      const record = new MemoryJudgementRecord();
      const model = setting({ confidence: 0.9, output: "o", cost: 0.1 }, { description });
      const store = new MemoryEventStore();
      await store.open("event-1", START, T);
      await judgeResult(result(), listChannel(), store, model, undefined, { ...recordingOf(record), now: T });
      const text = JSON.stringify(await record.rows());
      expect(text).not.toContain(jevKey);
      expect(text).not.toContain(claudeKey);
      expect(text).not.toMatch(/password|apiKey/i);
    }
  } finally {
    for (const [name, value] of [["ONEKNOCK_JEV_API_KEY", saved.jev], ["ONEKNOCK_CLAUDE_API_KEY", saved.claude]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

// intents/work-item-168.md, check 4
test("the record names the setting that turns off thinking with the options of the model", async () => {
  const options = { model: "claude-haiku-5-5", inputPricePerMillion: 0.1, outputPricePerMillion: 0.5, thinking: "disabled" };
  // The check of the configuration needs no key: the key is read when a call starts.
  const configuration = parseConfiguration({
    model: { kind: "claude", options, instruction: "Judge.", threshold: 0.7, timeLimitMs: 1000 },
  });
  const description = configuration.model?.description;
  expect(description).toEqual({ kind: "claude", options });
  const record = new MemoryJudgementRecord();
  const store = new MemoryEventStore();
  await store.open("event-1", START, T);
  const model = setting({ confidence: 0.9, output: "o", cost: 0.1 }, { description });
  await judgeResult(result(), listChannel(), store, model, undefined, { ...recordingOf(record), now: T });
  const rows = await record.rows();
  expect(rows).toHaveLength(1);
  expect(rows[0]?.model).toEqual({ kind: "claude", options });
});

test("with no record the judgements give the same messages as before", async () => {
  const run = async (withRecord: boolean): Promise<Message[]> => {
    const channel = listChannel();
    const store = new MemoryEventStore();
    const record = new MemoryJudgementRecord();
    const recording = withRecord ? recordingOf(record) : undefined;
    await judgeEvent(event({ urgent: true }), [urgentGetsKnock], channel, store, T, recording);
    await judgeEvent(event({ identity: "event-2" }), [urgentGetsKnock], channel, store, T, recording);
    await store.addStep("event-2", START, { call: "c", output: "o" });
    const model = setting({ confidence: 0.2, output: "o", cost: 0.1 });
    await judgeResult(result({ identity: "event-2" }), channel, store, model, undefined, recording === undefined ? undefined : { ...recording, now: T });
    await judgeTimeLimit(new Date(T.getTime() + 700_000), 600, channel, store, recording);
    return channel.messages;
  };
  expect(await run(false)).toEqual(await run(true));
});
