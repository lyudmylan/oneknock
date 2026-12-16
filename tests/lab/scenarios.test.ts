// The scenario command of the lab, against a lab that the test replaces: no Docker and no model.
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import {
  main,
  readScenario,
  readScenarios,
  resolveSettings,
  type Lab,
  type LabRequest,
  type RecordedMessage,
} from "../../lab/scenarios.ts";
import { CLOSED_BEFORE_RESULT_RULE, MODEL_RULE_START, modelFailureRule,modelKnockRule, modelQuietRule } from "../../src/core/result.ts";
import { TIME_LIMIT_RULE } from "../../src/core/time-limit.ts";

const root = join(import.meta.dirname, "..", "..");

/** The rule of a message of the fake lab when a test names only its level. */
const RULE = "an urgent event gets a knock";

/** What the fake lab writes to the record for a path: a level, one message, or several messages in their order. */
type Response = RecordedMessage["level"] | RecordedMessage | RecordedMessage[] | undefined;

/**
 * A lab that logs each call; `respond` gives the messages of the record for the last path that was sent to (or
 * "downtime"), one time for each path. The record lines keep their `rule`. `controlStatus` gives the status of a
 * request that turns a fault on or off, or undefined for no answer.
 */
class FakeLab implements Lab {
  log: string[] = [];
  record: RecordedMessage[] = [];
  private current = "";
  private readonly respond: (current: string) => Response;
  private readonly failing: boolean;
  controlStatus: (request: LabRequest) => number | undefined = () => 200;
  constructor(respond: (current: string) => Response, failing = false) {
    this.respond = respond;
    this.failing = failing;
  }
  async restartService() {
    if (this.failing) {
      throw new Error("the lab is not up");
    }
    this.log.push("restart");
    this.current = "";
  }
  async stopService() {
    this.log.push("stop");
    this.current = "downtime";
  }
  async startService() {
    this.log.push("start");
  }
  async send(request: LabRequest) {
    this.log.push(`send ${request.method} ${request.path}`);
    this.current = request.path;
  }
  async control(request: LabRequest) {
    this.log.push(`control ${request.method} ${request.path}`);
    return this.controlStatus(request);
  }
  async readRecord() {
    const answer = this.respond(this.current);
    if (answer !== undefined && this.current !== "" && !this.log.includes(`answered ${this.current}`)) {
      this.log.push(`answered ${this.current}`);
      const messages = typeof answer === "string" ? [{ level: answer, rule: RULE }] : Array.isArray(answer) ? answer : [answer];
      this.record.push(...messages);
    }
    return [...this.record];
  }
  async pause(ms: number) {
    this.log.push(`pause ${ms}`);
  }
}

function folderWith(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), "oneknock-scenarios-"));
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(folder, name), text);
  }
  return folder;
}

const scenario = (name: string, answer: string, state: string, path = "/x") =>
  JSON.stringify({ name, answer, state, requests: state === "downtime" ? [] : [{ method: "GET", path }] });

const options = { waitMs: 30, intervalMs: 10 };

function run(folder: string, lab: Lab) {
  const out = mkdtempSync(join(tmpdir(), "oneknock-result-"));
  const file = join(out, "result.json");
  const lines: string[] = [];
  return main(folder, file, lab, options, (line) => lines.push(line)).then((code) => ({ code, file, lines }));
}

// intents/work-item-119.md, check 1
test("a run writes each scenario with its known answer and its action and the two counts", async () => {
  const folder = folderWith({
    "a.json": scenario("a", "person", "defect", "/a"),
    "b.json": scenario("b", "no-person", "healthy", "/b"),
  });
  const { code, file } = await run(folder, new FakeLab((c) => (c === "/a" ? "knock" : undefined)));
  expect(code).toBe(0);
  const result = JSON.parse(readFileSync(file, "utf8"));
  expect(result.scenarios).toEqual([
    { name: "a", answer: "person", action: "knock", right: true, decidedBy: "rule", modelJudged: false, rules: [RULE] },
    { name: "b", answer: "no-person", action: "no-knock", right: true, decidedBy: "no message", modelJudged: false, rules: [] },
  ]);
  expect(result.falsePositives).toBe(0);
  expect(result.falseNegatives).toBe(0);
});

