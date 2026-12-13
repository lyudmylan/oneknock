// The test of the product, tested: intents/product-test.md, checks 2 to 8.
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeEach, expect, test } from "vitest";

import { containerName, installFakeDocker, type FakeDockerMode } from "../fake-docker.ts";
import {
  defaultOptions,
  dockerDatabase,
  report,
  runCommand,
  runScenarios,
  type DatabaseProvider,
  type RunOptions,
  type Scenario,
} from "../../product-test/run.ts";
import { startTestPostgres, type TestPostgres } from "../store/postgres-server.ts";

let folder: string;

// The scenarios of the repository that need a database get one from the binaries on the machine, in place of Docker.
let testServer: TestPostgres | undefined;
const localDatabase: DatabaseProvider = {
  async start() {
    testServer ??= await startTestPostgres();
    return { url: await testServer.newDatabase(), async stop() {} };
  },
};
const repositoryOptions: RunOptions = { ...defaultOptions, database: localDatabase };

afterAll(async () => {
  await testServer?.stop();
});

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "oneknock-product-test-unit-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

function event(identity: string, urgent: boolean): Record<string, unknown> {
  return { state: "open", identity, startTime: "2026-11-20T08:00:00Z", urgent };
}

function knock(identity: string): Record<string, unknown> {
  return {
    level: "knock",
    identity,
    startTime: "2026-11-20T08:00:00Z",
    rule: "an urgent event gets a knock",
  };
}

async function scenarioFolder(scenarios: Scenario[]): Promise<string> {
  const dir = join(folder, "scenarios");
  await mkdir(dir, { recursive: true });
  for (const [index, scenario] of scenarios.entries()) {
    await writeFile(join(dir, `${String(index + 1).padStart(2, "0")}.json`), JSON.stringify(scenario));
  }
  return dir;
}

async function scriptCommand(name: string, source: string, ...args: string[]): Promise<string[]> {
  const path = join(folder, name);
  await writeFile(path, source);
  return ["node", path, ...args];
}

function options(scenariosDir: string, extra: Partial<RunOptions> = {}): RunOptions {
  return { ...defaultOptions, scenariosDir, ...extra };
}

function scenario(name: string, events: unknown[], messages: unknown[]): Scenario {
  return { name, events, messages } as Scenario;
}

// A small server that answers each event with the given status, and ends with the given code on SIGTERM.
const fakeServer = `
import { createServer } from "node:http";
const status = Number(process.argv[2]);
const exitCode = Number(process.argv[3]);
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => { res.writeHead(status); res.end("{}"); });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(exitCode));
`;

// intents/time-limit-knock.md, check 12
test("a scenario gives its settings to its process", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message", identity: process.env.MY_SETTING, startTime: "s", rule: "r",
    }) + "\\n");
    res.writeHead(200); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("env.mjs", source);
  const dir = await scenarioFolder([
    {
      name: "settings",
      settings: { MY_SETTING: "value-1" },
      events: [event("a", false)],
      messages: [{ level: "quiet message", identity: "value-1", startTime: "s", rule: "r" }],
    } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  expect(results[0]?.reason).toBeUndefined();
  expect(results[0]?.passed).toBe(true);
});

// intents/alertmanager-format.md, check 13
test("a scenario names the address of its calls", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message", identity: req.url, startTime: "s", rule: "r",
    }) + "\\n");
    res.writeHead(200); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("path.mjs", source);
  const answer = (identity: string): unknown[] => [{ level: "quiet message", identity, startTime: "s", rule: "r" }];
  const dir = await scenarioFolder([
    { name: "with a path", path: "/events/alertmanager", events: [{}], messages: answer("/events/alertmanager") } as Scenario,
    { name: "no path", events: [{}], messages: answer("/events") } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  expect(results.map((result) => result.reason)).toEqual([undefined, undefined]);
  expect(results.every((result) => result.passed)).toBe(true);
});

// intents/time-limit-knock.md, check 13
test("a scenario waits before it reads the messages", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.writeHead(200); res.end("{}");
    setTimeout(() => appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "knock", identity: "late", startTime: "s", rule: "r",
    }) + "\\n"), 300);
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("late.mjs", source);
  const messages = [{ level: "knock", identity: "late", startTime: "s", rule: "r" }];
  const dir = await scenarioFolder([
    { name: "waits", waitMs: 1000, events: [event("a", false)], messages } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  expect(results[0]?.passed).toBe(true);
  const noWait = await scenarioFolder([
    { name: "no wait", events: [event("a", false)], messages } as Scenario,
  ]);
  const early = await runScenarios(options(noWait, { command }));
  expect(early[0]?.passed).toBe(false);
});

