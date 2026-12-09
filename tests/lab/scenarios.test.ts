// The scenario command of the lab, against a lab that the test replaces: no Docker and no model.
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import { main, readScenarios, resolveSettings, type Lab, type LabRequest, type RecordedMessage } from "../../lab/scenarios.ts";

const root = join(import.meta.dirname, "..", "..");

/** A lab that logs each call; `knocks` names the scenarios (by their first request path or "downtime") that get a knock. */
class FakeLab implements Lab {
  log: string[] = [];
  record: RecordedMessage[] = [];
  private current = "";
  private readonly respond: (current: string) => RecordedMessage["level"] | undefined;
  private readonly failing: boolean;
  constructor(respond: (current: string) => RecordedMessage["level"] | undefined, failing = false) {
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
  async readRecord() {
    const level = this.respond(this.current);
    if (level !== undefined && this.current !== "" && !this.log.includes(`answered ${this.current}`)) {
      this.log.push(`answered ${this.current}`);
      this.record.push({ level });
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
    { name: "a", answer: "person", action: "knock", right: true },
    { name: "b", answer: "no-person", action: "no-knock", right: true },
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
  expect(result.scenarios).toEqual([{ name: "a", answer: "person", action: "knock", right: true }]);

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
  expect(scenarios).toHaveLength(4);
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
        this.record.push({ level: "knock" });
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