// intents/work-item-119.md, check 2
test("a knock for a healthy scenario is a false positive and a missing knock for a defect is a false negative", async () => {
  const folder = folderWith({
    "a.json": scenario("a", "no-person", "healthy", "/a"),
    "b.json": scenario("b", "person", "defect", "/b"),
    "c.json": scenario("c", "person", "defect", "/c"),
    "d.json": scenario("d", "no-person", "healthy", "/d"),
  });
  // a: knock (false positive); b: quiet message (false negative); c: knock (right); d: nothing (right).
  const levels: Record<string, string> = { "/a": "knock", "/b": "quiet", "/c": "knock" };
  const { file } = await run(folder, new FakeLab((c) => levels[c]));
  const result = JSON.parse(readFileSync(file, "utf8"));
  expect(result.scenarios.map((r: { right: boolean }) => r.right)).toEqual([false, false, true, true]);
  expect(result.falsePositives).toBe(1);
  expect(result.falseNegatives).toBe(1);
});

// intents/work-item-119.md, check 3
test("the lab service is started again before each scenario and full downtime stops and starts the container", async () => {
  const folder = folderWith({
    "a.json": scenario("a", "person", "defect", "/a"),
    "b.json": scenario("b", "person", "downtime"),
  });
  const lab = new FakeLab((c) => (c === "/a" || c === "downtime" ? "knock" : undefined));
  await run(folder, lab);
  expect(lab.log.filter((l) => l !== "pause 10" && !l.startsWith("answered"))).toEqual([
    "restart",
    "send GET /a",
    "restart",
    "stop",
    "start",
  ]);
});

// intents/work-item-119.md, check 4
test("a count above zero is written and printed as it is", async () => {
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a") });
  const { code, file, lines } = await run(folder, new FakeLab(() => undefined));
  const result = JSON.parse(readFileSync(file, "utf8"));
  expect(code).toBe(0);
  expect(result.falseNegatives).toBe(1);
  expect(result.falseNegatives).toBe(result.scenarios.filter((r: { right: boolean }) => !r.right).length);
  expect(lines).toContain("false negatives: 1");
  expect(lines).toContain("false positives: 0");
});

// intents/work-item-119.md, check 5
test("the result file says the run had no agent and the wait for the action ends at its limit", async () => {
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a") });
  const lab = new FakeLab(() => undefined);
  const { file } = await run(folder, lab);
  const result = JSON.parse(readFileSync(file, "utf8"));
  expect(result.agent).toBe("none");
  expect(result.note).toContain("no agent");
  expect(result.note).toContain("time limit");
  const waited = lab.log.filter((l) => l.startsWith("pause")).reduce((sum, l) => sum + Number(l.slice(6)), 0);
  expect(waited).toBe(options.waitMs);
});

// intents/work-item-162.md, check 10
test("the result file names the agent of the run when the run has one", async () => {
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a") });
  const out = mkdtempSync(join(tmpdir(), "oneknock-result-"));
  const file = join(out, "result.json");
  const code = await main(folder, file, new FakeLab((c) => (c === "/a" ? "knock" : undefined)), { ...options, agent: "claude-code" }, () => {});
  expect(code).toBe(0);
  const result = JSON.parse(readFileSync(file, "utf8"));
  expect(result.agent).toBe("claude-code");
  expect(result.note).toContain("An agent (claude-code) investigated each alert");
  expect(result.note).not.toContain("no agent");
  expect(result.scenarios).toEqual([
    { name: "a", answer: "person", action: "knock", right: true, decidedBy: "rule", modelJudged: false, rules: [RULE] },
  ]);

  // The option comes from a flag or from LAB_AGENT; with neither, the run has no agent.
  const dir = mkdtempSync(join(tmpdir(), "oneknock-env-"));
  const envFile = join(dir, ".env");
  writeFileSync(envFile, "LAB_AGENT=claude-code\n");
  expect(resolveSettings(["--env-file", envFile, "s", "r.json"], dir).options.agent).toBe("claude-code");
  expect(resolveSettings(["--env-file", join(dir, "missing"), "--agent", "claude-code", "s", "r.json"], dir).options.agent).toBe("claude-code");
  expect(resolveSettings(["--env-file", join(dir, "missing"), "s", "r.json"], dir).options.agent).toBeUndefined();
  for (const wrong of ["none", "Claude Code", "-x"]) {
    expect(() => resolveSettings(["--env-file", join(dir, "missing"), "--agent", wrong, "s", "r.json"], dir)).toThrow(/agent/);
  }
});