// A server that records the address of each call, with the time of its arrival, as a message.
const addressServer = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message", identity: req.url, startTime: String(Date.now()), rule: process.env.MY_SETTING ?? "r",
    }) + "\\n");
    res.writeHead(200); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;

// intents/agent-result.md, check 17
test("a scenario does its steps in order", async () => {
  const command = await scriptCommand("steps.mjs", addressServer);
  const dir = await scenarioFolder([
    {
      name: "steps",
      steps: [{ path: "/one", body: {} }, { waitMs: 300 }, { path: "/two", body: {} }],
      messages: [],
    } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  // The known answer is empty, so the scenario fails, and the messages show the calls.
  const actual = results[0]?.actual ?? [];
  expect(actual.map((message) => message.identity)).toEqual(["/one", "/two"]);
  const gap = Number(actual[1]?.startTime) - Number(actual[0]?.startTime);
  expect(gap).toBeGreaterThanOrEqual(290);
});

// intents/agent-result.md, check 18
test("a scenario holds events or steps", async () => {
  const dir = await scenarioFolder([
    { name: "both", events: [event("a", false)], steps: [{ waitMs: 1 }], messages: [] } as Scenario,
    { name: "none", messages: [] } as Scenario,
  ]);
  const results = await runScenarios(options(dir));
  expect(results.map((result) => result.passed)).toEqual([false, false]);
  expect(results.map((result) => result.reason)).toEqual([
    "a scenario must hold events or steps, and not both",
    "a scenario must hold events or steps, and not both",
  ]);
});

// intents/agent-result.md, check 23
test("a scenario with steps keeps its settings and its wait", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.writeHead(200); res.end("{}");
    setTimeout(() => appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "knock", identity: process.env.MY_SETTING, startTime: "s", rule: "r",
    }) + "\\n"), 300);
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("stepwait.mjs", source);
  const messages = [{ level: "knock", identity: "value-1", startTime: "s", rule: "r" }];
  const dir = await scenarioFolder([
    {
      name: "steps with settings",
      settings: { MY_SETTING: "value-1" },
      waitMs: 1000,
      steps: [{ path: "/events", body: {} }],
      messages,
    } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  expect(results[0]?.reason).toBeUndefined();
  expect(results[0]?.passed).toBe(true);
});

// intents/product-test.md, check 2
test("the two first scenarios pass", { timeout: 120_000 }, async () => {
  const results = await runScenarios(repositoryOptions);
  const first = results.filter((result) =>
    ["01-urgent-event-knock.json", "02-not-urgent-no-message.json"].includes(result.file),
  );
  expect(first.map((result) => [result.file, result.passed])).toEqual([
    ["01-urgent-event-knock.json", true],
    ["02-not-urgent-no-message.json", true],
  ]);
  expect(report(results, () => {})).toBe(0);
});

// intents/product-test.md, check 3
test("a wrong known answer makes the scenario fail", async () => {
  const dir = await scenarioFolder([
    scenario("a wrong expectation", [event("event-1", false)], [knock("event-1")]),
  ]);
  const results = await runScenarios(options(dir));
  expect(results).toHaveLength(1);
  expect(results[0]?.passed).toBe(false);
  const lines: string[] = [];
  expect(report(results, (line) => lines.push(line))).toBe(1);
  const text = lines.join("\n");
  expect(text).toContain("a wrong expectation: failed");
  expect(text).toContain(JSON.stringify([knock("event-1")]));
  expect(text).toContain("messages: []");
});

// intents/product-test.md, check 4
test("no scenario is a failure", async () => {
  const dir = await scenarioFolder([]);
  const results = await runScenarios(options(dir));
  expect(results).toEqual([]);
  expect(report(results, () => {})).toBe(1);
});

// intents/product-test.md, check 5
test("a product that does not start makes the scenario fail", async () => {
  const pidFile = join(folder, "pid");
  const command = await scriptCommand(
    "silent.mjs",
    `import { writeFileSync } from "node:fs";
writeFileSync(process.argv[2], String(process.pid));
setInterval(() => {}, 1000);`,
    pidFile,
  );
  const dir = await scenarioFolder([scenario("silent", [event("event-1", true)], [])]);
  const results = await runScenarios(options(dir, { command, addressTimeoutMs: 1000 }));
  expect(results[0]?.passed).toBe(false);
  expect(results[0]?.reason).toContain("no address");
  const pid = Number(await readFile(pidFile, "utf8"));
  expect(() => process.kill(pid, 0)).toThrow();
});

