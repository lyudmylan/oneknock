// The configuration file. intents/work-item-98.md, checks 1 to 3.
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { expect, test } from "vitest";

import { readFileSync } from "node:fs";

import { DEFAULT_CONFIGURATION_FILE, checkConfiguration, defaultConfiguration, readConfiguration } from "../src/configuration.ts";

const defaultFile = (): { rules: unknown[]; timeLimitSeconds: number; formats: Record<string, unknown> } =>
  JSON.parse(readFileSync(DEFAULT_CONFIGURATION_FILE, "utf8"));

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
});

// intents/work-item-99.md, check 3
test("a field that the file leaves out keeps the value of the default file", async () => {
  const partial = await withFile('{"timeLimitSeconds": 1}', (path) => readConfiguration(path));
  expect(partial.timeLimitSeconds).toBe(1);
  expect(partial.rules).toEqual(defaultFile().rules);
  expect(Object.keys(partial.formats)).toEqual(Object.keys(defaultFile().formats));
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

// intents/work-item-99.md, check 1
test("the default file of the on-call use case passes the check of the configuration", () => {
  const configuration = checkConfiguration(defaultFile(), undefined);
  expect(configuration.rules).toEqual([
    { name: "an urgent event gets a knock", when: { value: "urgent", equals: true }, action: "knock" },
  ]);
  expect(configuration.timeLimitSeconds).toBe(600);
  expect(Object.keys(configuration.formats)).toEqual(["alertmanager"]);
  const alert = (severity: string, fingerprint: string): Record<string, unknown> => ({
    status: "firing",
    labels: { severity },
    startsAt: "2026-11-20T08:00:00Z",
    fingerprint,
  });
  const result = configuration.formats["alertmanager"]?.read({
    version: "4",
    alerts: [alert("critical", "a"), alert("warning", "b")],
  });
  if (result === undefined || "reason" in result) {
    throw new Error("the format did not read the call");
  }
  expect(result.events.map((event) => event.urgent)).toEqual([true, false]);
  // The default file itself must hold each field.
  expect(() => checkConfiguration({}, undefined)).toThrow("default file");
});

// intents/work-item-99.md, check 2
test("with no file named the configuration is a copy of the default file", () => {
  const configuration = readConfiguration(undefined);
  expect(configuration.rules).toEqual(defaultFile().rules);
  expect(configuration.timeLimitSeconds).toBe(defaultFile().timeLimitSeconds);
  expect(Object.keys(configuration.formats)).toEqual(Object.keys(defaultFile().formats));
  // A team changes its copy; the default does not change.
  configuration.rules.length = 0;
  configuration.timeLimitSeconds = 1;
  expect(defaultConfiguration().rules).toEqual(defaultFile().rules);
  expect(defaultConfiguration().timeLimitSeconds).toBe(600);
});

// intents/work-item-101.md, check 7
test("the knowledge setting is checked with its folder and its limit", async () => {
  expect(defaultConfiguration().knowledge).toBeUndefined();
  expect(defaultFile()).not.toHaveProperty("knowledge");
  const folder = await mkdtemp(join(tmpdir(), "oneknock-knowledge-config-"));
  try {
    await writeFile(join(folder, "secret.md"), "SECRET CONTENT", "utf8");
    const knowledge = (values: Record<string, unknown> = {}): Record<string, unknown> => ({
      folder,
      limitBytes: 1000,
      ...values,
    });
    const configuration = await withFile(JSON.stringify({ knowledge: knowledge() }), (path) => readConfiguration(path));
    expect(await configuration.knowledge?.read()).toEqual([{ path: "secret.md", text: "SECRET CONTENT" }]);
    expect((await withFile("{}", (path) => readConfiguration(path))).knowledge).toBeUndefined();

    const wrong: [unknown, string][] = [
      [knowledge({ limitBytes: 0 }), "knowledge.limitBytes"],
      [knowledge({ limitBytes: -5 }), "knowledge.limitBytes"],
      [knowledge({ limitBytes: 1.5 }), "knowledge.limitBytes"],
      [knowledge({ limitBytes: "1000" }), "knowledge.limitBytes"],
      [{ folder }, "knowledge.limitBytes"],
      [knowledge({ folder: "" }), "knowledge.folder"],
      [knowledge({ folder: 3 }), "knowledge.folder"],
      [{ limitBytes: 10 }, "knowledge.folder"],
      [knowledge({ extra: 1 }), "knowledge.extra"],
      ["a folder", "knowledge"],
      [[], "knowledge"],
    ];
    for (const [value, field] of wrong) {
      let message = "";
      try {
        await withFile(JSON.stringify({ knowledge: value }), (path) => readConfiguration(path));
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message, field).toContain(field);
      expect(message).not.toContain("SECRET");
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// intents/work-item-102.md, check 7
test("the cost limit setting is checked", async () => {
  expect(defaultConfiguration().costLimitPerDay).toBeUndefined();
  expect(defaultFile()).not.toHaveProperty("costLimitPerDay");
  expect((await withFile("{}", (path) => readConfiguration(path))).costLimitPerDay).toBeUndefined();
  for (const limit of [5, 0.5]) {
    const configuration = await withFile(JSON.stringify({ costLimitPerDay: limit }), (path) => readConfiguration(path));
    expect(configuration.costLimitPerDay).toBe(limit);
  }
  for (const value of [0, -1, "5", null, true, [], {}]) {
    let message = "";
    try {
      await withFile(JSON.stringify({ costLimitPerDay: value }), (path) => readConfiguration(path));
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message, JSON.stringify(value)).toContain("costLimitPerDay");
  }
});

// intents/work-item-100.md, check 7
test("the model setting is checked with its threshold and its time limit", async () => {
  expect(defaultConfiguration().model).toBeUndefined();
  expect(defaultFile()).not.toHaveProperty("model");
  const folder = await mkdtemp(join(tmpdir(), "oneknock-model-"));
  try {
    const stored = join(folder, "stored.json");
    await writeFile(stored, JSON.stringify({ "event-1": { confidence: 0.9, output: "o", cost: 0 } }), "utf8");
    const model = (values: Record<string, unknown> = {}): Record<string, unknown> => ({
      kind: "stored",
      options: { file: stored },
      instruction: "Judge whether a person is needed.",
      threshold: 0.6,
      timeLimitMs: 2000,
      ...values,
    });
    const configuration = await withFile(JSON.stringify({ model: model() }), (path) => readConfiguration(path));
    expect(configuration.model?.instruction).toBe("Judge whether a person is needed.");
    expect(configuration.model?.threshold).toBe(0.6);
    expect(configuration.model?.timeLimitMs).toBe(2000);
    expect(await configuration.model?.model.judge({ identity: "event-1", startTime: "s", text: "t", knowledge: [] })).toMatchObject({
      confidence: 0.9,
    });
    expect((await withFile("{}", (path) => readConfiguration(path))).model).toBeUndefined();

    const wrong: [Record<string, unknown>, string][] = [
      [model({ threshold: 1.5 }), "model.threshold"],
      [model({ threshold: -0.1 }), "model.threshold"],
      [model({ threshold: "0.5" }), "model.threshold"],
      [model({ timeLimitMs: 0 }), "model.timeLimitMs"],
      [model({ timeLimitMs: 1.5 }), "model.timeLimitMs"],
      [model({ kind: "unknown" }), "model.kind"],
      [model({ instruction: "" }), "model.instruction"],
      [model({ extra: 1 }), "model.extra"],
      [model({ options: { file: stored, more: 1 } }), "model.options.more"],
      [model({ options: {} }), "model.options.file"],
      [model({ options: { file: join(folder, "absent.json") } }), "model.options.file"],
    ];
    for (const [value, field] of wrong) {
      let message = "";
      try {
        await withFile(JSON.stringify({ model: value }), (path) => readConfiguration(path));
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message, field).toContain(field);
      expect(message).not.toContain("Judge whether");
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// intents/work-item-103.md, check 8
test("the settings of the tries are checked", async () => {
  const defaults = defaultConfiguration();
  expect(defaults.channelTries).toBe(3);
  expect(defaults.channelWaitMs).toBe(1000);
  expect(defaults.channelTimeLimitMs).toBe(10000);
  const own = await withFile(
    JSON.stringify({ channelTries: 1, channelWaitMs: 0, channelTimeLimitMs: 50 }),
    (path) => readConfiguration(path),
  );
  expect([own.channelTries, own.channelWaitMs, own.channelTimeLimitMs]).toEqual([1, 0, 50]);
  const left = await withFile("{}", (path) => readConfiguration(path));
  expect(left.channelTries).toBe(3);
  const wrong: [string, unknown][] = [
    ["channelTries", 0],
    ["channelTries", 1.5],
    ["channelTries", "3"],
    ["channelWaitMs", -1],
    ["channelWaitMs", "1"],
    ["channelTimeLimitMs", 0],
    ["channelTimeLimitMs", null],
  ];
  for (const [field, value] of wrong) {
    const message = await withFile(JSON.stringify({ [field]: value }), (path) => {
      try {
        readConfiguration(path);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    });
    expect(message, field).toContain(field);
  }
});

// intents/work-item-104.md, check 7
test("the channel kind and the server are checked", async () => {
  const read = (data: unknown) => withFile(JSON.stringify(data), (path) => readConfiguration(path));
  const message = (data: unknown) =>
    withFile(JSON.stringify(data), (path) => {
      try {
        readConfiguration(path);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    });
  expect(defaultConfiguration().channel).toEqual({ kind: "recording" });
  expect((await read({})).channel).toEqual({ kind: "recording" });
  expect((await read({ channel: { kind: "recording" } })).channel).toEqual({ kind: "recording" });
  expect((await read({ channel: { kind: "bark" } })).channel).toEqual({ kind: "bark", server: "https://api.day.app" });
  expect((await read({ channel: { kind: "bark", server: "https://bark.example.test:8443" } })).channel).toEqual({
    kind: "bark",
    server: "https://bark.example.test:8443",
  });
  const wrong: [string, unknown][] = [
    ["channel", "bark"],
    ["channel.kind", { kind: "pager" }],
    ["channel.kind", {}],
    ["channel.server", { kind: "bark", server: "" }],
    ["channel.server", { kind: "bark", server: "not an address" }],
    ["channel.server", { kind: "bark", server: "ftp://bark.example.test" }],
    ["channel.server", { kind: "bark", server: "https://bark.example.test/?a=1" }],
    ["channel.server", { kind: "bark", server: "https://bark.example.test/#x" }],
    ["channel.server", { kind: "bark", server: "https://user:pass@bark.example.test" }],
    ["channel.server", { kind: "recording", server: "https://bark.example.test" }],
    ["channel.deviceKey", { kind: "bark", deviceKey: "x" }],
  ];
  for (const [field, channel] of wrong) {
    expect(await message({ channel }), field).toContain(field);
  }
});

// intents/work-item-105.md, check 7
test("the ntfy channel kind and the server are checked", async () => {
  const read = (data: unknown) => withFile(JSON.stringify(data), (path) => readConfiguration(path));
  const message = (data: unknown) =>
    withFile(JSON.stringify(data), (path) => {
      try {
        readConfiguration(path);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    });
  expect((await read({ channel: { kind: "ntfy" } })).channel).toEqual({ kind: "ntfy", server: "https://ntfy.sh" });
  expect((await read({ channel: { kind: "ntfy", server: "https://ntfy.example.test:8443" } })).channel).toEqual({
    kind: "ntfy",
    server: "https://ntfy.example.test:8443",
  });
  expect(defaultConfiguration().channel).toEqual({ kind: "recording" });
  const wrong: [string, unknown][] = [
    ["channel.kind", { kind: "ntfi" }],
    ["channel.server", { kind: "ntfy", server: "" }],
    ["channel.server", { kind: "ntfy", server: "not an address" }],
    ["channel.server", { kind: "ntfy", server: "ftp://ntfy.example.test" }],
    ["channel.server", { kind: "ntfy", server: "https://ntfy.example.test/?a=1" }],
    ["channel.server", { kind: "ntfy", server: "https://ntfy.example.test/#x" }],
    ["channel.server", { kind: "ntfy", server: "https://user:pass@ntfy.example.test" }],
    ["channel.topic", { kind: "ntfy", topic: "x" }],
    ["channel.token", { kind: "ntfy", token: "x" }],
  ];
  for (const [field, channel] of wrong) {
    expect(await message({ channel }), field).toContain(field);
  }
});

// intents/work-item-107.md, check 11
test("the model of the kind claude is checked by its options", async () => {
  const claude = (options: Record<string, unknown> = {}, values: Record<string, unknown> = {}): Record<string, unknown> => ({
    kind: "claude",
    options: { model: "claude-haiku-5-5", inputPricePerMillion: 0.1, outputPricePerMillion: 0.5, ...options },
    instruction: "Judge whether a person is needed.",
    threshold: 0.6,
    timeLimitMs: 2000,
    ...values,
  });
  const read = (model: unknown) => withFile(JSON.stringify({ model }), (path) => readConfiguration(path));
  const message = (model: unknown) =>
    withFile(JSON.stringify({ model }), (path) => {
      try {
        readConfiguration(path);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    });
  const good = await read(claude());
  expect(good.modelKind).toBe("claude");
  expect(good.model?.threshold).toBe(0.6);
  expect(good.model?.timeLimitMs).toBe(2000);
  expect((await read(claude({ inputPricePerMillion: 0, outputPricePerMillion: 0 }))).modelKind).toBe("claude");
  // The kind jev keeps its options.
  const jev = await read({
    kind: "jev",
    options: { model: "jev-1.14.0", url: "https://jev.example.test/v1/systemone", inputPricePerMillion: 0.042 },
    instruction: "i",
    threshold: 0.5,
    timeLimitMs: 100,
  });
  expect(jev.modelKind).toBe("jev");
  const wrong: [string, unknown][] = [
    ["model.options.model", claude({ model: "" })],
    ["model.options.model", claude({ model: undefined })],
    ["model.options.model", claude({ model: 5 })],
    ["model.options.inputPricePerMillion", claude({ inputPricePerMillion: -1 })],
    ["model.options.inputPricePerMillion", claude({ inputPricePerMillion: "0.1" })],
    ["model.options.inputPricePerMillion", claude({ inputPricePerMillion: undefined })],
    ["model.options.outputPricePerMillion", claude({ outputPricePerMillion: -1 })],
    ["model.options.outputPricePerMillion", claude({ outputPricePerMillion: undefined })],
    ["model.options.url", claude({ url: "https://x.example.test" })],
    ["model.options.file", claude({ file: "x" })],
    ["model.options.apiKey", claude({ apiKey: "x" })],
    ["model.threshold", claude({}, { threshold: 2 })],
    ["model.timeLimitMs", claude({}, { timeLimitMs: 0 })],
    ["model.instruction", claude({}, { instruction: "" })],
  ];
  for (const [field, model] of wrong) {
    expect(await message(model), field).toContain(field);
  }
});

// intents/work-item-168.md, check 3
test("the setting that turns off thinking is checked with the other options of a claude model", async () => {
  const options = { model: "claude-haiku-5-5", inputPricePerMillion: 0.1, outputPricePerMillion: 0.5 };
  const claude = (extra: Record<string, unknown>): Record<string, unknown> => ({
    kind: "claude",
    options: { ...options, ...extra },
    instruction: "Judge whether a person is needed.",
    threshold: 0.6,
    timeLimitMs: 2000,
  });
  const read = (model: unknown) => withFile(JSON.stringify({ model }), (path) => readConfiguration(path));
  const message = (model: unknown) =>
    withFile(JSON.stringify({ model }), (path) => {
      try {
        readConfiguration(path);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    });
  const good = await read(claude({ thinking: "disabled" }));
  expect(good.modelKind).toBe("claude");
  expect(good.model?.description).toEqual({ kind: "claude", options: { ...options, thinking: "disabled" } });
  // With no setting the options stay as they were.
  expect((await read(claude({}))).model?.description).toEqual({ kind: "claude", options });
  for (const value of ["enabled", "adaptive", "Disabled", "", true, false, 0, null, { type: "disabled" }, ["disabled"]]) {
    expect(await message(claude({ thinking: value })), JSON.stringify(value)).toContain("model.options.thinking");
  }
  // The setting belongs to the kind claude only.
  const jev = {
    kind: "jev",
    options: { model: "jev-1.14.0", url: "https://jev.example.test/v1/systemone", inputPricePerMillion: 0.042, thinking: "disabled" },
    instruction: "i",
    threshold: 0.5,
    timeLimitMs: 100,
  };
  expect(await message(jev)).toContain("model.options.thinking");
});

// intents/work-item-106.md, check 11
test("the model of the kind jev is checked by its options", async () => {
  const jev = (options: Record<string, unknown> = {}, values: Record<string, unknown> = {}): Record<string, unknown> => ({
    kind: "jev",
    options: { model: "jev-1.14.0", url: "https://jev.example.test/v1/systemone", inputPricePerMillion: 0.042, ...options },
    instruction: "Judge whether a person is needed.",
    threshold: 0.6,
    timeLimitMs: 2000,
    ...values,
  });
  const read = (model: unknown) => withFile(JSON.stringify({ model }), (path) => readConfiguration(path));
  const message = (model: unknown) =>
    withFile(JSON.stringify({ model }), (path) => {
      try {
        readConfiguration(path);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    });
  const good = await read(jev());
  expect(good.modelKind).toBe("jev");
  expect(good.model?.threshold).toBe(0.6);
  expect(good.model?.timeLimitMs).toBe(2000);
  expect((await read(jev({ inputPricePerMillion: 0 }))).modelKind).toBe("jev");
  // The kind stored keeps its option.
  const folder = await mkdtemp(join(tmpdir(), "oneknock-jev-config-"));
  try {
    const file = join(folder, "stored.json");
    await writeFile(file, "{}", "utf8");
    const stored = await read({ kind: "stored", options: { file }, instruction: "i", threshold: 0.5, timeLimitMs: 100 });
    expect(stored.modelKind).toBe("stored");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
  const wrong: [string, unknown][] = [
    ["model.options.model", jev({ model: "" })],
    ["model.options.model", jev({ model: undefined })],
    ["model.options.url", jev({ url: "" })],
    ["model.options.url", jev({ url: "not an address" })],
    ["model.options.url", jev({ url: "ftp://jev.example.test" })],
    ["model.options.url", jev({ url: "https://jev.example.test/?a=1" })],
    ["model.options.url", jev({ url: "https://jev.example.test/#x" })],
    ["model.options.url", jev({ url: "https://user:pass@jev.example.test" })],
    ["model.options.inputPricePerMillion", jev({ inputPricePerMillion: -1 })],
    ["model.options.inputPricePerMillion", jev({ inputPricePerMillion: "0.042" })],
    ["model.options.inputPricePerMillion", jev({ inputPricePerMillion: undefined })],
    ["model.options.file", jev({ file: "x" })],
    ["model.options.apiKey", jev({ apiKey: "x" })],
    ["model.threshold", jev({}, { threshold: 2 })],
    ["model.timeLimitMs", jev({}, { timeLimitMs: 0 })],
    ["model.instruction", jev({}, { instruction: "" })],
  ];
  for (const [field, model] of wrong) {
    expect(await message(model), field).toContain(field);
  }
});

// intents/work-item-122.md, check 2
test("the default file is found from another working directory", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-cwd-"));
  try {
    const module = pathToFileURL(join(import.meta.dirname, "..", "src", "configuration.ts")).href;
    const script = [
      `const { readConfiguration } = await import(${JSON.stringify(module)});`,
      "const configuration = readConfiguration(undefined);",
      "console.log(JSON.stringify({ rules: configuration.rules, timeLimitSeconds: configuration.timeLimitSeconds }));",
    ].join("\n");
    // The working directory is outside the repository and holds no folder on-call.
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: folder, encoding: "utf8", timeout: 20000 });
    expect(child.stderr).toBe("");
    expect(child.status).toBe(0);
    const read = JSON.parse(child.stdout) as { rules: unknown[]; timeLimitSeconds: number };
    expect(read.rules).toEqual(defaultFile().rules);
    expect(read.timeLimitSeconds).toBe(600);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