// intents/work-item-119.md, check 6
test("a wrong scenario file stops the run and writes no result file", async () => {
  const bad = folderWith({
    "a.json": scenario("a", "person", "defect"),
    "b.json": JSON.stringify({ name: "b", answer: "maybe", state: "healthy", requests: [] }),
  });
  const first = await run(bad, new FakeLab(() => undefined));
  expect(first.code).toBe(1);
  expect(first.lines.join("\n")).toContain("b.json");
  expect(existsSync(first.file)).toBe(false);

  const notJson = await run(folderWith({ "c.json": "{" }), new FakeLab(() => undefined));
  expect(notJson.code).toBe(1);
  expect(notJson.lines.join("\n")).toContain("c.json");

  const down = await run(folderWith({ "a.json": scenario("a", "person", "defect") }), new FakeLab(() => undefined, true));
  expect(down.code).toBe(1);
  expect(down.lines.join("\n")).toContain("the lab is not up");
  expect(existsSync(down.file)).toBe(false);
});

// intents/work-item-119.md, check 7
test("the first scenarios of the repository hold the four known answers", () => {
  const scenarios = readScenarios(join(root, "lab", "scenarios"));
  const byName = Object.fromEntries(scenarios.map((s) => [s.name, s]));
  expect(scenarios.length).toBeGreaterThanOrEqual(6);
  expect(byName["d1-product-3-fails"]).toMatchObject({ answer: "person", state: "defect", requests: [{ method: "GET", path: "/products/3" }] });
  expect(byName["d2-order-product-4-fails"]).toMatchObject({
    answer: "person",
    state: "defect",
    requests: [{ method: "POST", path: "/orders", body: { product_id: 4, quantity: 1 } }],
  });
  expect(byName["full-downtime"]).toMatchObject({ answer: "person", state: "downtime" });
  expect(byName.healthy).toMatchObject({ answer: "no-person", state: "healthy", requests: [{ method: "GET", path: "/products/1" }] });
});

// intents/work-item-119.md, check 3 (the requests go on while the scenario runs)
test("the requests of a scenario are sent again while it waits for the action", async () => {
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a") });
  class LateLab extends FakeLab {
    override async readRecord() {
      if (this.log.filter((l) => l.startsWith("pause")).length >= 2 && this.record.length === 0) {
        this.record.push({ level: "knock", rule: RULE });
      }
      return [...this.record];
    }
  }
  const lab = new LateLab(() => undefined);
  const { file } = await run(folder, lab);
  expect(lab.log.filter((l) => l === "send GET /a").length).toBeGreaterThanOrEqual(3);
  expect(JSON.parse(readFileSync(file, "utf8")).scenarios[0].action).toBe("knock");
});

// intents/work-item-119.md, check 10
test("the settings of the lab come from flags or from lab/.env", () => {
  const dir = mkdtempSync(join(tmpdir(), "oneknock-env-"));
  const envFile = join(dir, ".env");
  writeFileSync(
    envFile,
    "LAB_SERVICE_URL=http://env.example:1\nLAB_PROJECT=fromenv\nLAB_WAIT_MS=111\nLAB_RECORD_FILE=/env/record\nLAB_INTERVAL_MS=7\n",
  );
  const fromEnv = resolveSettings(["--env-file", envFile, "scenarios", "result.json"], dir);
  expect(fromEnv.settings.serviceUrl).toBe("http://env.example:1");
  expect(fromEnv.settings.project).toBe("fromenv");
  expect(fromEnv.settings.recordFile).toBe("/env/record");
  expect(fromEnv.options).toEqual({ waitMs: 111, intervalMs: 7 });

  const flags = resolveSettings(
    ["--env-file", envFile, "--service-url", "http://flag.example:2", "--project", "p", "--wait-ms", "5", "--record-file", "/f", "scenarios", "result.json"],
    dir,
  );
  expect(flags.settings.serviceUrl).toBe("http://flag.example:2");
  expect(flags.settings.project).toBe("p");
  expect(flags.settings.recordFile).toBe("/f");
  expect(flags.options.waitMs).toBe(5);
  expect(flags.options.intervalMs).toBe(7);

  const none = resolveSettings([join(dir, "x"), "r.json", "--env-file", join(dir, "missing")], dir);
  expect(none.options.waitMs).toBe(60000);
  expect(none.settings.serviceUrl).toBe("http://127.0.0.1:8000");
});

