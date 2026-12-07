// The command of the replay: intents/work-item-111.md, checks 6 and 7.
import { expect, test } from "vitest";

import type { JudgementRow } from "../src/core/judgement-record.ts";
import { modelKnockRule } from "../src/core/result.ts";
import type { Rule } from "../src/core/rule.ts";
import { runReplay, todayOf } from "../src/replay.ts";
import { MemoryJudgementRecord } from "../src/store/judgement-record.ts";
import { defaultConfiguration } from "../src/configuration.ts";

const urgentQuiet: Rule = { name: "urgent gets a quiet message", when: { value: "urgent", equals: true }, action: "quiet message" };
const description = { kind: "claude", options: { model: "claude-haiku-5-5" } };

function eventRow(identity: string, at: string): JudgementRow {
  return {
    moment: "event",
    at: new Date(at),
    identity,
    startTime: "2026-11-20T08:00:00Z",
    event: { state: "open", identity, startTime: "2026-11-20T08:00:00Z", urgent: true },
    resultText: null,
    inconclusive: null,
    steps: [],
    knowledge: [],
    rules: [],
    model: null,
    instruction: null,
    threshold: null,
    timeLimitSeconds: null,
    rule: "an urgent event gets a knock",
    confidence: null,
    modelOutput: null,
    modelName: null,
    cost: null,
    action: "knock",
  };
}

function resultRow(identity: string, at: string): JudgementRow {
  return {
    ...eventRow(identity, at),
    moment: "result",
    event: null,
    resultText: "text",
    inconclusive: false,
    model: description,
    instruction: "Judge.",
    threshold: 0.7,
    rule: modelKnockRule(0.8, 0.7),
    confidence: 0.8,
    modelOutput: "{}",
  };
}

async function filled(): Promise<MemoryJudgementRecord> {
  const record = new MemoryJudgementRecord();
  await record.write(eventRow("a", "2026-11-20T08:00:00Z"));
  await record.write(resultRow("a", "2026-11-20T08:05:00Z"));
  await record.write(eventRow("b", "2026-11-20T09:00:00Z"));
  await record.write(eventRow("c", "2026-11-21T09:00:00Z"));
  return record;
}

const today = { rules: [urgentQuiet], model: { description: { kind: "claude", options: { model: "claude-sonnet-5-5" } }, instruction: "Judge.", threshold: 0.7 } };

// intents/work-item-111.md, check 6
test("a range gives each judgement and the counts at the end", async () => {
  const lines: string[] = [];
  const code = await runReplay(["--from", "2026-11-20T00:00:00Z", "--to", "2026-11-21T00:00:00Z"], await filled(), today, (line) => lines.push(line));
  expect(code).toBe(0);
  // The order of the record, and the row of another day is not in the range.
  expect(lines.filter((line) => /^[abc] /.test(line)).map((line) => line.slice(0, 1))).toEqual(["a", "a", "b"]);
  expect(lines.some((line) => line.includes("now: quiet message (urgent gets a quiet message)"))).toBe(true);
  expect(lines.some((line) => line.includes("needs a new call, which is an evaluation"))).toBe(true);
  expect(lines.at(-1)).toBe("kept: 0, changed: 2, needs a new call: 1");
});

// intents/work-item-111.md, check 7
test("one judgement gives its action of then and its action of now", async () => {
  const lines: string[] = [];
  const code = await runReplay(["--identity", "b", "--start-time", "2026-11-20T08:00:00Z"], await filled(), today, (line) => lines.push(line));
  expect(code).toBe(0);
  expect(lines).toContain("  then: knock (an urgent event gets a knock)");
  expect(lines).toContain("  now: quiet message (urgent gets a quiet message)");
  expect(lines.at(-1)).toBe("kept: 0, changed: 1, needs a new call: 0");

  const none: string[] = [];
  expect(await runReplay(["--identity", "zzz", "--start-time", "t"], await filled(), today, (line) => none.push(line))).toBe(1);
  expect(none).toEqual(["no judgement matches"]);

  const wrong: string[] = [];
  expect(await runReplay(["--identity", "b"], await filled(), today, (line) => wrong.push(line))).toBe(2);
  expect(wrong[0]).toContain("together");
});

test("the configuration of today gives values and no model call", () => {
  const values = todayOf(defaultConfiguration());
  expect(values.rules.length).toBeGreaterThan(0);
  expect(Object.keys(values)).toEqual(["rules", "model"]);
});
