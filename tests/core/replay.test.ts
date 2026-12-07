// The replay of a saved judgement: intents/work-item-111.md, checks 1 to 5.
import { expect, test } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import { judgeEvent } from "../../src/core/judge.ts";
import type { JudgementRow } from "../../src/core/judgement-record.ts";
import type { Model } from "../../src/core/model.ts";
import { countOutcomes, replay, type ReplayToday } from "../../src/core/replay.ts";
import { judgeResult, modelKnockRule } from "../../src/core/result.ts";
import type { Rule } from "../../src/core/rule.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";
import { MemoryJudgementRecord } from "../../src/store/judgement-record.ts";

const urgentKnock: Rule = { name: "urgent gets a knock", when: { value: "urgent", equals: true }, action: "knock" };
const urgentQuiet: Rule = { name: "urgent gets a quiet message", when: { value: "urgent", equals: true }, action: "quiet message" };
const description = { kind: "claude", options: { model: "claude-haiku-5-5" } };

const base: JudgementRow = {
  moment: "result",
  at: new Date("2026-11-20T08:00:00Z"),
  identity: "event-1",
  startTime: "2026-11-20T08:00:00Z",
  event: null,
  resultText: "the disk is full",
  inconclusive: false,
  steps: [],
  knowledge: [],
  rules: [urgentKnock],
  model: description,
  instruction: "Judge.",
  threshold: 0.7,
  timeLimitSeconds: null,
  rule: modelKnockRule(0.8, 0.7),
  confidence: 0.8,
  modelOutput: '{"confidence":0.8}',
  modelName: "claude-haiku-5-5-20260101",
  cost: 0.001,
  action: "knock",
};

const eventRow: JudgementRow = {
  ...base,
  moment: "event",
  event: { state: "open", identity: "event-1", startTime: "2026-11-20T08:00:00Z", urgent: true },
  resultText: null,
  inconclusive: null,
  model: null,
  instruction: null,
  threshold: null,
  rule: urgentKnock.name,
  confidence: null,
  modelOutput: null,
  modelName: null,
  cost: null,
};

const todayModel = { description, instruction: "Judge.", threshold: 0.7 };

// intents/work-item-111.md, check 1
test("a changed rule gives a new action for a stored judgement", () => {
  const outcome = replay(eventRow, { rules: [urgentQuiet], model: null });
  expect(outcome).toEqual({
    verdict: "changed",
    then: { action: "knock", rule: urgentKnock.name },
    now: { action: "quiet message", rule: urgentQuiet.name },
  });
  expect(replay(eventRow, { rules: [urgentKnock], model: null }).verdict).toBe("kept");
  expect(replay(eventRow, { rules: [], model: null })).toMatchObject({ verdict: "changed", now: { action: "none" } });
});

// intents/work-item-111.md, check 2
test("a changed threshold gives a new action from the stored confidence", () => {
  const raised = replay(base, { rules: [], model: { ...todayModel, threshold: 0.9 } });
  expect(raised).toMatchObject({
    verdict: "changed",
    then: { action: "knock" },
    now: { action: "quiet message", rule: "the model confidence 0.8 is below the threshold 0.9" },
  });
  expect(replay(base, { rules: [], model: { ...todayModel, threshold: 0.8 } })).toMatchObject({ verdict: "kept" });
});

// intents/work-item-111.md, check 3
test("a replay calls no model", async () => {
  let calls = 0;
  const model: Model = {
    judge: () => {
      calls += 1;
      throw new Error("a replay must not call the model");
    },
  };
  // The model exists beside the replay, and the replay has no way to reach it: it takes values only.
  const today: ReplayToday = { rules: [urgentKnock], model: { ...todayModel, threshold: 0.9 } };
  const outcomes = [replay(base, today), replay(eventRow, today)];
  expect(outcomes.map((outcome) => outcome.verdict)).toEqual(["changed", "kept"]);
  expect(calls).toBe(0);
  void model;
});

// intents/work-item-111.md, check 4
test("a changed model or a changed instruction needs a new call and gives no action", () => {
  for (const model of [
    { ...todayModel, description: { kind: "claude", options: { model: "claude-sonnet-5-5" } } },
    { ...todayModel, instruction: "Judge again." },
  ]) {
    const outcome = replay(base, { rules: [], model });
    expect(outcome.verdict).toBe("needs a new call");
    expect(outcome).not.toHaveProperty("now");
  }
  // No model today, or a row that does not name its model, needs a call too.
  expect(replay(base, { rules: [], model: null }).verdict).toBe("needs a new call");
  expect(replay({ ...base, model: null }, { rules: [], model: todayModel }).verdict).toBe("needs a new call");
  // The same model with the keys in another order is the same model.
  const reordered = { description: { options: { model: "claude-haiku-5-5" }, kind: "claude" }, instruction: "Judge.", threshold: 0.7 };
  expect(replay(base, { rules: [], model: reordered }).verdict).toBe("kept");
  // A row that no model decided is replayed with the rules alone.
  expect(replay(eventRow, { rules: [urgentKnock], model: { ...todayModel, instruction: "Other." } }).verdict).toBe("kept");
  expect(countOutcomes([replay(base, { rules: [], model: null }), replay(eventRow, { rules: [urgentQuiet], model: null }), replay(eventRow, { rules: [urgentKnock], model: null })])).toEqual({
    kept: 1,
    changed: 1,
    needsNewCall: 1,
  });
});

// intents/work-item-111.md, check 5
test("a replay sends no message and changes no row", async () => {
  const channel: Channel = {
    send: () => {
      throw new Error("a replay must not send");
    },
  } as unknown as Channel;
  // Real judgements fill the record first, through a channel that works.
  const sent: unknown[] = [];
  const working: Channel = {
    send: async (message: Message) => {
      sent.push(message);
      return "accepted";
    },
  };
  const record = new MemoryJudgementRecord();
  const store = new MemoryEventStore();
  const recording = { record, rules: [urgentKnock] };
  await judgeEvent({ state: "open", identity: "e", startTime: "t", urgent: true }, [urgentKnock], working, store, new Date("2026-11-20T08:00:00Z"), recording);
  await judgeResult({ identity: "e", startTime: "t", inconclusive: false, text: "x" }, working, store, undefined, undefined, { ...recording, now: new Date("2026-11-20T08:01:00Z") });
  const before = await record.rows();
  expect(before).toHaveLength(2);
  const sentBefore = sent.length;
  const frozen = structuredClone(before);
  const today: ReplayToday = { rules: [urgentQuiet], model: todayModel };
  const outcomes = before.map((row) => replay(row, today));
  expect(outcomes.map((outcome) => outcome.verdict)).toEqual(["changed", "kept"]);
  // The record holds the same rows, nothing was sent, and the rows read were not changed.
  expect(await record.rows()).toEqual(before);
  expect(before).toEqual(frozen);
  expect(sent.length).toBe(sentBefore);
  void channel;
});