// A short fault of the tests: `start` turns it on, `requests` run until `stopAfterMs`, `end` turns it off.
const shortFault = (name: string, stopAfterMs: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    name,
    answer: "no-person",
    state: "short-fault",
    start: [{ method: "POST", path: "/on", body: { rate: 1 } }],
    requests: [{ method: "GET", path: "/x" }],
    stopAfterMs,
    end: [{ method: "POST", path: "/off" }],
    after: [{ method: "GET", path: "/y" }],
    ...extra,
  });

async function runWith(folder: string, lab: Lab, opts: { waitMs: number; intervalMs: number }) {
  const out = mkdtempSync(join(tmpdir(), "oneknock-result-"));
  const file = join(out, "result.json");
  const lines: string[] = [];
  const code = await main(folder, file, lab, opts, (line) => lines.push(line));
  return { code, file, lines };
}

const steps = (lab: FakeLab) => lab.log.filter((l) => !l.startsWith("answered"));

// intents/work-item-178.md, check 1
test("a short fault is turned on once, stops after its time, and is turned off once", async () => {
  const folder = folderWith({ "a.json": shortFault("a", 25) });
  const lab = new FakeLab(() => undefined);
  const { code, file } = await runWith(folder, lab, { waitMs: 50, intervalMs: 10 });
  expect(code).toBe(0);
  // The pauses are the time of the scenario: the stop lands at 25, the wait ends at 50.
  expect(steps(lab)).toEqual([
    "restart",
    "control POST /on",
    "send GET /x",
    "pause 10",
    "send GET /x",
    "pause 10",
    "send GET /x",
    "pause 5",
    "control POST /off",
    "send GET /y",
    "pause 10",
    "send GET /y",
    "pause 10",
    "send GET /y",
    "pause 5",
    "send GET /y",
  ]);
  expect(JSON.parse(readFileSync(file, "utf8")).scenarios[0]).toMatchObject({ action: "no-knock", right: true });

  // With no `after`, nothing is sent after the stop; the wait still runs to its end.
  const quiet = new FakeLab(() => undefined);
  const noAfter = JSON.parse(shortFault("b", 20)) as Record<string, unknown>;
  delete noAfter.after;
  await runWith(folderWith({ "b.json": JSON.stringify(noAfter) }), quiet, { waitMs: 40, intervalMs: 10 });
  expect(steps(quiet)).toEqual([
    "restart",
    "control POST /on",
    "send GET /x",
    "pause 10",
    "send GET /x",
    "pause 10",
    "control POST /off",
    "pause 10",
    "pause 10",
  ]);
});

// intents/work-item-178.md, check 2
test("the end requests of a short fault are sent also after a knock or a failure", async () => {
  // A knock before the stop.
  const knock = new FakeLab((c) => (c === "/x" ? "knock" : undefined));
  const first = await runWith(folderWith({ "a.json": shortFault("a", 25) }), knock, { waitMs: 50, intervalMs: 10 });
  expect(first.code).toBe(0);
  expect(steps(knock)).toEqual(["restart", "control POST /on", "send GET /x", "control POST /off"]);

  // A wait shorter than the stop.
  const short = new FakeLab(() => undefined);
  await runWith(folderWith({ "a.json": shortFault("a", 100) }), short, { waitMs: 20, intervalMs: 10 });
  expect(steps(short)).toEqual([
    "restart",
    "control POST /on",
    "send GET /x",
    "pause 10",
    "send GET /x",
    "pause 10",
    "send GET /x",
    "control POST /off",
  ]);

  // A failure of the scenario: the first error stays, and the fault is turned off.
  class BrokenLab extends FakeLab {
    override async send(request: LabRequest) {
      await super.send(request);
      throw new Error("the request broke");
    }
  }
  const broken = new BrokenLab(() => undefined);
  const failed = await runWith(folderWith({ "a.json": shortFault("a", 25) }), broken, { waitMs: 50, intervalMs: 10 });
  expect(failed.code).toBe(1);
  expect(failed.lines.join("\n")).toContain("the request broke");
  expect(existsSync(failed.file)).toBe(false);
  expect(steps(broken)).toEqual(["restart", "control POST /on", "send GET /x", "control POST /off"]);

  // A failure of the end after another failure keeps the first error.
  const both = new BrokenLab(() => undefined);
  both.controlStatus = (r) => (r.path === "/off" ? 500 : 200);
  const second = await runWith(folderWith({ "a.json": shortFault("a", 25) }), both, { waitMs: 50, intervalMs: 10 });
  expect(second.code).toBe(1);
  expect(second.lines.join("\n")).toContain("the request broke");
});