// intents/product-test.md, check 6
test("the order of the messages counts", async () => {
  const events = [event("event-1", true), event("event-2", true)];
  const dir = await scenarioFolder([
    scenario("in order", events, [knock("event-1"), knock("event-2")]),
    scenario("in the other order", events, [knock("event-2"), knock("event-1")]),
  ]);
  const results = await runScenarios(options(dir));
  expect(results.map((result) => result.passed)).toEqual([true, false]);
});

// intents/product-test.md, check 7
test("no scenario sees the events of another one", async () => {
  const dir = await scenarioFolder([
    scenario("first", [event("event-1", true)], [knock("event-1")]),
    scenario("second", [event("event-2", false)], []),
  ]);
  const results = await runScenarios(options(dir));
  expect(results.map((result) => result.passed)).toEqual([true, true]);
});

// intents/product-test.md, check 8
test("a wrong answer or a wrong exit code makes the scenario fail", async () => {
  const dir = await scenarioFolder([scenario("one event", [event("event-1", false)], [])]);

  const answers500 = await scriptCommand("server500.mjs", fakeServer, "500", "0");
  const wrongAnswer = await runScenarios(options(dir, { command: answers500 }));
  expect(wrongAnswer[0]?.passed).toBe(false);
  expect(wrongAnswer[0]?.reason).toContain("500");

  const exits1 = await scriptCommand("exit1.mjs", fakeServer, "200", "1");
  const wrongCode = await runScenarios(options(dir, { command: exits1 }));
  expect(wrongCode[0]?.passed).toBe(false);
  expect(wrongCode[0]?.reason).toContain("exit code 1");

  const fine = await scriptCommand("fine.mjs", fakeServer, "200", "0");
  const control = await runScenarios(options(dir, { command: fine }));
  expect(control[0]?.passed).toBe(true);
});

// intents/product-test-corrections.md, checks 1 to 5
test("a file that is not valid JSON gives one failed line", async () => {
  const dir = join(folder, "bad");
  await mkdir(dir);
  await writeFile(join(dir, "broken.json"), "{ not json");
  const lines: string[] = [];
  expect(await runCommand(options(dir), (line) => lines.push(line))).toBe(1);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(/^failed:/);
  expect(lines[0]).toContain("broken.json");
});

test("a missing folder gives one failed line", async () => {
  const lines: string[] = [];
  expect(await runCommand(options(join(folder, "missing")), (line) => lines.push(line))).toBe(1);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(/^failed:/);
});

test("an address that arrives in two parts is read complete", async () => {
  const source = fakeServer.replace(
    /server\.listen\(.*\n.*\n\}\);/,
    `server.listen(0, "127.0.0.1", () => {
  process.stdout.write("oneknock listens on http://127.0.0.1:" + String(server.address().port).slice(0, 1));
  setTimeout(() => process.stdout.write(String(server.address().port).slice(1) + "\\n"), 300);
});`,
  );
  const command = await scriptCommand("split.mjs", source, "200", "0");
  const dir = await scenarioFolder([scenario("split", [event("a", true)], [])]);
  const results = await runScenarios(options(dir, { command }));
  expect(results[0]?.reason).toBeUndefined();
});

