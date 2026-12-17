// The scenario command of the lab, against a lab that the test replaces: no Docker and no model.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test, vi } from "vitest";

import {
  main,
  readRecordText,
  readScenario,
  readScenarios,
  realLab,
  resolveSettings,
  type Lab,
  type LabRequest,
  type RecordedMessage,
} from "../../lab/scenarios.ts";
import {
  CLOSED_BEFORE_RESULT_RULE,
  MODEL_RULE_START,
  modelFailureRule,
  modelKnockRule,
  modelNumberOf,
  modelQuietRule,
} from "../../src/core/result.ts";
import { TIME_LIMIT_RULE } from "../../src/core/time-limit.ts";

const root = join(import.meta.dirname, "..", "..");

/** The rule of a message of the fake lab when a test names only its level. */
const RULE = "an urgent event gets a knock";

/** A message that the fake lab writes; with no `startTime`, the line gets the time of its write. */
type Written = Omit<RecordedMessage, "startTime"> & { startTime?: string };

/** What the fake lab writes to the record for a path: a level, one message, or several messages in their order. */
type Response = RecordedMessage["level"] | Written | Written[] | undefined;

/**
 * A lab that logs each call; `respond` gives the messages of the record for the last path that was sent to (or
 * "downtime"), one time for each path. The record lines keep their `rule`, and each gets a `startTime`. With
 * `answerEachRun`, a path answers again after each new start of the lab service. `controlStatus` gives the status of
 * a request that turns a fault on or off, or undefined for no answer. `alerts` gives the alerts that fire for each
 * call of `activeAlerts`, in order, and then none; while it is set, each call is in the log.
 *
 * The fake Prometheus (#183): `ups` gives the answers of `serviceUp` in order, and then `up`: `none` (no sample),
 * `down` (the value 0 after the restart), `old` (the value 1 from before the restart), or `up` (the value 1 after the
 * restart). `evaluations` gives the answers of `lastRuleEvaluation` in order, and then `after`: an evaluation
 * `before` or `after` the last sample of up. While one is set, each of its calls is in the log. By default each
 * restart gives a sample of up after it and an evaluation after that sample, with no line in the log.
 */
type UpAnswer = "none" | "down" | "old" | "up";
type EvaluationAnswer = "before" | "after";