// intents/work-item-178.md, check 2
test("a failed request that turns a fault on or off stops the run", async () => {
  for (const [path, status, words] of [
    ["/on", 500, "got the status 500"],
    ["/on", undefined, "got no answer"],
    ["/off", 404, "got the status 404"],
    ["/off", undefined, "got no answer"],
  ] as const) {
    const lab = new FakeLab(() => undefined);
    lab.controlStatus = (r) => (r.path === path ? status : 204);
    const folder = folderWith({ "a.json": shortFault("the-fault", 25), "b.json": scenario("b", "no-person", "healthy", "/b") });
    const { code, lines, file } = await runWith(folder, lab, { waitMs: 50, intervalMs: 10 });
    expect(code).toBe(1);
    const text = lines.join("\n");
    expect(text).toContain('scenario "the-fault"');
    expect(text).toContain(`POST ${path}`);
    expect(text).toContain(words);
    expect(existsSync(file)).toBe(false);
    // The next scenario does not run, and a fault that was asked to turn on is still asked to turn off.
    expect(lab.log).not.toContain("send GET /b");
    expect(lab.log).toContain("control POST /off");
  }
  // The repeated requests keep the rule of today: their status does not matter, and they are not control requests.
  const lab = new FakeLab(() => undefined);
  const ok = await runWith(folderWith({ "a.json": shortFault("a", 25) }), lab, { waitMs: 50, intervalMs: 10 });
  expect(ok.code).toBe(0);
  expect(lab.log.filter((l) => l.startsWith("control"))).toEqual(["control POST /on", "control POST /off"]);
});

// intents/work-item-178.md, check 3
test("a scenario file with a wrong short fault stops the run and writes no result file", async () => {
  const base = JSON.parse(shortFault("w", 25)) as Record<string, unknown>;
  const without = (key: string) => {
    const copy = { ...base };
    delete copy[key];
    return JSON.stringify(copy);
  };
  const healthy = JSON.parse(scenario("h", "no-person", "healthy")) as Record<string, unknown>;
  const cases: [string, string][] = [
    [without("stopAfterMs"), "stopAfterMs"],
    [without("start"), "start"],
    [JSON.stringify({ ...base, start: [] }), "start"],
    [JSON.stringify({ ...base, stopAfterMs: 0 }), "stopAfterMs"],
    [JSON.stringify({ ...base, stopAfterMs: 2.5 }), "stopAfterMs"],
    [JSON.stringify({ ...base, stopAfterMs: "25" }), "stopAfterMs"],
    [JSON.stringify({ ...base, start: [{ method: "POST" }] }), "start"],
    [JSON.stringify({ ...base, end: "x" }), "end"],
    [JSON.stringify({ ...healthy, stopAfterMs: 25 }), "stopAfterMs"],
    [JSON.stringify({ ...healthy, end: [{ method: "POST", path: "/off" }] }), "end"],
    [JSON.stringify({ ...healthy, after: [{ method: "GET", path: "/y" }] }), "after"],
    [JSON.stringify({ ...healthy, start: [{ method: "POST", path: "/on" }] }), "start"],
  ];
  for (const [text, field] of cases) {
    const lab = new FakeLab(() => undefined);
    const folder = folderWith({ "ok.json": scenario("ok", "no-person", "healthy"), "wrong.json": text });
    const { code, lines, file } = await runWith(folder, lab, { waitMs: 30, intervalMs: 10 });
    expect(code, text).toBe(1);
    expect(lines.join("\n"), text).toContain("wrong.json");
    expect(lines.join("\n"), text).toContain(`"${field}"`);
    expect(existsSync(file)).toBe(false);
    expect(lab.log).toEqual([]);
  }
});