test("an address with no line break is not taken", async () => {
  const source = `
console.log = () => {};
process.stdout.write("oneknock listens on http://127.0.0.1:1");
setInterval(() => {}, 1000);
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("nobreak.mjs", source);
  const dir = await scenarioFolder([scenario("nobreak", [], [])]);
  const results = await runScenarios(options(dir, { command, addressTimeoutMs: 1000 }));
  expect(results[0]?.passed).toBe(false);
  expect(results[0]?.reason).toBe("no address");
});

// intents/work-item-68.md, check 9
test("the runner makes its own token for each run", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message",
      identity: process.env.ONEKNOCK_TOKENS + "|" + (req.headers.authorization ?? "none"),
      startTime: "s", rule: "r",
    }) + "\\n");
    res.writeHead(200); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("token.mjs", source);
  const dir = await scenarioFolder([
    { name: "one", events: [{}], messages: [] } as Scenario,
    { name: "two", events: [{}], messages: [] } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  const tokens = results.map((result) => {
    const identity = (result.actual[0] as { identity: string }).identity;
    const [token, header] = identity.split("|") as [string, string];
    expect(token.length).toBeGreaterThanOrEqual(16);
    expect(header).toBe(`Bearer ${token}`);
    return token;
  });
  expect(new Set(tokens).size).toBe(2);
  const run = await readFile(join(defaultOptions.cwd, "product-test", "run.ts"), "utf8");
  expect(run).toContain("randomBytes");
  const files = await readdir(defaultOptions.scenariosDir);
  for (const file of files) {
    expect(await readFile(join(defaultOptions.scenariosDir, file), "utf8")).not.toMatch(/Bearer/i);
  }
});

// intents/work-item-68.md, check 11
test("a scenario with a token that is not known is checked", { timeout: 60_000 }, async () => {
  const urgent = event("event-1", true);
  const dir = await scenarioFolder([
    { name: "expects a message", token: "a-token-that-is-not-known-1234", events: [urgent], messages: [knock("event-1")] } as unknown as Scenario,
    { name: "no token, expects a message", token: null, events: [urgent], messages: [knock("event-1")] } as unknown as Scenario,
    { name: "rejected", token: null, events: [urgent], messages: [] } as Scenario,
  ]);
  const results = await runScenarios(options(dir));
  expect(results.map((result) => result.passed)).toEqual([false, false, true]);
  expect(results[0]?.reason).toBe("the messages differ from the known answer");
  // A process that answers 200 to a call with no valid token fails the scenario.
  const command = await scriptCommand("open.mjs", fakeServer, "200", "0");
  const open = await scenarioFolder([{ name: "open", token: null, events: [urgent], messages: [] } as Scenario]);
  const answered = await runScenarios(options(open, { command }));
  expect(answered[0]?.passed).toBe(false);
  expect(answered[0]?.reason).toContain("got the answer 200, not 401");
});

test("the command passes on the scenarios of the repository", { timeout: 120_000 }, async () => {
  const lines: string[] = [];
  expect(await runCommand(repositoryOptions, (line) => lines.push(line))).toBe(0);
  const files = (await readdir(defaultOptions.scenariosDir)).filter((name) => name.endsWith(".json"));
  expect(lines).toHaveLength(files.length);
  expect(lines.every((line) => line.includes("passed"))).toBe(true);
});

// intents/work-item-98.md, check 7
test("a scenario with a configuration starts the process with that configuration", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync, readFileSync } from "node:fs";
const file = process.env.ONEKNOCK_CONFIG_FILE;
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message", identity: file === undefined ? "none" : readFileSync(file, "utf8"), startTime: "s", rule: "r",
    }) + "\\n");
    res.writeHead(200); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("config.mjs", source);
  const configuration = { timeLimitSeconds: 7 };
  const dir = await scenarioFolder([
    {
      name: "with a configuration",
      configuration,
      events: [event("a", false)],
      messages: [{ level: "quiet message", identity: JSON.stringify(configuration), startTime: "s", rule: "r" }],
    } as Scenario,
    {
      name: "without a configuration",
      events: [event("a", false)],
      messages: [{ level: "quiet message", identity: "none", startTime: "s", rule: "r" }],
    } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  expect(results.map((result) => result.reason)).toEqual([undefined, undefined]);
});

// intents/work-item-108.md, check 13
test("a scenario that needs the database gets its address and the database is removed at the end", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const status = Number(process.env.MY_STATUS ?? "200");
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message", identity: process.env.ONEKNOCK_DATABASE_URL ?? "none", startTime: String(process.pid), rule: "r",
    }) + "\\n");
    res.writeHead(status); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("database.mjs", source);
  const log: string[] = [];
  const database: DatabaseProvider = {
    async start() {
      log.push("start");
      return { url: "postgres://example/db", async stop() { log.push("stop"); } };
    },
  };
  const dir = await scenarioFolder([
    { name: "needs", database: true, events: [event("a", false)], messages: [] } as Scenario,
    { name: "needs none", events: [event("a", false)], messages: [] } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command, database }));
  // The first scenario reads the address in the message of its process; the known answer is empty, so it differs.
  expect(results[0]?.actual.map((message) => message.identity)).toEqual(["postgres://example/db"]);
  expect(results[1]?.actual.map((message) => message.identity)).toEqual(["none"]);
  expect(log).toEqual(["start", "stop"]);

  // A failed scenario removes its database too.
  log.length = 0;
  const failing = await scenarioFolder([
    { name: "fails", database: true, settings: { MY_STATUS: "500" }, events: [event("a", false)], messages: [] } as Scenario,
  ]);
  const failed = await runScenarios(options(failing, { command, database }));
  expect(failed[0]?.passed).toBe(false);
  expect(log).toEqual(["start", "stop"]);

  // A database that does not start fails the scenario, with its reason.
  const broken: DatabaseProvider = {
    async start() {
      throw new Error("no container");
    },
  };
  const none = await runScenarios(options(failing, { command, database: broken }));
  expect(none[0]?.reason).toContain("no container");
});

// intents/work-item-108.md, check 12
test("a restart step stops the process and starts a new one", async () => {
  const source = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message", identity: String(process.pid), startTime: "s", rule: "r",
    }) + "\\n");
    res.writeHead(200); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;
  const command = await scriptCommand("restart.mjs", source);
  const call = { path: "/events", body: event("a", false) };
  const dir = await scenarioFolder([
    { name: "restart", steps: [call, { restart: true }, call], messages: [] } as Scenario,
  ]);
  const results = await runScenarios(options(dir, { command }));
  const pids = results[0]?.actual.map((message) => message.identity) ?? [];
  expect(pids).toHaveLength(2);
  expect(pids[0]).not.toBe(pids[1]);
});

// intents/work-item-109.md, check 12
test("a scenario that names rows is compared with the rows of the record", async () => {
  const urgent = event("event-rows", true);
  const row = { team: "first", moment: "event", identity: "event-rows", rule: "an urgent event gets a knock", action: "knock" };
  const dir = await scenarioFolder([
    { name: "same rows", database: true, events: [urgent], messages: [knock("event-rows")], rows: [row] } as unknown as Scenario,
    { name: "another value", database: true, events: [urgent], messages: [knock("event-rows")], rows: [{ ...row, action: "none" }] } as unknown as Scenario,
    { name: "another number of rows", database: true, events: [urgent], messages: [knock("event-rows")], rows: [] } as unknown as Scenario,
    { name: "no database", events: [urgent], messages: [knock("event-rows")], rows: [row] } as unknown as Scenario,
  ]);
  const results = await runScenarios({ ...repositoryOptions, scenariosDir: dir });
  expect(results.map((result) => result.passed)).toEqual([true, false, false, false]);
  expect(results[1]?.reason).toBe("the rows of the record differ from the known answer");
  expect(results[1]?.actualRows?.[0]).toMatchObject(row);
  expect(results[3]?.reason).toBe("a scenario that names rows must need the database");
  const lines: string[] = [];
  report(results, (line) => lines.push(line));
  expect(lines.some((line) => line.startsWith("  known rows: "))).toBe(true);
}, 60_000);

// intents/work-item-110.md, check 10
test("a scenario that names rejected calls is compared with their rows", async () => {
  const unknown = event("event-rejected", true);
  const rejected = { team: null, method: "POST", path: "/events", reason: "unknown token" };
  const base = { database: true, token: "an-unknown-token-for-the-test", events: [unknown], messages: [] };
  const dir = await scenarioFolder([
    { name: "same rows", ...base, rejectedCalls: [rejected] } as unknown as Scenario,
    { name: "another reason", ...base, rejectedCalls: [{ ...rejected, reason: "no token" }] } as unknown as Scenario,
    { name: "no database", ...base, database: false, rejectedCalls: [rejected] } as unknown as Scenario,
  ]);
  const results = await runScenarios({ ...repositoryOptions, scenariosDir: dir });
  expect(results.map((result) => result.passed)).toEqual([true, false, false]);
  expect(results[1]?.reason).toBe("the rows of the rejected calls differ from the known answer");
  expect(results[1]?.actualRejectedCalls?.[0]).toMatchObject(rejected);
  expect(results[2]?.reason).toBe("a scenario that names rows must need the database");
}, 60_000);

// intents/work-item-169.md: the container of a scenario is removed with its volume. A fake `docker` writes the
// calls; the process of the scenario is a small server that writes the address of its database as a message.
const databaseServer = `
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    appendFileSync(process.env.ONEKNOCK_RECORD_FILE, JSON.stringify({
      level: "quiet message", identity: process.env.ONEKNOCK_DATABASE_URL ?? "none", startTime: "s", rule: "r",
    }) + "\\n");
    res.writeHead(Number(process.env.MY_STATUS ?? "200")); res.end("{}");
  });
});
server.listen(0, "127.0.0.1", () => {
  console.log("oneknock listens on http://127.0.0.1:" + server.address().port);
});
process.on("SIGTERM", () => process.exit(0));
`;

async function withFakeDocker(mode: FakeDockerMode, body: () => Promise<void>): Promise<string[][]> {
  const docker = await installFakeDocker(mode, 54321);
  try {
    await body();
    return await docker.calls();
  } finally {
    await docker.remove();
  }
}

// One run of two scenarios that need a database, one that passes and one that fails, with the calls of the fake.
async function scenarioRun(): Promise<string[][]> {
  const command = await scriptCommand("database-volume.mjs", databaseServer);
  const dir = await scenarioFolder([
    { name: "passes", database: true, events: [event("a", false)], messages: [] } as Scenario,
    { name: "fails", database: true, settings: { MY_STATUS: "500" }, events: [event("a", false)], messages: [] } as Scenario,
  ]);
  return withFakeDocker("start", async () => {
    // No provider in the options: the runner uses the default, the container with Docker.
    const results = await runScenarios(options(dir, { command }));
    expect(results[0]?.actual[0]?.identity).toMatch(/^postgres:\/\/postgres:[0-9a-f]+@127\.0\.0\.1:54321\/postgres$/);
    expect(results[1]?.passed).toBe(false);
  });
}

// The two failed starts, `no-port` and `run-fails`, each with its calls of the fake `docker`.
async function failedStartRuns(): Promise<string[][][]> {
  const runs: string[][][] = [];
  for (const [mode, message] of [
    ["no-port", /docker port failed: Error: no public port/],
    ["run-fails", /docker run failed: Error response from daemon: the port cannot be published/],
  ] as const) {
    runs.push(
      await withFakeDocker(mode, async () => {
        await expect(dockerDatabase.start()).rejects.toThrow(message);
      }),
    );
  }
  return runs;
}

// intents/work-item-169.md, check 3
test("the container of a scenario is removed with its volume at the end of the scenario", async () => {
  const calls = await scenarioRun();
  // Each scenario starts its own container and removes it with its volume at its end, also the failed one.
  const runs = calls.filter((call) => call[0] === "run");
  expect(runs).toHaveLength(2);
  const names = runs.map((call) => call[call.indexOf("--name") + 1]);
  expect(new Set(names).size).toBe(2);
  expect(calls.filter((call) => call[0] === "rm")).toEqual(names.map((name) => ["rm", "-f", "--volumes", name]));
  const order = calls.map((call) => call[0]);
  expect(order.lastIndexOf("rm")).toBeGreaterThan(order.lastIndexOf("run"));
  expect(order.indexOf("rm")).toBeLessThan(order.lastIndexOf("run"));
}, 60_000);

// intents/work-item-169.md, check 4
test("the container of a scenario is removed with its volume when the start of PostgreSQL fails", async () => {
  for (const calls of await failedStartRuns()) {
    const name = containerName(calls);
    expect(name).toMatch(/^oneknock-product-test-/);
    expect(calls.filter((call) => call[0] === "rm")).toEqual([["rm", "-f", "--volumes", name]]);
    expect(calls.at(-1)).toEqual(["rm", "-f", "--volumes", name]);
  }
});

// intents/work-item-169.md, check 5
test("the product test removes only the container that it started", async () => {
  // Its own runs, so the test holds alone: one run of two scenarios, and two failed starts.
  const dockerRuns = [await scenarioRun(), ...(await failedStartRuns())];
  expect(dockerRuns).toHaveLength(3);
  for (const calls of dockerRuns) {
    const names = calls.filter((call) => call[0] === "run").map((call) => call[call.indexOf("--name") + 1]);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).toMatch(/^oneknock-product-test-/);
    for (const call of calls) {
      expect(["volume", "system", "container", "image", "network"]).not.toContain(call[0]);
      if (call[0] === "rm") {
        const named = call.filter((argument) => !argument.startsWith("-"));
        expect(named).toHaveLength(2);
        expect(names).toContain(named[1]);
        expect(call.some((argument) => argument.startsWith("--filter"))).toBe(false);
      }
    }
  }
}, 60_000);
