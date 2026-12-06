// The configuration file. intents/work-item-98.md, checks 1 to 3.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import { defaultConfiguration, readConfiguration } from "../src/configuration.ts";
import { firstFormats } from "../src/first-format.ts";
import { urgentGetsKnock } from "../src/first-rule.ts";

async function withFile<T>(content: string, use: (path: string) => T): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-configuration-"));
  try {
    const path = join(folder, "configuration.json");
    await writeFile(path, content, "utf8");
    return use(path);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const alert = (labels: Record<string, string>, fingerprint: string): Record<string, unknown> => ({
  status: "firing",
  labels,
  startsAt: "2026-11-20T08:00:00Z",
  fingerprint,
});

test("a valid file gives the rules, the time limit and the formats", async () => {
  const rule = { name: "a paged alert", when: { value: "urgent", equals: true }, action: "quiet message" };
  const file = {
    rules: [rule],
    timeLimitSeconds: 90,
    formats: { pager: { kind: "alertmanager", options: { urgentLabel: "priority", urgentValue: "page" } } },
  };
  const configuration = await withFile(JSON.stringify(file), (path) => readConfiguration(path));
  expect(configuration.rules).toEqual([rule]);
  expect(configuration.timeLimitSeconds).toBe(90);
  expect(Object.keys(configuration.formats)).toEqual(["pager"]);
  const result = configuration.formats["pager"]?.read({
    version: "4",
    alerts: [alert({ priority: "page" }, "a"), alert({ severity: "critical" }, "b")],
  });
  if (result === undefined || "reason" in result) {
    throw new Error("the format did not read the call");
  }
  expect(result.events.map((event) => event.urgent)).toEqual([true, false]);
  // A field that the file leaves out keeps the value of today.
  const partial = await withFile('{"timeLimitSeconds": 1}', (path) => readConfiguration(path));
  expect(partial.timeLimitSeconds).toBe(1);
  expect(partial.rules).toEqual([urgentGetsKnock]);
  expect(Object.keys(partial.formats)).toEqual(Object.keys(firstFormats));
});

test("a missing file, a file that is no JSON, and a wrong value are refused", async () => {
  expect(() => readConfiguration(join(tmpdir(), "oneknock-no-such-file", "c.json"))).toThrow("ONEKNOCK_CONFIG_FILE");
  const secret = "secret-value-12345";
  const rule = { name: "r", when: { value: "urgent", equals: true }, action: "knock" };
  const format = { kind: "alertmanager", options: { urgentLabel: "a", urgentValue: "b" } };
  const cases: [string, string][] = [
    ["no JSON", `not json ${secret}`],
    ["the file", "[]"],
    ["the file", "null"],
    ["timeLimitSeconds", JSON.stringify({ timeLimitSeconds: 0 })],
    ["timeLimitSeconds", JSON.stringify({ timeLimitSeconds: 86401 })],
    ["timeLimitSeconds", JSON.stringify({ timeLimitSeconds: 1.5 })],
    ["timeLimitSeconds", JSON.stringify({ timeLimitSeconds: secret })],
    ["formats.x.kind", JSON.stringify({ formats: { x: { kind: secret, options: {} } } })],
    ["formats.x.options.urgentValue", JSON.stringify({ formats: { x: { kind: "alertmanager", options: { urgentLabel: "a" } } } })],
    ["formats.x.options.urgentLabel", JSON.stringify({ formats: { x: { ...format, options: { urgentLabel: 1, urgentValue: "b" } } } })],
    ["formats", JSON.stringify({ formats: [] })],
    ["rules[0].action", JSON.stringify({ rules: [{ name: "r", when: rule.when }] })],
    ["rules[0].action", JSON.stringify({ rules: [{ ...rule, action: secret }] })],
    ["rules[0].when.value", JSON.stringify({ rules: [{ ...rule, when: { value: secret, equals: true } }] })],
    ["rules[0].when.equals", JSON.stringify({ rules: [{ ...rule, when: { value: "urgent", equals: 3 } }] })],
    ["rules[0].when.equals", JSON.stringify({ rules: [{ ...rule, when: { value: "urgent", equals: "yes" } }] })],
    ["rules[0].when.equals", JSON.stringify({ rules: [{ ...rule, when: { value: "state", equals: true } }] })],
    ["rules[0].name", JSON.stringify({ rules: [{ ...rule, name: 5 }] })],
    ["rules", JSON.stringify({ rules: "knock" })],
    ["port", JSON.stringify({ port: 80 })],
  ];
  for (const [field, content] of cases) {
    const message = await withFile(content, (path) => {
      try {
        readConfiguration(path);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    });
    expect(message, content).toContain(field === "no JSON" ? "no JSON" : field);
    expect(message).not.toContain(secret);
  }
});

test("with no file named the configuration holds the values of today", () => {
  const configuration = readConfiguration(undefined);
  expect(configuration.rules).toEqual([urgentGetsKnock]);
  expect(configuration.timeLimitSeconds).toBe(600);
  expect(configuration.formats).toEqual(firstFormats);
  expect(defaultConfiguration().formats).not.toBe(firstFormats);
});