// intents/work-item-178.md, check 4
test("the four first scenarios keep their format and their result", async () => {
  const folder = join(root, "lab", "scenarios");
  const read = (name: string) => readScenario(name, readFileSync(join(folder, name), "utf8"));
  // The same objects as before: no field of a short fault is added.
  expect(read("d1.json")).toEqual({ name: "d1-product-3-fails", answer: "person", state: "defect", requests: [{ method: "GET", path: "/products/3" }] });
  expect(read("d2.json")).toEqual({
    name: "d2-order-product-4-fails",
    answer: "person",
    state: "defect",
    requests: [{ method: "POST", path: "/orders", body: { product_id: 4, quantity: 1 } }],
  });
  expect(read("downtime.json")).toEqual({ name: "full-downtime", answer: "person", state: "downtime", requests: [] });
  expect(read("healthy.json")).toEqual({ name: "healthy", answer: "no-person", state: "healthy", requests: [{ method: "GET", path: "/products/1" }] });

  // A run with the fake lab: the same action, the same right, and the same requests and time as before.
  const names = ["d1.json", "d2.json", "downtime.json", "healthy.json"];
  const copy = folderWith(Object.fromEntries(names.map((n) => [n, readFileSync(join(folder, n), "utf8")])));
  const knocks = new Set(["/products/3", "/orders", "downtime"]);
  const lab = new FakeLab((c) => (knocks.has(c) ? "knock" : undefined));
  const { code, file } = await runWith(copy, lab, { waitMs: 30, intervalMs: 10 });
  expect(code).toBe(0);
  const rows = JSON.parse(readFileSync(file, "utf8")).scenarios as { name: string; action: string; right: boolean }[];
  expect(rows.map((r) => [r.name, r.action, r.right])).toEqual([
    ["d1-product-3-fails", "knock", true],
    ["d2-order-product-4-fails", "knock", true],
    ["full-downtime", "knock", true],
    ["healthy", "no-knock", true],
  ]);
  expect(steps(lab)).toEqual([
    "restart",
    "send GET /products/3",
    "restart",
    "send POST /orders",
    "restart",
    "stop",
    "start",
    "restart",
    "send GET /products/1",
    "pause 10",
    "send GET /products/1",
    "pause 10",
    "send GET /products/1",
    "pause 10",
    "send GET /products/1",
  ]);
});

// intents/work-item-178.md, check 5
test("the result of each scenario names the rule, the model, the time limit or the close that decided it", async () => {
  const quiet = (rule: string): RecordedMessage => ({ level: "quiet message", rule });
  const knock = (rule: string): RecordedMessage => ({ level: "knock", rule });
  const answers: Record<string, Response> = {
    "/urgent": knock(RULE),
    "/model-knock": knock(modelKnockRule(0.9, 0.5)),
    "/time": [quiet(modelQuietRule(0.2, 0.5)), knock(TIME_LIMIT_RULE)],
    "/closed": quiet(CLOSED_BEFORE_RESULT_RULE),
    "/model-quiet": [quiet(CLOSED_BEFORE_RESULT_RULE), quiet(modelQuietRule(0.1, 0.5))],
    "/failure": knock(modelFailureRule("the call failed: down")),
    "/other": quiet("a quiet rule of the configuration"),
  };
  const names = Object.keys(answers).map((path) => path.slice(1));
  const files = Object.fromEntries(names.map((n, i) => [`${i}.json`, scenario(n, "person", "defect", `/${n}`)]));
  files["9.json"] = scenario("none", "person", "defect", "/none");
  const { file } = await runWith(folderWith(files), new FakeLab((c) => answers[c]), { waitMs: 20, intervalMs: 10 });
  const rows = JSON.parse(readFileSync(file, "utf8")).scenarios as Record<string, unknown>[];
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  expect(by.urgent).toMatchObject({ action: "knock", decidedBy: "rule", modelJudged: false, rules: [RULE] });
  expect(by["model-knock"]).toMatchObject({ action: "knock", decidedBy: "model", modelJudged: true, rules: [modelKnockRule(0.9, 0.5)] });
  expect(by.time).toMatchObject({
    action: "knock",
    decidedBy: "time limit",
    modelJudged: true,
    rules: [modelQuietRule(0.2, 0.5), TIME_LIMIT_RULE],
  });
  expect(by.closed).toMatchObject({ action: "no-knock", decidedBy: "closed before judgement", modelJudged: false, rules: [CLOSED_BEFORE_RESULT_RULE] });
  expect(by["model-quiet"]).toMatchObject({
    action: "no-knock",
    decidedBy: "model",
    modelJudged: true,
    rules: [CLOSED_BEFORE_RESULT_RULE, modelQuietRule(0.1, 0.5)],
  });
  // A knock because the model failed: the model gave no number, so a rule decided.
  expect(by.failure).toMatchObject({ action: "knock", decidedBy: "rule", modelJudged: false });
  expect(by.other).toMatchObject({ action: "no-knock", decidedBy: "rule", modelJudged: false, rules: ["a quiet rule of the configuration"] });
  expect(by.none).toMatchObject({ action: "no-knock", decidedBy: "no message", modelJudged: false, rules: [] });
});