class FakeLab implements Lab {
  log: string[] = [];
  record: RecordedMessage[] = [];
  private current = "";
  private readonly respond: (current: string) => Response;
  private readonly failing: boolean;
  controlStatus: (request: LabRequest) => number | undefined = () => 200;
  alerts: string[][] | undefined;
  answerEachRun = false;
  /** The number of new starts of the lab service so far: the number of the run of the run that goes on. */
  restarts = 0;
  ups: UpAnswer[] | undefined;
  evaluations: EvaluationAnswer[] | undefined;
  /** The time of the last new start of the lab service. */
  restartedAt = 0;
  /** The time of the last sample of up that the fake Prometheus gave. */
  private upAt = 0;
  async serviceUp() {
    const answer = this.ups === undefined ? "up" : (this.ups.shift() ?? "up");
    if (this.ups !== undefined) {
      this.log.push(`up ${answer}`);
    }
    // A scrape after the restart has a time after the time that the command takes when the restart returns.
    const after = this.restartedAt + 5000;
    if (answer === "none") {
      return undefined;
    }
    if (answer === "up") {
      this.upAt = after;
    }
    return answer === "old" ? { time: this.restartedAt - 5000, up: true } : { time: after, up: answer === "up" };
  }
  async lastRuleEvaluation() {
    const answer = this.evaluations === undefined ? "after" : (this.evaluations.shift() ?? "after");
    if (this.evaluations !== undefined) {
      this.log.push(`evaluation ${answer}`);
    }
    return answer === "after" ? this.upAt + 5000 : this.upAt - 1;
  }
  async activeAlerts() {
    if (this.alerts === undefined) {
      return [];
    }
    const names = this.alerts.shift() ?? [];
    this.log.push(`alerts ${names.join(",")}`);
    return names;
  }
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
    this.restarts += 1;
    this.restartedAt = Date.now();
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
    const mark = this.answerEachRun ? `answered ${this.current} in ${this.restarts}` : `answered ${this.current}`;
    if (answer !== undefined && this.current !== "" && !this.log.includes(mark)) {
      this.log.push(mark);
      const messages: Written[] = typeof answer === "string" ? [{ level: answer, rule: RULE }] : Array.isArray(answer) ? answer : [answer];
      const now = new Date().toISOString();
      this.record.push(...messages.map((m) => ({ ...m, startTime: m.startTime ?? now })));
    }
    return [...this.record];
  }
  async pause(ms: number) {
    this.log.push(`pause ${ms}`);
  }
  /** The clock of the lab; a test can fix it (#186). */
  clock: () => number = () => Date.now();
  now() {
    return this.clock();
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

/** The row of a scenario of one run: the fields of today, and its one run with no number of the model. */
const oneRun = (row: { name: string; answer: string; action: string; right: boolean; decidedBy: string; modelJudged: boolean; rules: string[] }) => {
  const { action, right, decidedBy, modelJudged, rules } = row;
  return {
    ...row,
    runCount: 1,
    rightRuns: right ? 1 : 0,
    runs: [{ action, right, decidedBy, modelJudged, rules, modelNumbers: [] }],
    modelLowest: null,
    modelHighest: null,
  };
};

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
    oneRun({ name: "a", answer: "person", action: "knock", right: true, decidedBy: "rule", modelJudged: false, rules: [RULE] }),
    oneRun({ name: "b", answer: "no-person", action: "no-knock", right: true, decidedBy: "no message", modelJudged: false, rules: [] }),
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
    oneRun({ name: "a", answer: "person", action: "knock", right: true, decidedBy: "rule", modelJudged: false, rules: [RULE] }),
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
        this.record.push({ level: "knock", rule: RULE, startTime: new Date().toISOString() });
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
  const quiet = (rule: string): Written => ({ level: "quiet message", rule });
  const knock = (rule: string): Written => ({ level: "knock", rule });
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

// The runs of a scenario (#181).
type Opts = { waitMs: number; intervalMs: number; runs?: number; quietLimitMs?: number };

async function runRuns(folder: string, lab: Lab, opts: Opts) {
  const out = mkdtempSync(join(tmpdir(), "oneknock-result-"));
  const file = join(out, "result.json");
  const lines: string[] = [];
  const code = await main(folder, file, lab, opts, (line) => lines.push(line));
  return { code, file, lines, result: existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined };
}

// intents/work-item-181.md, check 1
test("each scenario runs the set number of times and each run starts the lab service again", async () => {
  const folder = folderWith({
    "a.json": scenario("a", "person", "defect", "/a"),
    "b.json": scenario("b", "person", "downtime"),
    "c.json": shortFault("c", 15),
  });
  const lab = new FakeLab((c) => (c === "/a" || c === "downtime" ? "knock" : undefined));
  lab.answerEachRun = true;
  const { code, result } = await runRuns(folder, lab, { waitMs: 20, intervalMs: 10, runs: 3 });
  expect(code).toBe(0);
  const runOfA = ["restart", "send GET /a"];
  const runOfB = ["restart", "stop", "start"];
  const runOfC = [
    "restart",
    "control POST /on",
    "send GET /x",
    "pause 10",
    "send GET /x",
    "pause 5",
    "control POST /off",
    "send GET /y",
    "pause 5",
    "send GET /y",
  ];
  // One run after the other, each scenario 3 times before the next, in the order of the file names.
  expect(steps(lab)).toEqual([...runOfA, ...runOfA, ...runOfA, ...runOfB, ...runOfB, ...runOfB, ...runOfC, ...runOfC, ...runOfC]);
  expect(result.runsPerScenario).toBe(3);
  expect(result.scenarios.map((r: { name: string; runCount: number; action: string }) => [r.name, r.runCount, r.action])).toEqual([
    ["a", 3, "knock"],
    ["b", 3, "knock"],
    ["c", 3, "no-knock"],
  ]);
});

// intents/work-item-181.md, check 2
test("the number of runs comes from a flag or from lab/.env and a wrong value stops the run", async () => {
  const dir = mkdtempSync(join(tmpdir(), "oneknock-env-"));
  const envFile = join(dir, ".env");
  writeFileSync(envFile, "LAB_RUNS=2\n");
  const missing = join(dir, "missing");
  expect(resolveSettings(["--env-file", envFile, "s", "r.json"], dir).options.runs).toBe(2);
  expect(resolveSettings(["--env-file", envFile, "--runs", "3", "s", "r.json"], dir).options.runs).toBe(3);
  expect(resolveSettings(["--env-file", missing, "--runs", "1", "s", "r.json"], dir).options.runs).toBe(1);

  // With neither, the command runs each scenario one time.
  const none = resolveSettings(["--env-file", missing, "s", "r.json"], dir).options;
  const lab = new FakeLab((c) => (c === "/a" ? "knock" : undefined));
  lab.answerEachRun = true;
  const { result } = await runRuns(folderWith({ "a.json": scenario("a", "person", "defect", "/a") }), lab, none);
  expect(result.runsPerScenario).toBe(1);
  expect(result.scenarios[0].runCount).toBe(1);
  expect(lab.log.filter((l) => l === "restart")).toHaveLength(1);

  const wrongEnv = join(dir, "wrong.env");
  for (const wrong of ["0", "-1", "1.5", "x", "", " 2"]) {
    expect(() => resolveSettings(["--env-file", missing, "--runs", wrong, "s", "r.json"], dir), wrong).toThrow(/runs/);
    writeFileSync(wrongEnv, `LAB_RUNS=${wrong}x\n`);
    expect(() => resolveSettings(["--env-file", wrongEnv, "s", "r.json"], dir), wrong).toThrow(/LAB_RUNS/);
  }

  // The command: exit code 1, an error that names the setting, and no result file, before any run.
  // Node reads a flag --env-file itself, also after the name of the script, so the file must exist.
  const resultFile = join(dir, "result.json");
  const emptyEnv = join(dir, "empty.env");
  writeFileSync(emptyEnv, "");
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a") });
  const command = spawnSync(process.execPath, [join(root, "lab", "scenarios.ts"), folder, resultFile, "--env-file", emptyEnv, "--runs", "0"], {
    encoding: "utf8",
  });
  expect(command.status).toBe(1);
  expect(command.stderr).toContain("--runs or LAB_RUNS");
  expect(existsSync(resultFile)).toBe(false);
});

// intents/work-item-181.md, check 3
test("with no setting of the runs each scenario runs one time and the result reads as today", async () => {
  const folder = folderWith({
    "a.json": scenario("a", "person", "defect", "/a"),
    "b.json": scenario("b", "no-person", "healthy", "/b"),
    "c.json": scenario("c", "person", "defect", "/c"),
  });
  const lab = new FakeLab((c) => (c === "/a" ? { level: "knock", rule: modelKnockRule(0.97, 0.5) } : c === "/b" ? "knock" : undefined));
  const { code, result, lines } = await runRuns(folder, lab, options);
  expect(code).toBe(0);
  expect(result.scenarios).toEqual([
    {
      name: "a",
      answer: "person",
      action: "knock",
      right: true,
      decidedBy: "model",
      modelJudged: true,
      rules: [modelKnockRule(0.97, 0.5)],
      runCount: 1,
      rightRuns: 1,
      runs: [{ action: "knock", right: true, decidedBy: "model", modelJudged: true, rules: [modelKnockRule(0.97, 0.5)], modelNumbers: [0.97] }],
      modelLowest: 0.97,
      modelHighest: 0.97,
    },
    oneRun({ name: "b", answer: "no-person", action: "knock", right: false, decidedBy: "rule", modelJudged: false, rules: [RULE] }),
    oneRun({ name: "c", answer: "person", action: "no-knock", right: false, decidedBy: "no message", modelJudged: false, rules: [] }),
  ]);
  expect(result.falsePositives).toBe(1);
  expect(result.falseNegatives).toBe(1);
  expect(result.noPersonScenarios).toBe(1);
  expect(result.noPersonModelJudged).toBe(0);
  expect(result.runsPerScenario).toBe(1);
  expect(result.allRightScenarios).toBe(1);
  expect(lab.log.filter((l) => l === "restart")).toHaveLength(3);
  expect(lines).toContain("false positives: 1");
  expect(lines).toContain("false negatives: 1");
  expect(lines).toContain("scenarios right in each of their runs: 1 of 3");
});

// intents/work-item-181.md, check 4
test("the result of a scenario names each run, how many were right, and the lowest and the highest number of the model", async () => {
  // The number of the model comes back from the rule texts of the core, and from no other rule.
  expect(modelNumberOf(modelKnockRule(0.97, 0.5))).toBe(0.97);
  expect(modelNumberOf(modelQuietRule(0.05, 0.5))).toBe(0.05);
  expect(modelNumberOf(modelQuietRule(0, 0.5))).toBe(0);
  for (const rule of [
    RULE,
    TIME_LIMIT_RULE,
    CLOSED_BEFORE_RESULT_RULE,
    modelFailureRule("down"),
    MODEL_RULE_START,
    `${MODEL_RULE_START} x is below the threshold 0.5`,
    `${MODEL_RULE_START} 0.4 is near 0.5`,
  ]) {
    expect(modelNumberOf(rule), rule).toBeUndefined();
  }

  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a"), "b.json": scenario("b", "person", "defect", "/b") });
  const byRun: Response[] = [
    { level: "knock", rule: modelKnockRule(0.9, 0.5) },
    [
      { level: "quiet message", rule: modelQuietRule(0.3, 0.5) },
      { level: "quiet message", rule: CLOSED_BEFORE_RESULT_RULE },
    ],
    "knock",
  ];
  const lab: FakeLab = new FakeLab((c) => (c === "/a" ? byRun[lab.restarts - 1] : c === "/b" ? "knock" : undefined));
  lab.answerEachRun = true;
  const { result } = await runRuns(folder, lab, { waitMs: 20, intervalMs: 10, runs: 3 });
  const [a, b] = result.scenarios;
  expect(a).toEqual({
    name: "a",
    answer: "person",
    action: "mixed",
    right: false,
    decidedBy: "mixed",
    modelJudged: false,
    rules: [modelKnockRule(0.9, 0.5), modelQuietRule(0.3, 0.5), CLOSED_BEFORE_RESULT_RULE, RULE],
    runCount: 3,
    rightRuns: 2,
    runs: [
      { action: "knock", right: true, decidedBy: "model", modelJudged: true, rules: [modelKnockRule(0.9, 0.5)], modelNumbers: [0.9] },
      {
        action: "no-knock",
        right: false,
        decidedBy: "model",
        modelJudged: true,
        rules: [modelQuietRule(0.3, 0.5), CLOSED_BEFORE_RESULT_RULE],
        modelNumbers: [0.3],
      },
      { action: "knock", right: true, decidedBy: "rule", modelJudged: false, rules: [RULE], modelNumbers: [] },
    ],
    modelLowest: 0.3,
    modelHighest: 0.9,
  });
  // Runs that agree keep their value; with no number of the model, the lowest and the highest are null.
  expect(b).toMatchObject({ action: "knock", right: true, decidedBy: "rule", runCount: 3, rightRuns: 3, modelLowest: null, modelHighest: null });
  expect(b.rules).toEqual([RULE, RULE, RULE]);
});

// intents/work-item-181.md, check 5
test("the counts count each run and the command prints the scenarios right in each of their runs", async () => {
  const folder = folderWith({
    "n.json": scenario("n", "no-person", "healthy", "/n"),
    "p.json": scenario("p", "person", "defect", "/p"),
    "q.json": scenario("q", "person", "defect", "/q"),
  });
  // n: a knock in its first run only (one false positive); p: a knock in its first run only (one false negative);
  // q: a knock in each run.
  const lab: FakeLab = new FakeLab((c) => {
    const first = lab.restarts % 2 === 1;
    return c === "/q" || ((c === "/n" || c === "/p") && first) ? "knock" : undefined;
  });
  lab.answerEachRun = true;
  const { code, result, lines } = await runRuns(folder, lab, { waitMs: 20, intervalMs: 10, runs: 2 });
  expect(code).toBe(0);
  expect(result.scenarios.map((r: { rightRuns: number }) => r.rightRuns)).toEqual([1, 1, 2]);
  expect(result.falsePositives).toBe(1);
  expect(result.falseNegatives).toBe(1);
  expect(result.allRightScenarios).toBe(1);
  expect(result.runsPerScenario).toBe(2);
  expect(result.noPersonScenarios).toBe(1);
  expect(lines).toContain("false positives: 1");
  expect(lines).toContain("false negatives: 1");
  expect(lines).toContain("scenarios right in each of their runs: 1 of 3");
});

// intents/work-item-181.md, check 6
test("a run does not start while an alert of a run before still fires", async () => {
  const lab = new FakeLab((c) => (c === "/a" || c === "downtime" ? "knock" : undefined));
  lab.answerEachRun = true;
  // Before the first run an alert of before the command fires; before the second run, two alerts of the first.
  lab.alerts = [["Before"], [], ["HighErrors", "TargetDown"], ["HighErrors"], [], ["TargetDown"], []];
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a"), "b.json": scenario("b", "person", "downtime") });
  const { code } = await runRuns(folder, lab, { waitMs: 20, intervalMs: 10, runs: 2 });
  expect(code).toBe(0);
  expect(steps(lab)).toEqual([
    "restart",
    "alerts Before",
    "pause 10",
    "alerts ",
    "send GET /a",
    "restart",
    "alerts HighErrors,TargetDown",
    "pause 10",
    "alerts HighErrors",
    "pause 10",
    "alerts ",
    "send GET /a",
    "restart",
    "alerts TargetDown",
    "pause 10",
    "alerts ",
    "stop",
    "start",
    "restart",
    "alerts ",
    "stop",
    "start",
  ]);
});

// intents/work-item-181.md, check 7
test("a message of an alert of a run before does not give the next run its action", async () => {
  // The first run gets no message; in the second, a late knock of the alert of the first run lands in the record
  // with its old start, and a quiet message of the model for the alert of the second run, whose start is inside the
  // margin of the start of the run.
  class LateKnockLab extends FakeLab {
    private reads = 0;
    override async readRecord() {
      // The first read of a run marks its start in the record; the lines come after it.
      if (this.restarts === 2 && ++this.reads === 2) {
        this.record.push({ level: "knock", rule: TIME_LIMIT_RULE, startTime: new Date(Date.now() - 600000).toISOString() });
        // Its alert started half a second before the start of the run: inside the margin, so it counts.
        this.record.push({ level: "quiet message", rule: modelQuietRule(0.2, 0.5), startTime: new Date(Date.now() - 500).toISOString() });
      }
      return [...this.record];
    }
  }
  const lab = new LateKnockLab(() => undefined);
  const { code, result } = await runRuns(folderWith({ "a.json": scenario("a", "no-person", "healthy", "/a") }), lab, {
    waitMs: 20,
    intervalMs: 10,
    runs: 2,
  });
  expect(code).toBe(0);
  const [row] = result.scenarios;
  expect(row.runs[1]).toEqual({
    action: "no-knock",
    right: true,
    decidedBy: "model",
    modelJudged: true,
    rules: [modelQuietRule(0.2, 0.5)],
    modelNumbers: [0.2],
  });
  expect(row.rules).not.toContain(TIME_LIMIT_RULE);
  expect(row).toMatchObject({ action: "no-knock", right: true, rightRuns: 2 });
  expect(result.falsePositives).toBe(0);

  // The record of the real lab: each line needs a startTime that is a time.
  const line = (o: Record<string, unknown>) => JSON.stringify(o);
  const good = { level: "knock", identity: "x", startTime: "2026-12-16T10:00:00Z", rule: RULE };
  expect(readRecordText(`${line(good)}\n`)).toEqual([{ level: "knock", rule: RULE, startTime: "2026-12-16T10:00:00Z" }]);
  const noStart: Record<string, unknown> = { ...good };
  delete noStart.startTime;
  expect(() => readRecordText(`${line(good)}\n${line(noStart)}\n`)).toThrow(/line 2 holds no "startTime"/);
  expect(() => readRecordText(`${line({ ...good, startTime: "soon" })}\n`)).toThrow(/line 1 holds no "startTime"/);
  expect(() => readRecordText(`${line({ ...good, rule: undefined })}\n`)).toThrow(/line 1 holds no "level" or no "rule"/);
});

// intents/work-item-181.md, check 8
test("a wait for a quiet lab that passes its limit stops the run and writes no result file", async () => {
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a"), "b.json": scenario("b", "person", "defect", "/b") });
  const lab = new FakeLab((c) => (c === "/a" ? "knock" : undefined));
  // The first scenario runs; before the second, alerts fire until past the limit.
  lab.alerts = [[], ...Array.from({ length: 10 }, () => ["HighErrors", "TargetDown"])];
  const { code, lines, file } = await runRuns(folder, lab, { waitMs: 20, intervalMs: 10, quietLimitMs: 25 });
  expect(code).toBe(1);
  const text = lines.join("\n");
  expect(text).toContain('scenario "b"');
  expect(text).toContain("quiet lab");
  expect(text).toContain("HighErrors, TargetDown");
  expect(existsSync(file)).toBe(false);
  // The pauses do not pass the limit, and the second scenario sends no request.
  expect(steps(lab).slice(-8)).toEqual([
    "restart",
    "alerts HighErrors,TargetDown",
    "pause 10",
    "alerts HighErrors,TargetDown",
    "pause 10",
    "alerts HighErrors,TargetDown",
    "pause 5",
    "alerts HighErrors,TargetDown",
  ]);
  expect(lab.log).not.toContain("send GET /b");

  // The limit and the address of Prometheus come from a flag or from lab/.env, with their defaults.
  const dir = mkdtempSync(join(tmpdir(), "oneknock-env-"));
  const envFile = join(dir, ".env");
  writeFileSync(envFile, "LAB_QUIET_LIMIT_MS=5000\nLAB_PROMETHEUS_PORT=9999\n");
  const fromEnv = resolveSettings(["--env-file", envFile, "s", "r.json"], dir);
  expect(fromEnv.options.quietLimitMs).toBe(5000);
  expect(fromEnv.settings.prometheusUrl).toBe("http://127.0.0.1:9999");
  const flags = resolveSettings(["--env-file", envFile, "--quiet-limit-ms", "7", "--prometheus-url", "http://p.example:1", "s", "r.json"], dir);
  expect(flags.options.quietLimitMs).toBe(7);
  expect(flags.settings.prometheusUrl).toBe("http://p.example:1");
  const none = resolveSettings(["--env-file", join(dir, "missing"), "s", "r.json"], dir);
  expect(none.options.quietLimitMs).toBeUndefined();
  expect(none.settings.prometheusUrl).toBe("http://127.0.0.1:9090");
});

// intents/work-item-183.md, check 1
test("a run waits until Prometheus has seen the lab service up after its restart", async () => {
  const lab = new FakeLab((c) => (c === "/a" ? "knock" : undefined));
  // No sample, then the target down, then a sample of up from before the restart, then up after it.
  lab.ups = ["none", "down", "old", "up"];
  lab.evaluations = [];
  const { code } = await runRuns(folderWith({ "a.json": scenario("a", "person", "defect", "/a") }), lab, { waitMs: 20, intervalMs: 10 });
  expect(code).toBe(0);
  expect(steps(lab)).toEqual([
    "restart",
    "up none",
    "pause 10",
    "up down",
    "pause 10",
    "up old",
    "pause 10",
    "up up",
    "evaluation after",
    "send GET /a",
  ]);

  // A second run waits again after its own restart: the sample of up of the run before does not end it.
  const twice = new FakeLab((c) => (c === "/a" ? "knock" : undefined));
  twice.answerEachRun = true;
  twice.ups = ["up", "old", "up"];
  twice.evaluations = [];
  const folder = folderWith({ "a.json": scenario("a", "person", "defect", "/a") });
  const second = await runRuns(folder, twice, { waitMs: 20, intervalMs: 10, runs: 2 });
  expect(second.code).toBe(0);
  expect(steps(twice)).toEqual([
    "restart",
    "up up",
    "evaluation after",
    "send GET /a",
    "restart",
    "up old",
    "pause 10",
    "up up",
    "evaluation after",
    "send GET /a",
  ]);
});

// intents/work-item-183.md, check 2
test("a run waits for one evaluation of the rules after the lab service is up and for the end of the alert of the restart", async () => {
  const lab = new FakeLab((c) => (c === "/a" ? "knock" : undefined));
  lab.ups = [];
  // The rules were last evaluated before the sample of up; the next evaluation still shows the alert of the restart.
  lab.evaluations = ["before", "before", "after"];
  lab.alerts = [["TargetDown"], ["TargetDown"], []];
  const { code } = await runRuns(folderWith({ "a.json": scenario("a", "person", "defect", "/a") }), lab, { waitMs: 20, intervalMs: 10 });
  expect(code).toBe(0);
  expect(steps(lab)).toEqual([
    "restart",
    "up up",
    "evaluation before",
    "pause 10",
    "evaluation before",
    "pause 10",
    "evaluation after",
    "alerts TargetDown",
    "pause 10",
    "alerts TargetDown",
    "pause 10",
    "alerts ",
    "send GET /a",
  ]);
});

// intents/work-item-183.md, check 3
test("an alert that the restart of the lab service raises does not give the next run its action", async () => {
  // Only the clock is faked: a pause of the fake lab moves it, so the wait after the restart takes its time.
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-16T10:00:00Z") });
  try {
    // Each restart takes the target down for one scrape; the evaluation after it fires TargetDown, whose knock by
    // the urgent rule lands in the record only after the start of the run, with the start of the alert.
    class RestartLab extends FakeLab {
      private targetDownAt = 0;
      private reads = 0;
      override async restartService() {
        await super.restartService();
        this.ups = ["down", "up"];
        this.alerts = [["TargetDown"], []];
        this.reads = 0;
      }
      override async serviceUp() {
        const sample = await super.serviceUp();
        if (sample !== undefined && !sample.up) {
          this.targetDownAt = Date.now();
        }
        return sample;
      }
      override async pause(ms: number) {
        await super.pause(ms);
        vi.setSystemTime(Date.now() + ms);
      }
      override async readRecord() {
        // The first read of a run marks its start in the record; the knock of the restart comes after it.
        if (++this.reads === 2) {
          this.record.push({ level: "knock", rule: RULE, startTime: new Date(this.targetDownAt).toISOString() });
        }
        return super.readRecord();
      }
    }
    const lab = new RestartLab(() => ({ level: "quiet message", rule: modelQuietRule(0.1, 0.5) }));
    lab.answerEachRun = true;
    const { code, result } = await runRuns(folderWith({ "a.json": scenario("a", "no-person", "healthy", "/a") }), lab, {
      waitMs: 10000,
      intervalMs: 5000,
      runs: 3,
    });
    expect(code).toBe(0);
    const [row] = result.scenarios;
    expect(row.runs).toHaveLength(3);
    for (const one of row.runs) {
      expect(one).toEqual({
        action: "no-knock",
        right: true,
        decidedBy: "model",
        modelJudged: true,
        rules: [modelQuietRule(0.1, 0.5)],
        modelNumbers: [0.1],
      });
    }
    expect(row.rules).not.toContain(RULE);
    expect(result.falsePositives).toBe(0);
    // The knocks of the restarts are in the record, and each run waited through its restart before its requests.
    expect(lab.record.filter((m) => m.level === "knock")).toHaveLength(3);
    const all = steps(lab);
    expect(all.slice(0, all.indexOf("send GET /a") + 1)).toEqual([
      "restart",
      "up down",
      "pause 5000",
      "up up",
      "alerts TargetDown",
      "pause 5000",
      "alerts ",
      "send GET /a",
    ]);
  } finally {
    vi.useRealTimers();
  }
});

// intents/work-item-183.md, check 4
test("a wait for the lab service after its restart that passes its limit stops the run and writes no result file", async () => {
  const twoScenarios = () =>
    folderWith({ "a.json": scenario("a", "person", "defect", "/a"), "b.json": scenario("b", "person", "defect", "/b") });
  // Before the second scenario, Prometheus shows the target down until past the limit.
  const down = new FakeLab((c) => (c === "/a" ? "knock" : undefined));
  down.ups = ["up", ...Array.from({ length: 10 }, (): UpAnswer => "down")];
  const first = await runRuns(twoScenarios(), down, { waitMs: 20, intervalMs: 10, quietLimitMs: 25 });
  expect(first.code).toBe(1);
  expect(first.lines.join("\n")).toContain('scenario "b", run 1');
  expect(first.lines.join("\n")).toContain("no sample of the lab service up after its restart");
  expect(existsSync(first.file)).toBe(false);
  expect(steps(down).slice(-8)).toEqual(["restart", "up down", "pause 10", "up down", "pause 10", "up down", "pause 5", "up down"]);
  expect(down.log).not.toContain("send GET /b");

  // Up after the restart, but no evaluation of the rules after it.
  const late = new FakeLab((c) => (c === "/a" ? "knock" : undefined));
  late.evaluations = ["after", ...Array.from({ length: 10 }, (): EvaluationAnswer => "before")];
  const second = await runRuns(twoScenarios(), late, { waitMs: 20, intervalMs: 10, quietLimitMs: 25 });
  expect(second.code).toBe(1);
  expect(second.lines.join("\n")).toContain('scenario "b", run 1');
  expect(second.lines.join("\n")).toContain("no evaluation of the alert rules after the sample of the lab service up");
  expect(existsSync(second.file)).toBe(false);
  expect(late.log).not.toContain("send GET /b");

  // The real lab: an answer of Prometheus that is not in its format stops with an error; a good one is read.
  let answers: Record<string, unknown> = {};
  const server = createServer((request, response) => {
    const path = (request.url ?? "").split("?")[0] ?? "";
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(answers[path] ?? {}));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const port = (server.address() as AddressInfo).port;
    const real = realLab(
      {
        serviceUrl: "http://127.0.0.1:1",
        project: "p",
        envFile: "e",
        composeFile: "c",
        recordFile: undefined,
        recordPath: "r",
        prometheusUrl: `http://127.0.0.1:${port}`,
        requestTimeoutMs: 2000,
      },
      root,
    );
    await expect(real.serviceUp()).rejects.toThrow(/Prometheus gave no answer in its format at .*\/api\/v1\/query/);
    await expect(real.lastRuleEvaluation()).rejects.toThrow(/Prometheus gave no answer in its format at .*\/api\/v1\/rules/);
    const series = { metric: { job: "lab-service" }, values: [[1797415200, "1"], [1797415205.5, "0"]] };
    answers = {
      "/api/v1/query": { status: "success", data: { resultType: "matrix", result: [series] } },
      "/api/v1/rules": {
        status: "success",
        data: { groups: [{ lastEvaluation: "2026-12-16T10:00:10Z" }, { lastEvaluation: "2026-12-16T10:00:07Z" }] },
      },
    };
    expect(await real.serviceUp()).toEqual({ time: 1797415205500, up: false });
    expect(await real.lastRuleEvaluation()).toBe(Date.parse("2026-12-16T10:00:07Z"));
    answers["/api/v1/query"] = { data: { resultType: "matrix", result: [] } };
    expect(await real.serviceUp()).toBeUndefined();
    answers["/api/v1/query"] = { data: { resultType: "vector", result: [] } };
    await expect(real.serviceUp()).rejects.toThrow(/in its format/);
    answers["/api/v1/rules"] = { data: { groups: [{ lastEvaluation: "soon" }] } };
    await expect(real.lastRuleEvaluation()).rejects.toThrow(/in its format/);
  } finally {
    server.close();
  }
});

// Each short fault ends before its alert can fire (#186).

// intents/work-item-186.md, check 1
test("a short fault with its own interval sends its requests at that interval and its after requests at the interval of the command", async () => {
  const lab = new FakeLab(() => undefined);
  const folder = folderWith({ "a.json": shortFault("a", 26, { intervalMs: 25 }) });
  const { code } = await runWith(folder, lab, { waitMs: 60, intervalMs: 10 });
  expect(code).toBe(0);
  // The requests at 0 and 25, the stop at 26 after a step of 1, `end` one time, and then `after` each 10 to the end.
  expect(steps(lab)).toEqual([
    "restart",
    "control POST /on",
    "send GET /x",
    "pause 25",
    "send GET /x",
    "pause 1",
    "control POST /off",
    "send GET /y",
    "pause 10",
    "send GET /y",
    "pause 10",
    "send GET /y",
    "pause 10",
    "send GET /y",
    "pause 4",
    "send GET /y",
  ]);
  expect(lab.log.filter((l) => l === "control POST /off")).toHaveLength(1);

  // The read of the record before a pause that reaches the stop is left out, and a knock is still seen.
  const knock = new FakeLab((c) => (c === "/x" ? "knock" : undefined));
  const knocked = await runWith(folderWith({ "a.json": shortFault("a", 26, { intervalMs: 25 }) }), knock, { waitMs: 60, intervalMs: 10 });
  expect(knocked.code).toBe(0);
  expect(steps(knock)).toEqual(["restart", "control POST /on", "send GET /x", "control POST /off"]);
  expect(JSON.parse(readFileSync(knocked.file, "utf8")).scenarios[0]).toMatchObject({ action: "knock" });

  // Without the field, the fault sends as today, at the interval of the command.
  const today = new FakeLab(() => undefined);
  await runWith(folderWith({ "a.json": shortFault("a", 25) }), today, { waitMs: 30, intervalMs: 10 });
  expect(steps(today)).toEqual([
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
    "pause 5",
    "send GET /y",
  ]);
  expect(readScenario("a.json", shortFault("a", 26, { intervalMs: 25 })).intervalMs).toBe(25);
  expect(readScenario("b.json", shortFault("b", 25))).not.toHaveProperty("intervalMs");
});

// intents/work-item-186.md, check 2
test("a wrong interval of a short fault stops the run and writes no result file", async () => {
  const healthy = JSON.parse(scenario("h", "no-person", "healthy")) as Record<string, unknown>;
  const defect = JSON.parse(scenario("d", "person", "defect")) as Record<string, unknown>;
  const cases = [
    shortFault("w", 26, { intervalMs: 2.5 }),
    shortFault("w", 26, { intervalMs: 0 }),
    shortFault("w", 26, { intervalMs: -5 }),
    shortFault("w", 26, { intervalMs: "25" }),
    shortFault("w", 26, { intervalMs: null }),
    JSON.stringify({ ...healthy, intervalMs: 25 }),
    JSON.stringify({ ...defect, intervalMs: 25 }),
  ];
  for (const text of cases) {
    const lab = new FakeLab(() => undefined);
    const folder = folderWith({ "ok.json": scenario("ok", "no-person", "healthy"), "wrong.json": text });
    const { code, lines, file } = await runWith(folder, lab, { waitMs: 30, intervalMs: 10 });
    expect(code, text).toBe(1);
    expect(lines.join("\n"), text).toContain("wrong.json");
    expect(lines.join("\n"), text).toContain('"intervalMs"');
    expect(existsSync(file), text).toBe(false);
    expect(lab.log, text).toEqual([]);
  }
});

// intents/work-item-186.md, check 3
test("each short fault of the repository sends its requests in two bursts more than one scrape apart and ends right after the second", async () => {
  const folder = join(root, "lab", "scenarios");
  for (const name of ["short-chaos-failures.json", "short-chaos-latency.json"]) {
    const text = readFileSync(join(folder, name), "utf8");
    const fault = readScenario(name, text);
    expect(fault.state, name).toBe("short-fault");
    expect(fault.answer, name).toBe("no-person");
    expect(fault.after !== undefined, name).toBe(name === "short-chaos-failures.json");

    const lab = new FakeLab(() => undefined);
    const { code } = await runWith(folderWith({ [name]: text }), lab, { waitMs: 60000, intervalMs: 1000 });
    expect(code, name).toBe(0);
    const log = steps(lab);
    const on = log.indexOf("control POST /chaos/enable");
    const off = log.indexOf("control POST /chaos/disable");
    expect(on, name).toBeGreaterThan(0);
    expect(off, name).toBeGreaterThan(on);
    expect(
      log.filter((l) => l.startsWith("control")),
      name,
    ).toEqual(["control POST /chaos/enable", "control POST /chaos/disable"]);

    // The steps between `start` and `end`: the groups of requests, and the time of the pauses before, between and
    // after them.
    const bursts: number[] = [];
    const pauses: number[] = [0];
    let inBurst = false;
    for (const line of log.slice(on + 1, off)) {
      if (line.startsWith("send ")) {
        if (!inBurst) {
          bursts.push(0);
          pauses.push(0);
          inBurst = true;
        }
        bursts[bursts.length - 1] = (bursts.at(-1) ?? 0) + 1;
      } else {
        expect(line, name).toMatch(/^pause \d+$/);
        inBurst = false;
        pauses[pauses.length - 1] = (pauses.at(-1) ?? 0) + Number(line.slice("pause ".length));
      }
    }
    expect(bursts.length, name).toBe(2);
    expect(bursts[0], name).toBeGreaterThan(0);
    expect(bursts[1], name).toBe(bursts[0]);
    if (name === "short-chaos-failures.json") {
      // The share of the plan: the answers 503 of the second burst against at most 55 answers of `after`, one each
      // second, at the end of the window, stay above 5 percent.
      expect((bursts[1] ?? 0) / ((bursts[1] ?? 0) + 55), name).toBeGreaterThan(0.05);
    }
    // No pause before the first burst, more than one scrape plus the margin between the bursts, and at most the step
    // of 1 ms of the plan before `end`.
    expect(pauses, name).toHaveLength(3);
    expect(pauses[0], name).toBe(0);
    expect(pauses[1], name).toBeGreaterThanOrEqual(6000);
    expect(pauses[2], name).toBeLessThanOrEqual(10);
  }
});

// intents/work-item-186.md, check 4
test("the result of a run of a short fault names the time when the fault ended and the start time of each alert of the run", async () => {
  const ended = Date.parse("2026-12-16T10:00:00.000Z");
  const later = (ms: number) => new Date(Date.now() + 60000 + ms).toISOString();
  const first = later(0);
  const second = later(5000);
  const quiet = (startTime: string, rule = modelQuietRule(0.1, 0.5)): Written => ({ level: "quiet message", rule, startTime });
  const answers: Record<string, Response> = {
    // After the stop: three messages of two alerts.
    "/y": [quiet(first, CLOSED_BEFORE_RESULT_RULE), quiet(second), quiet(first)],
    "/d": "knock",
  };
  /** A lab whose clock gives the fixed time `ended` once the answer of the end request has come. */
  const clocked = (respond: (current: string) => Response) => {
    const lab = new FakeLab(respond);
    let off: number | undefined;
    lab.controlStatus = (request) => {
      if (request.path === "/off") {
        off = ended;
      }
      return 200;
    };
    lab.clock = () => off ?? ended - 3600000;
    return lab;
  };

  const lab = clocked((c) => answers[c]);
  const folder = folderWith({ "a.json": shortFault("a", 26, { intervalMs: 25 }), "b.json": scenario("d", "person", "defect", "/d") });
  const { code, file } = await runWith(folder, lab, { waitMs: 60, intervalMs: 10 });
  expect(code).toBe(0);
  const result = JSON.parse(readFileSync(file, "utf8"));
  const [fault, defect] = result.scenarios;
  expect(fault.runs[0]).toMatchObject({ action: "no-knock", faultEndedAt: "2026-12-16T10:00:00.000Z", alertStartTimes: [first, second] });
  // The fields of today keep their names, and the two fields come after them.
  expect(Object.keys(fault.runs[0])).toEqual(["action", "right", "decidedBy", "modelJudged", "rules", "modelNumbers", "faultEndedAt", "alertStartTimes"]);
  // A run of a defect gets neither field.
  expect(defect.runs[0]).not.toHaveProperty("faultEndedAt");
  expect(defect.runs[0]).not.toHaveProperty("alertStartTimes");

  // A knock before the stop: the guard sends `end`, and the time is still the one after its answer.
  const knock = clocked((c) => (c === "/x" ? { level: "knock", rule: RULE, startTime: first } : undefined));
  const knocked = await runWith(folderWith({ "a.json": shortFault("a", 26, { intervalMs: 25 }) }), knock, { waitMs: 60, intervalMs: 10 });
  expect(knocked.code).toBe(0);
  expect(JSON.parse(readFileSync(knocked.file, "utf8")).scenarios[0].runs[0]).toMatchObject({
    action: "knock",
    faultEndedAt: "2026-12-16T10:00:00.000Z",
    alertStartTimes: [first],
  });

  // A run with no message: no start time, and still the time of the end.
  const silent = clocked(() => undefined);
  const none = await runWith(folderWith({ "a.json": shortFault("a", 25) }), silent, { waitMs: 30, intervalMs: 10 });
  expect(JSON.parse(readFileSync(none.file, "utf8")).scenarios[0].runs[0]).toMatchObject({
    faultEndedAt: "2026-12-16T10:00:00.000Z",
    alertStartTimes: [],
  });
});
