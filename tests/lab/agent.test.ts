// The agent of the lab, `lab/agent.ts`, with a fake Claude Code: a Node script that records its arguments, its
// environment, its working folder and its settings file, and ends after a wait. No test starts the real Claude Code.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, expect, test } from "vitest";

import {
  AgentQueue,
  DISALLOWED_TOOLS,
  processRuns,
  resolveSettings,
  writeSettingsFile,
  type Alert,
  type AgentSettings,
} from "../../lab/agent.ts";
import { read, readAddress } from "../../lab/read-lab.ts";

const root = join(import.meta.dirname, "..", "..");
const TOKEN = "agent-token-of-the-test-0001";
const ONEKNOCK = "http://127.0.0.1:18080";

/** The fake Claude Code. It writes one file per run and the lines `start <id>` and `end <id>` to a common file. */
const FAKE_SOURCE = `#!/usr/bin/env node
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const record = process.env.FAKE_CLAUDE_RECORD;
const args = process.argv.slice(2);
const prompt = args[args.indexOf("-p") + 1] ?? "";
const id = /The identity of the event: (\\S+)/.exec(prompt)?.[1] ?? "none";
const settingsFile = args[args.indexOf("--settings") + 1];
writeFileSync(join(record, "run-" + Date.now() + "-" + process.pid + ".json"), JSON.stringify({
  args, env: process.env, cwd: process.cwd(), settingsFile, settings: readFileSync(settingsFile, "utf8"),
}));
appendFileSync(join(record, "events"), "start " + id + "\\n");
setTimeout(() => {
  appendFileSync(join(record, "events"), "end " + id + "\\n");
  process.exit(0);
}, Number(process.env.FAKE_CLAUDE_SLEEP_MS ?? "0"));
`;

function makeFake(): string {
  const file = join(mkdtempSync(join(tmpdir(), "oneknock-fake-claude-")), "fake-claude.mjs");
  writeFileSync(file, FAKE_SOURCE);
  chmodSync(file, 0o755);
  return file;
}

const fake = makeFake();

/** The settings of each test: the fake is always the command. */
function fakeSettings(over: Partial<AgentSettings> = {}): AgentSettings {
  return {
    listenHost: "127.0.0.1",
    port: 9000,
    path: "/alerts",
    oneknockUrl: ONEKNOCK,
    token: TOKEN,
    timeLimitSeconds: 240,
    claudeCommand: fake,
    servicePort: 8000,
    prometheusPort: 9090,
    reader: join(root, "lab", "read-lab.ts"),
    ...over,
  };
}

interface FakeRun {
  args: string[];
  env: Record<string, string>;
  cwd: string;
  settingsFile: string;
  settings: string;
}

function runsOf(record: string): FakeRun[] {
  return readdirSync(record)
    .filter((name) => name.startsWith("run-"))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(record, name), "utf8")) as FakeRun);
}

function eventsOf(record: string): string[] {
  const file = join(record, "events");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
}

function newRecord(): string {
  return mkdtempSync(join(tmpdir(), "oneknock-fake-record-"));
}

/** A queue with the real runs of the fake, its log lines, and the record of the fake. */
function queueWithFake(options: { sleepMs?: number; timeLimitMs?: number; env?: Record<string, string> } = {}) {
  const record = newRecord();
  const lines: string[] = [];
  const { file } = writeSettingsFile(ONEKNOCK);
  const env = { ...process.env, ...options.env, FAKE_CLAUDE_RECORD: record, FAKE_CLAUDE_SLEEP_MS: String(options.sleepMs ?? 0) };
  const queue = new AgentQueue(processRuns(fakeSettings(), file, env), options.timeLimitMs ?? 10_000, (line) => lines.push(line));
  return { queue, lines, record, settingsFile: file };
}

const alert = (fingerprint: string, over: Partial<Alert> = {}): Alert => ({
  status: "firing",
  fingerprint,
  startsAt: "2026-12-09T08:00:00Z",
  labels: { alertname: "ServerErrorsHigh", severity: "warning" },
  annotations: { summary: "More than 5 percent of the answers have a status from 500 to 599." },
  ...over,
});

