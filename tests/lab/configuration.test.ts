// The lab configuration `lab/configuration.json`: the Claude model of the lab, its threshold and its cost limit.
// No test calls the Claude API and no test needs a key.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, expect, test } from "vitest";

import { parseConfiguration } from "../../src/configuration.ts";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");
const json = (name: string): Record<string, unknown> => JSON.parse(read(name)) as Record<string, unknown>;

type LabModel = {
  kind: string;
  options: { model: string; inputPricePerMillion: number; outputPricePerMillion: number; thinking?: string };
  instruction: string;
  threshold: number;
  timeLimitMs: number;
};
const labModel = (): LabModel => json("lab/configuration.json")["model"] as LabModel;

let savedKey: string | undefined;
beforeEach(() => {
  savedKey = process.env["ONEKNOCK_CLAUDE_API_KEY"];
  delete process.env["ONEKNOCK_CLAUDE_API_KEY"];
});
afterEach(() => {
  if (savedKey !== undefined) {
    process.env["ONEKNOCK_CLAUDE_API_KEY"] = savedKey;
  }
});

// intents/work-item-161.md, check 1
test("the lab configuration selects a claude model with its prices, its threshold and a cost limit", () => {
  // The check of the configuration passes with no key in the environment: the key is read when a call starts.
  const configuration = parseConfiguration(json("lab/configuration.json"));
  expect(configuration.modelKind).toBe("claude");
  expect(configuration.model?.description).toEqual({ kind: "claude", options: labModel().options });
  const model = labModel();
  // An exact model name, not an alias that moves.
  expect(model.options.model).toMatch(/^claude-[a-z]+-\d+-\d+$/);
  expect(model.options.model).not.toMatch(/latest/);
  for (const price of [model.options.inputPricePerMillion, model.options.outputPricePerMillion]) {
    expect(typeof price).toBe("number");
    expect(price).toBeGreaterThan(0);
  }
  expect(configuration.model?.instruction).toBe(model.instruction);
  expect(model.instruction.length).toBeGreaterThan(100);
  expect(configuration.model?.threshold).toBeGreaterThanOrEqual(0);
  expect(configuration.model?.threshold).toBeLessThanOrEqual(1);
  expect(configuration.model?.timeLimitMs).toBeGreaterThanOrEqual(1);
  expect(configuration.model?.timeLimitMs).toBeLessThanOrEqual(600000);
  expect(configuration.costLimitPerDay).toBeGreaterThan(0);
});

// intents/work-item-168.md, check 5
test("the lab configuration turns off thinking for its claude model", () => {
  const model = labModel();
  expect(model.kind).toBe("claude");
  expect(model.options.model).toBe("claude-haiku-5-5");
  expect(model.options.thinking).toBe("disabled");
  // The check of the configuration passes, and the setting stands in the description for the record.
  const configuration = parseConfiguration(json("lab/configuration.json"));
  expect(configuration.model?.description).toEqual({ kind: "claude", options: { ...model.options, thinking: "disabled" } });
});

// intents/work-item-161.md, check 2
test("the lab configuration differs from the default only by the model and the cost limit", () => {
  const lab = json("lab/configuration.json");
  const defaults = json("on-call/configuration.json");
  const { model, costLimitPerDay, ...rest } = lab;
  expect(model).toBeDefined();
  expect(costLimitPerDay).toBeDefined();
  expect(rest).toEqual(defaults);
  // The default of the on-call use case stays with no model and no cost limit.
  expect(Object.keys(defaults)).not.toContain("model");
  expect(Object.keys(defaults)).not.toContain("costLimitPerDay");
});

// intents/work-item-161.md, check 3
test("the instruction of the lab names no scenario", () => {
  // The range of the answer, "from 0 to 1", is the one place for digits; the rest is checked.
  const instruction = labModel().instruction.toLowerCase().replace("from 0 to 1", "");
  const words = new Set(instruction.split(/[^a-z0-9_]+/).filter((word) => word !== ""));
  const folder = join(root, "lab", "scenarios");
  const files = readdirSync(folder).filter((name) => name.endsWith(".json"));
  // The four first scenarios and the two short faults (#178).
  expect(files.length).toBe(6);
  const forbidden = new Set<string>();
  const add = (text: string): void => {
    const lower = text.toLowerCase();
    forbidden.add(lower);
    // Each word of a name, a path or a field, and its form without a plural "s".
    for (const word of lower.split(/[^a-z0-9_]+/).filter((item) => item !== "")) {
      forbidden.add(word);
      forbidden.add(word.replace(/s$/, ""));
    }
  };
  for (const file of files) {
    const scenario = JSON.parse(readFileSync(join(folder, file), "utf8")) as {
      name: string;
      state: string;
      requests: { method: string; path: string; body?: Record<string, unknown> }[];
      start?: { method: string; path: string; body?: Record<string, unknown> }[];
      end?: { method: string; path: string; body?: Record<string, unknown> }[];
      after?: { method: string; path: string; body?: Record<string, unknown> }[];
    };
    add(file);
    add(file.replace(/\.json$/, ""));
    add(scenario.name);
    add(scenario.state);
    for (const request of [...scenario.requests, ...(scenario.start ?? []), ...(scenario.end ?? []), ...(scenario.after ?? [])]) {
      add(request.path);
      for (const [key, value] of Object.entries(request.body ?? {})) {
        add(key);
        add(String(value));
      }
    }
  }
  // The names of the seeded defects.
  add("d1");
  add("d2");
  for (const text of forbidden) {
    if (/^[a-z0-9_]+$/.test(text)) {
      expect(words.has(text), `the instruction holds the word ${text}`).toBe(false);
    } else {
      expect(instruction, `the instruction holds ${text}`).not.toContain(text);
    }
  }
  // No number of a scenario: the only digits are those of the range of the answer.
  expect(labModel().instruction).toContain("from 0 to 1");
  expect(instruction).not.toMatch(/\d/);
});