// intents/work-item-178.md, check 5: the command takes the rule texts from the core and holds no copy of them.
test("the scenario command holds no copy of the rule texts of the core", () => {
  const source = readFileSync(join(root, "lab", "scenarios.ts"), "utf8");
  for (const text of [TIME_LIMIT_RULE, CLOSED_BEFORE_RESULT_RULE, MODEL_RULE_START]) {
    expect(source, text).not.toContain(text);
  }
});

// intents/work-item-178.md, check 6
test("a no-person scenario that the model did not judge is right and says so", async () => {
  const answers: Record<string, Response> = {
    "/closed": { level: "quiet message", rule: CLOSED_BEFORE_RESULT_RULE },
    "/judged": { level: "quiet message", rule: modelQuietRule(0.1, 0.5) },
    "/defect": { level: "knock", rule: modelKnockRule(0.8, 0.5) },
  };
  const folder = folderWith({
    "a.json": scenario("closed", "no-person", "healthy", "/closed"),
    "b.json": scenario("silent", "no-person", "healthy", "/silent"),
    "c.json": scenario("judged", "no-person", "healthy", "/judged"),
    "d.json": scenario("defect", "person", "defect", "/defect"),
  });
  const { code, file, lines } = await runWith(folder, new FakeLab((c) => answers[c]), { waitMs: 20, intervalMs: 10 });
  expect(code).toBe(0);
  const result = JSON.parse(readFileSync(file, "utf8"));
  const by = Object.fromEntries((result.scenarios as { name: string }[]).map((r) => [r.name, r]));
  expect(by.closed).toMatchObject({ action: "no-knock", right: true, decidedBy: "closed before judgement", modelJudged: false });
  expect(by.silent).toMatchObject({ action: "no-knock", right: true, decidedBy: "no message", modelJudged: false });
  expect(by.judged).toMatchObject({ action: "no-knock", right: true, decidedBy: "model", modelJudged: true });
  expect(result.noPersonScenarios).toBe(3);
  expect(result.noPersonModelJudged).toBe(1);
  expect(result.falsePositives).toBe(0);
  expect(result.falseNegatives).toBe(0);
  expect(lines).toContain("no-person scenarios that the model judged: 1 of 3");
  expect(lines).toContain("false positives: 0");
  expect(lines).toContain("false negatives: 0");
});

// intents/work-item-178.md, check 7
test("the repository holds at least two short faults with the answer no-person", () => {
  const scenarios = readScenarios(join(root, "lab", "scenarios"));
  const faults = scenarios.filter((s) => s.state === "short-fault" && s.answer === "no-person");
  expect(faults.length).toBeGreaterThanOrEqual(2);
  const defaultWait = resolveSettings(["s", "r.json", "--env-file", join(root, "lab", "no-such-file")], root).options.waitMs;
  for (const fault of faults) {
    expect(fault.start?.some((r) => r.method === "POST" && r.path === "/chaos/enable"), fault.name).toBe(true);
    expect(fault.end?.some((r) => r.method === "POST" && r.path === "/chaos/disable"), fault.name).toBe(true);
    for (const request of [...fault.requests, ...(fault.after ?? [])]) {
      expect(request.path, fault.name).toMatch(/^\/(products|orders)(\/|$)/);
    }
    expect(fault.stopAfterMs, fault.name).toBeGreaterThan(0);
    expect(fault.stopAfterMs ?? Infinity, fault.name).toBeLessThan(defaultWait);
  }
});