async function until<T>(test: () => T | undefined, limitMs = 10_000): Promise<T> {
  const end = Date.now() + limitMs;
  for (;;) {
    const value = test();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > end) {
      throw new Error("the wait passed its limit");
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

const children: ChildProcess[] = [];
const servers: Server[] = [];
afterEach(async () => {
  for (const child of children.splice(0)) {
    child.kill("SIGKILL");
  }
  for (const server of servers.splice(0)) {
    await new Promise((r) => server.close(r));
  }
});

// intents/work-item-162.md, check 1
test("a new firing alert starts one run whose prompt holds the identity of its event", async () => {
  const { queue, record } = queueWithFake();
  queue.receive([alert("a1b2c3d4e5f60718")]);
  await queue.idle();
  const runs = runsOf(record);
  expect(runs).toHaveLength(1);
  const args = runs[0]!.args;
  expect(args[0]).toBe("-p");
  const prompt = args[1]!;
  // The fingerprint once, as a whole word.
  expect(prompt.split("a1b2c3d4e5f60718").length - 1).toBe(1);
  expect(prompt).toMatch(/(^|[^\p{L}\p{N}_-])a1b2c3d4e5f60718([^\p{L}\p{N}_-]|$)/u);
  expect(prompt).toContain('"alertname":"ServerErrorsHigh"');
  expect(prompt).toContain('"severity":"warning"');
  expect(prompt).toContain("More than 5 percent of the answers have a status from 500 to 599.");
  // No other identity: no start time, no other fingerprint, no scenario and no seeded defect.
  expect(prompt).not.toContain("2026-12-09T08:00:00Z");
  expect(prompt).not.toMatch(/\b[0-9a-f]{16}\b(?<!a1b2c3d4e5f60718)/);
  expect(prompt).not.toMatch(/\bD[12]\b|scenario|downtime|healthy|product-3|product 3/i);
});

// intents/work-item-162.md, check 2
test("the run uses the four hooks of the readme with the address of oneknock and the token of the agent", async () => {
  const secrets = {
    ONEKNOCK_CLAUDE_API_KEY: "secret-model-key-0001",
    ONEKNOCK_TOKENS: "secret-tokens-0001",
    LAB_ALERT_TOKEN: "secret-alert-token-0001",
    POSTGRES_PASSWORD: "secretpassword0001",
  };
  const { queue, record, settingsFile } = queueWithFake({ env: secrets });
  queue.receive([alert("f00d")]);
  await queue.idle();
  const [run] = runsOf(record);
  expect(run).toBeDefined();
  // The settings file is the hook block of the README, with only the address changed.
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const section = readme.split("## Connect an agent on Claude Code")[1]?.split("\n## ")[0] ?? "";
  const block = /```json\n([\s\S]*?)\n```/.exec(section)?.[1] ?? "";
  const fromReadme = JSON.parse(block.replaceAll("http://localhost:8080/claude-code", `${ONEKNOCK}/claude-code`));
  expect(JSON.parse(run!.settings)).toEqual(fromReadme);
  expect(Object.keys(fromReadme.hooks)).toEqual(["UserPromptSubmit", "PostToolUse", "PostToolUseFailure", "Stop"]);
  expect(run!.args[run!.args.indexOf("--settings") + 1]).toBe(settingsFile);
  // The token of the agent, and no other secret.
  expect(run!.env.ONEKNOCK_TOKEN).toBe(TOKEN);
  for (const name of Object.keys(secrets)) {
    expect(run!.env[name], name).toBeUndefined();
  }
  // The settings file and the working folder are outside the repository, and nothing is under .claude/.
  for (const path of [run!.settingsFile, run!.cwd]) {
    expect(path.startsWith(root)).toBe(false);
    expect(path).not.toContain(".claude");
  }
  expect(run!.cwd).not.toBe(dirname(run!.settingsFile));
});

// intents/work-item-162.md, check 3
test("the agent works on one event at a time and starts the next alert after the run ends", async () => {
  const { queue, record, lines } = queueWithFake({ sleepMs: 300 });
  queue.receive([alert("first")]);
  queue.receive([alert("second"), alert("third")]);
  await queue.idle();
  expect(eventsOf(record)).toEqual(["start first", "end first", "start second", "end second", "start third", "end third"]);
  expect(lines.filter((l) => l.startsWith("started"))).toEqual([
    "started first 2026-12-09T08:00:00Z",
    "started second 2026-12-09T08:00:00Z",
    "started third 2026-12-09T08:00:00Z",
  ]);
});

// intents/work-item-162.md, check 4
test("a repeat of an alert and a resolved alert start no run", async () => {
  const { queue, record } = queueWithFake({ sleepMs: 300 });
  queue.receive([alert("inwork"), alert("waiting"), alert("dropped")]);
  // A repeat of the alert in work, of a waiting alert, and a resolved alert for a waiting one.
  queue.receive([alert("inwork"), alert("waiting"), alert("dropped", { status: "resolved" })]);
  // A resolved alert with no firing one before it.
  queue.receive([alert("never", { status: "resolved" })]);
  await queue.idle();
  // A repeat of an alert that already had a run.
  queue.receive([alert("inwork")]);
  await queue.idle();
  expect(eventsOf(record).filter((l) => l.startsWith("start"))).toEqual(["start inwork", "start waiting"]);
  // The same identity with a new start time is a new event.
  queue.receive([alert("inwork", { startsAt: "2026-12-09T09:00:00Z" })]);
  await queue.idle();
  expect(runsOf(record)).toHaveLength(3);
});

// intents/work-item-162.md, check 5
test("the run allows only the tools that read the lab and no tool that changes a file or a service", async () => {
  const { queue, record } = queueWithFake();
  queue.receive([alert("tools")]);
  await queue.idle();
  const args = runsOf(record)[0]!.args;
  const reader = join(root, "lab", "read-lab.ts");
  const allowed = args.slice(args.indexOf("--allowedTools") + 1, args.indexOf("--disallowedTools"));
  expect(allowed).toEqual([`Bash(node ${reader} http://127.0.0.1:8000 *)`, `Bash(node ${reader} http://127.0.0.1:9090 *)`]);
  for (const tool of allowed) {
    expect(tool).not.toMatch(/^(Edit|Write|MultiEdit|NotebookEdit)\b/);
    expect(tool).not.toMatch(/^Bash(\(\*?\))?$/);
  }
  expect(args.indexOf("--allowedTools")).toBeGreaterThan(-1);
  expect(args[args.indexOf("--permission-mode") + 1]).toBe("dontAsk");
  const disallowed = args.slice(args.indexOf("--disallowedTools") + 1);
  expect(disallowed).toEqual(DISALLOWED_TOOLS);
  for (const tool of [
    "Edit",
    "Write",
    "NotebookEdit",
    "WebFetch",
    "Bash(*>*)",
    "Bash(*<*)",
    "Bash(*$(*)",
    "Bash(*`*)",
    "Bash(*;*)",
    "Bash(*|*)",
    "Bash(*&*)",
    "Bash(*\n*)",
  ]) {
    expect(disallowed).toContain(tool);
  }
  expect(args).toContain("--strict-mcp-config");

  // The reader sends one GET, and refuses another address, another form and more arguments.
  const methods: string[] = [];
  const server = createServer((request, response) => {
    methods.push(`${request.method} ${request.url}`);
    response.end("up 1");
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const printed: string[] = [];
  expect(await read([base, "/metrics"], (line) => printed.push(line))).toBe(0);
  expect(methods).toEqual(["GET /metrics"]);
  expect(printed).toEqual(["status: 200", "up 1"]);
  for (const bad of [
    ["http://10.0.0.1:8000", "/x"],
    ["http://localhost:8000", "/x"],
    ["https://127.0.0.1:8000", "/x"],
    ["http://127.0.0.1:8000/a", "/x"],
    ["http://127.0.0.1:8000", "x"],
    ["http://127.0.0.1:8000", "//other.example/x"],
    ["http://127.0.0.1:8000", "/x", "http://127.0.0.1:9090/y"],
    ["http://127.0.0.1:8000", "/x", "-o"],
    ["http://127.0.0.1:8000"],
  ]) {
    expect(readAddress(bad), bad.join(" ")).toHaveProperty("reason");
  }
});

// A model of a rule `Bash(<pattern>)` for the test only, not the matcher of Claude Code: a `*` matches any text, a
// new line included, and each other character matches itself, over the whole command.
function matchesRule(rule: string, command: string): boolean {
  const pattern = /^Bash\(([\s\S]*)\)$/.exec(rule)?.[1];
  if (pattern === undefined) {
    return false;
  }
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[\\s\\S]*");
  return new RegExp(`^${source}$`).test(command);
}

// intents/work-item-164.md, check 1
test("a command that chains or hides a second command matches a refused rule", async () => {
  const { queue, record } = queueWithFake();
  queue.receive([alert("chains")]);
  await queue.idle();
  const args = runsOf(record)[0]!.args;
  const allowed = args.slice(args.indexOf("--allowedTools") + 1, args.indexOf("--disallowedTools"));
  const refused = args.slice(args.indexOf("--disallowedTools") + 1);
  const reader = join(root, "lab", "read-lab.ts");
  const plain = `node ${reader} http://127.0.0.1:8000 /metrics`;
  expect(allowed.some((rule) => matchesRule(rule, plain)), plain).toBe(true);
  expect(refused.filter((rule) => matchesRule(rule, plain)), plain).toEqual([]);
  for (const command of [
    `${plain} | sh`,
    `${plain} && rm -rf /tmp/x`,
    `${plain} & rm -rf /tmp/x`,
    `${plain} || rm -rf /tmp/x`,
    `${plain}; rm -rf /tmp/x`,
    `${plain}\nrm -rf /tmp/x`,
    `${plain} > /tmp/x`,
    `${plain} < /etc/hostname`,
    `node ${reader} http://127.0.0.1:8000 /$(rm -rf /tmp/x)`,
    `node ${reader} http://127.0.0.1:8000 /\`rm -rf /tmp/x\``,
  ]) {
    expect(allowed.some((rule) => matchesRule(rule, command)), command).toBe(true);
    expect(refused.some((rule) => matchesRule(rule, command)), command).toBe(true);
  }
});

// intents/work-item-162.md, check 6
test("a run that passes its time limit is ended and the next alert starts", async () => {
  const { queue, record, lines } = queueWithFake({ sleepMs: 60_000, timeLimitMs: 300 });
  queue.receive([alert("slow"), alert("next")]);
  await queue.idle();
  // Each run is ended at its time limit, before its own end, and the next one starts.
  expect(eventsOf(record)).toEqual(["start slow", "start next"]);
  expect(lines).toEqual([
    "started slow 2026-12-09T08:00:00Z",
    "time limit slow 2026-12-09T08:00:00Z after 0.3 seconds",
    "started next 2026-12-09T08:00:00Z",
    "time limit next 2026-12-09T08:00:00Z after 0.3 seconds",
  ]);
}, 20_000);

// intents/work-item-162.md, check 6
test("a time limit at or above the time limit of oneknock is refused", () => {
  const limit = (JSON.parse(readFileSync(join(root, "lab", "configuration.json"), "utf8")) as { timeLimitSeconds: number })
    .timeLimitSeconds;
  expect(limit).toBe(600);
  const env = { ONEKNOCK_TOKEN: TOKEN };
  const missing = join(tmpdir(), "oneknock-no-env-file");
  for (const value of [String(limit), String(limit + 1)]) {
    expect(() => resolveSettings(["--lab-env-file", missing, "--claude-command", fake, "--time-limit-seconds", value], root, env)).toThrow(
      /LAB_AGENT_TIME_LIMIT_SECONDS/,
    );
  }
  expect(resolveSettings(["--lab-env-file", missing, "--claude-command", fake], root, env).timeLimitSeconds).toBe(240);
  expect(resolveSettings(["--lab-env-file", missing, "--claude-command", fake, "--time-limit-seconds", String(limit - 1)], root, env).timeLimitSeconds).toBe(
    limit - 1,
  );
  // The program, started as a process, ends with exit code 1 and an error that names the setting and no token.
  const started = spawnSync(
    process.execPath,
    [join(root, "lab", "agent.ts"), "--lab-env-file", missing, "--claude-command", fake, "--time-limit-seconds", String(limit)],
    { encoding: "utf8", env: { PATH: dirname(process.execPath), ONEKNOCK_TOKEN: TOKEN } },
  );
  expect(started.status).toBe(1);
  expect(started.stderr).toContain("LAB_AGENT_TIME_LIMIT_SECONDS");
  expect(started.stderr + started.stdout).not.toContain(TOKEN);
});

// intents/work-item-162.md, check 7
test("each alert gives one log line: started, a repeat, or resolved", async () => {
  const { queue, lines } = queueWithFake({ sleepMs: 100 });
  queue.receive([alert("one"), alert("one"), alert("one", { status: "resolved" })]);
  await queue.idle();
  expect(lines).toEqual([
    "started one 2026-12-09T08:00:00Z",
    "repeat one 2026-12-09T08:00:00Z",
    "resolved one 2026-12-09T08:00:00Z",
    "ended one 2026-12-09T08:00:00Z exit 0",
  ]);
  for (const line of lines) {
    expect(line).not.toContain(TOKEN);
  }
  // A command that does not start gives one line for the end of the run, and the next alert starts.
  const failing: string[] = [];
  const { file } = writeSettingsFile(ONEKNOCK);
  const broken = new AgentQueue(
    processRuns(fakeSettings({ claudeCommand: `${fake}-missing` }), file, process.env),
    10_000,
    (line) => failing.push(line),
  );
  broken.receive([alert("two")]);
  await broken.idle();
  expect(failing[0]).toBe("started two 2026-12-09T08:00:00Z");
  expect(failing[1]).toMatch(/^failed to start two 2026-12-09T08:00:00Z: /);
});

// intents/work-item-162.md, check 8
test("the program answers alertmanager at once and starts the fake claude code", async () => {
  const record = newRecord();
  const free = createServer();
  await new Promise<void>((r) => free.listen(0, "127.0.0.1", r));
  const port = (free.address() as AddressInfo).port;
  await new Promise((r) => free.close(r));
  const child = spawn(
    process.execPath,
    [
      join(root, "lab", "agent.ts"),
      "--lab-env-file",
      join(tmpdir(), "oneknock-no-env-file"),
      "--agent-url",
      `http://host.docker.internal:${port}/alerts`,
      "--listen-host",
      "127.0.0.1",
      "--oneknock-url",
      ONEKNOCK,
      "--claude-command",
      fake,
    ],
    {
      // PATH holds only the folder of Node, so the real Claude Code cannot start even by its name.
      env: {
        PATH: dirname(process.execPath),
        TMPDIR: tmpdir(),
        ONEKNOCK_TOKEN: TOKEN,
        FAKE_CLAUDE_RECORD: record,
        FAKE_CLAUDE_SLEEP_MS: "2000",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  children.push(child);
  let out = "";
  child.stdout?.on("data", (chunk: Buffer) => (out += chunk.toString()));
  child.stderr?.on("data", (chunk: Buffer) => (out += chunk.toString()));
  await until(() => (out.includes("listening") ? true : undefined));
  const url = `http://127.0.0.1:${port}/alerts`;
  const body = {
    version: "4",
    status: "firing",
    alerts: [
      {
        status: "firing",
        fingerprint: "0a1b2c3d4e5f6789",
        startsAt: "2026-12-09T08:00:00Z",
        labels: { alertname: "TargetDown", severity: "critical" },
        annotations: { summary: "Prometheus cannot read a target." },
      },
    ],
  };
  const answer = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  expect(answer.status).toBe(200);
  // The answer came before the run ended.
  expect(eventsOf(record)).not.toContain("end 0a1b2c3d4e5f6789");
  for (const wrong of ["{", JSON.stringify({ version: "3", alerts: [] }), JSON.stringify({ version: "4", alerts: [{ status: "firing" }] })]) {
    const refused = await fetch(url, { method: "POST", body: wrong });
    expect(refused.status, wrong).toBe(400);
  }
  expect((await fetch(`http://127.0.0.1:${port}/other`, { method: "POST", body: "{}" })).status).toBe(404);
  await until(() => (eventsOf(record).includes("end 0a1b2c3d4e5f6789") ? true : undefined)).catch((error: unknown) => {
    throw new Error(`${String(error)}; the output of the program: ${out}`);
  });
  expect(eventsOf(record)).toEqual(["start 0a1b2c3d4e5f6789", "end 0a1b2c3d4e5f6789"]);
  await until(() => (out.includes("ended 0a1b2c3d4e5f6789") ? true : undefined));
  expect(out).toContain("started 0a1b2c3d4e5f6789 2026-12-09T08:00:00Z");
  expect(out).not.toContain(TOKEN);
  const [run] = runsOf(record);
  expect(run!.settingsFile.startsWith(root)).toBe(false);
  expect(run!.env.ONEKNOCK_TOKEN).toBe(TOKEN);
}, 20_000);

// intents/work-item-162.md, check 9
test("the tests start the fake claude code and never the real one", () => {
  expect(fakeSettings().claudeCommand).toBe(fake);
  expect(fake.endsWith("fake-claude.mjs")).toBe(true);
  expect(fake.startsWith(tmpdir())).toBe(true);
  // Each place of this file that names the command of Claude Code names the fake.
  const source = readFileSync(import.meta.filename, "utf8");
  const commands = [...source.matchAll(/(?:claudeCommand: |"--claude-command",\s+)([^,\s)|][^,\s)]*)/g)].map((found) => found[1]);
  expect(commands.length).toBeGreaterThanOrEqual(4);
  for (const command of commands) {
    expect(command, command).toMatch(/^`?\$?\{?fake\b/);
  }
  // The process tests give a PATH that holds no Claude Code.
  expect(existsSync(join(dirname(process.execPath), "claude"))).toBe(false);
});

// The stop of the program: plans/work-item-162.md, step 8 and the end of the program.
test("a stop ends the run in work, removes its folders, and starts no run for a later alert", async () => {
  const stopped = queueWithFake({ sleepMs: 60_000 });
  stopped.queue.stop();
  stopped.queue.receive([alert("afterstop")]);
  await stopped.queue.idle();
  expect(runsOf(stopped.record)).toHaveLength(0);
  expect(stopped.lines).toEqual([]);

  const record = newRecord();
  const free = createServer();
  await new Promise<void>((r) => free.listen(0, "127.0.0.1", r));
  const port = (free.address() as AddressInfo).port;
  await new Promise((r) => free.close(r));
  const child = spawn(
    process.execPath,
    [
      join(root, "lab", "agent.ts"),
      "--lab-env-file",
      join(tmpdir(), "oneknock-no-env-file"),
      "--agent-url",
      `http://host.docker.internal:${port}/alerts`,
      "--listen-host",
      "127.0.0.1",
      "--oneknock-url",
      ONEKNOCK,
      "--claude-command",
      fake,
    ],
    {
      env: { PATH: dirname(process.execPath), TMPDIR: tmpdir(), ONEKNOCK_TOKEN: TOKEN, FAKE_CLAUDE_RECORD: record, FAKE_CLAUDE_SLEEP_MS: "60000" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  children.push(child);
  let out = "";
  child.stdout?.on("data", (chunk: Buffer) => (out += chunk.toString()));
  child.stderr?.on("data", (chunk: Buffer) => (out += chunk.toString()));
  const exited = new Promise<number | null>((r) => child.on("exit", (code) => r(code)));
  await until(() => (out.includes("listening") ? true : undefined));
  const body = { version: "4", alerts: [alert("0f0e0d0c0b0a0908")] };
  expect((await fetch(`http://127.0.0.1:${port}/alerts`, { method: "POST", body: JSON.stringify(body) })).status).toBe(200);
  await until(() => (eventsOf(record).includes("start 0f0e0d0c0b0a0908") ? true : undefined));
  const name = readdirSync(record).find((file) => file.startsWith("run-"))!;
  const pid = Number(/-(\d+)\.json$/.exec(name)![1]);
  const [run] = runsOf(record);
  expect(existsSync(run!.cwd)).toBe(true);
  child.kill("SIGTERM");
  expect(await exited, out).toBe(0);
  // The fake Claude Code has ended, and the working folder and the settings folder of the run are gone.
  expect(() => process.kill(pid, 0)).toThrow();
  expect(existsSync(run!.cwd)).toBe(false);
  expect(existsSync(dirname(run!.settingsFile))).toBe(false);
  expect(out).toContain("ended 0f0e0d0c0b0a0908");
}, 20_000);
