// The agent of the lab: `node lab/agent.ts [flags]`, on the host of the engineer. It listens for the webhook calls
// of Alertmanager and, for each new firing alert, starts one run of Claude Code in headless mode, which investigates
// the alert with read-only tools and sends its steps and its result to oneknock through the four HTTP hooks of the
// README. One run at a time; the other alerts wait in a queue. It uses the Claude Code login of the engineer, and
// each run counts on that account. It checks no token on its own address.
// The flags: --lab-env-file (not --env-file: Node reads that flag itself, also after the name of the script), --agent-url, --listen-host, --oneknock-url, --time-limit-seconds, --claude-command,
// --configuration. Each one can also come from the environment or `lab/.env` (LAB_AGENT_URL, ...).

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

/** One alert of a webhook call of Alertmanager, with what the agent reads of it. */
export interface Alert {
  status: "firing" | "resolved";
  fingerprint: string;
  startsAt: string;
  labels: Record<string, unknown>;
  annotations: Record<string, unknown>;
}

/** How a run ended. */
export type RunEnd = { kind: "exit"; code: number | null; signal: string | null } | { kind: "failed"; reason: string };

/** One run in work. */
export interface RunHandle {
  ended: Promise<RunEnd>;
  /** Ends the run before its end, at the time limit. */
  stop(): void;
}

/** The access to the runs of Claude Code. The real one starts a process; a test can replace it. */
export interface Runs {
  start(alert: Alert): RunHandle;
}

export interface AgentSettings {
  /** The address that the program binds. */
  listenHost: string;
  port: number;
  path: string;
  /** The address of oneknock, with no path; the hooks go to its path `/claude-code`. */
  oneknockUrl: string;
  token: string;
  timeLimitSeconds: number;
  claudeCommand: string;
  servicePort: number;
  prometheusPort: number;
  /** The absolute path of `lab/read-lab.ts`, the one command that a run may use. */
  reader: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

/** Reads a webhook body of Alertmanager (version 4); gives undefined when the body is not in that format. */
export function readAlerts(body: unknown): Alert[] | undefined {
  if (!isObject(body) || body["version"] !== "4" || !Array.isArray(body["alerts"])) {
    return undefined;
  }
  const alerts: Alert[] = [];
  for (const item of body["alerts"]) {
    if (!isObject(item)) {
      return undefined;
    }
    const { status, fingerprint, startsAt, labels, annotations } = item;
    if ((status !== "firing" && status !== "resolved") || !text(fingerprint) || !text(startsAt) || !isObject(labels)) {
      return undefined;
    }
    if (annotations !== undefined && !isObject(annotations)) {
      return undefined;
    }
    alerts.push({ status, fingerprint, startsAt, labels, annotations: annotations ?? {} });
  }
  return alerts;
}

/** The identity of an alert in the log lines: its fingerprint and its start time, with no control character. */
export function identityOf(alert: Alert): string {
  return `${alert.fingerprint} ${alert.startsAt}`.replace(/[\p{Cc}\s]+/gu, " ");
}

/** The prompt of one run. It holds the fingerprint once, the labels and the annotations, and no other identity. */
export function buildPrompt(alert: Alert, settings: AgentSettings): string {
  const service = `http://127.0.0.1:${settings.servicePort}`;
  const prometheus = `http://127.0.0.1:${settings.prometheusPort}`;
  return [
    "You investigate one alert of a lab service. You can only read; you change nothing.",
    "",
    `The identity of the event: ${alert.fingerprint}`,
    `The labels of the alert: ${JSON.stringify(alert.labels)}`,
    `The annotations of the alert: ${JSON.stringify(alert.annotations)}`,
    "",
    "The one command that you may run reads one address with the method GET. Write it exactly in this form, with one",
    "path in single quotes, and no other command, pipe or redirect:",
    `  node ${settings.reader} ${service} '/<path>'      (the service, for example '/health' or '/metrics')`,
    `  node ${settings.reader} ${prometheus} '/<path>'   (Prometheus, for example '/api/v1/alerts' or '/api/v1/query?query=up')`,
    "Encode a query of Prometheus for an address. Requests to the service are allowed only with GET.",
    "",
    "End with your result in a few sentences: what the users of the service get now (answers that succeed, errors,",
    "slow answers, or no answer), what you read to know it, and whether the fault has stopped. When you cannot tell,",
    "say that the result is unclear.",
  ].join("\n");
}

/** The settings file of a run: the four HTTP hooks of the README, with the address of oneknock of the lab. */
export function hookSettings(oneknockUrl: string): unknown {
  const hook = {
    hooks: [
      {
        type: "http",
        url: `${oneknockUrl}/claude-code`,
        headers: { Authorization: "Bearer $ONEKNOCK_TOKEN" },
        allowedEnvVars: ["ONEKNOCK_TOKEN"],
      },
    ],
  };
  return { hooks: { UserPromptSubmit: [hook], PostToolUse: [hook], PostToolUseFailure: [hook], Stop: [hook] } };
}

/** Writes the settings file of the runs in a new folder under the temporary folder of the system, outside the
 * repository and outside the settings of the engineer. */
export function writeSettingsFile(oneknockUrl: string): { folder: string; file: string } {
  const folder = mkdtempSync(join(tmpdir(), "oneknock-lab-agent-"));
  const file = join(folder, "settings.json");
  writeFileSync(file, `${JSON.stringify(hookSettings(oneknockUrl), null, 2)}\n`, "utf8");
  return { folder, file };
}

/** The tools that a run allows: the reader of the lab, fixed to the lab service and to Prometheus. */
export function allowedTools(settings: AgentSettings): string[] {
  return [settings.servicePort, settings.prometheusPort].map(
    (port) => `Bash(node ${settings.reader} http://127.0.0.1:${port} *)`,
  );
}

/** The tools that a run refuses by name, on top of the permission mode that refuses each tool not allowed. The
 * rules after `Bash(*;*)` refuse a pipe (also `||`), `&` (also `&&` and a run in the background) and a new line. The
 * rule for a new line holds one real new line character; the run gets it with no shell between. Only a run with the
 * real Claude Code shows that Claude Code applies it (intents/work-item-164.md, manual check 9). */
export const DISALLOWED_TOOLS = [
  "Edit",
  "Write",
  "MultiEdit",
  "NotebookEdit",
  "Read",
  "Glob",
  "Grep",
  "WebFetch",
  "WebSearch",
  "Task",
  "Bash(*>*)",
  "Bash(*<*)",
  "Bash(*$(*)",
  "Bash(*`*)",
  "Bash(*;*)",
  "Bash(*|*)",
  "Bash(*&*)",
  "Bash(*\n*)",
];

/** The permission mode of a run: a tool that is not allowed is refused, not asked for. */
export const PERMISSION_MODE = "dontAsk";

/** The arguments of one run of Claude Code in headless mode. */
export function runArguments(settings: AgentSettings, prompt: string, settingsFile: string): string[] {
  return [
    "-p",
    prompt,
    "--settings",
    settingsFile,
    "--setting-sources",
    "project",
    "--strict-mcp-config",
    "--permission-mode",
    PERMISSION_MODE,
    "--allowedTools",
    ...allowedTools(settings),
    "--disallowedTools",
    ...DISALLOWED_TOOLS,
  ];
}

/** The environment of a run: the environment of the program with the token of the agent and no other secret. */
export function runEnvironment(env: NodeJS.ProcessEnv, token: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || /^(ONEKNOCK_|LAB_|POSTGRES_)/.test(key)) {
      continue;
    }
    out[key] = value;
  }
  out.ONEKNOCK_TOKEN = token;
  return out;
}

/** The real runs: one process of the command of the settings, in a new working folder outside the repository. */
export function processRuns(settings: AgentSettings, settingsFile: string, env: NodeJS.ProcessEnv): Runs {
  const environment = runEnvironment(env, settings.token);
  return {
    start(alert) {
      const folder = mkdtempSync(join(tmpdir(), "oneknock-lab-run-"));
      const child = spawn(settings.claudeCommand, runArguments(settings, buildPrompt(alert, settings), settingsFile), {
        cwd: folder,
        env: environment,
        stdio: "ignore",
      });
      let done = false;
      const ended = new Promise<RunEnd>((settle) => {
        const finish = (end: RunEnd): void => {
          if (done) {
            return;
          }
          done = true;
          rmSync(folder, { recursive: true, force: true });
          settle(end);
        };
        child.on("error", (error) => finish({ kind: "failed", reason: error.message }));
        child.on("exit", (code, signal) => finish({ kind: "exit", code, signal }));
      });
      return {
        ended,
        stop() {
          if (done) {
            return;
          }
          child.kill("SIGTERM");
          setTimeout(() => {
            if (!done) {
              child.kill("SIGKILL");
            }
          }, 5000).unref();
        },
      };
    },
  };
}

/** One event at a time: the queue of the alerts, in the order of arrival, and the run in work. */
export class AgentQueue {
  private readonly runs: Runs;
  private readonly timeLimitMs: number;
  private readonly log: (line: string) => void;
  /** The keys in work, in the queue, or that already had a run. */
  private readonly seen = new Set<string>();
  private readonly waiting: Alert[] = [];
  private busy = false;
  private current: RunHandle | undefined;
  private idleWaiters: (() => void)[] = [];
  /** Set by `stop()`: an alert that comes after it starts no run. */
  private stopped = false;

  constructor(runs: Runs, timeLimitMs: number, log: (line: string) => void) {
    this.runs = runs;
    this.timeLimitMs = timeLimitMs;
    this.log = log;
  }

  /** Takes the alerts of one call of Alertmanager, in their order. */
  receive(alerts: Alert[]): void {
    if (this.stopped) {
      return;
    }
    for (const alert of alerts) {
      const key = `${alert.fingerprint}\u0000${alert.startsAt}`;
      if (alert.status === "resolved") {
        const at = this.waiting.findIndex((other) => `${other.fingerprint}\u0000${other.startsAt}` === key);
        if (at !== -1) {
          this.waiting.splice(at, 1);
          this.seen.delete(key);
        }
        this.log(`resolved ${identityOf(alert)}`);
        continue;
      }
      if (this.seen.has(key)) {
        this.log(`repeat ${identityOf(alert)}`);
        continue;
      }
      this.seen.add(key);
      this.waiting.push(alert);
      this.next();
    }
    this.next();
  }

  /** Resolves when no run is in work and no alert waits. */
  idle(): Promise<void> {
    if (!this.busy && this.waiting.length === 0) {
      return Promise.resolve();
    }
    return new Promise((done) => this.idleWaiters.push(done));
  }

  /** Ends the run in work, when the program stops. */
  stop(): void {
    this.stopped = true;
    this.waiting.splice(0);
    this.current?.stop();
  }

  private next(): void {
    if (this.busy) {
      return;
    }
    const alert = this.waiting.shift();
    if (alert === undefined) {
      for (const done of this.idleWaiters.splice(0)) {
        done();
      }
      return;
    }
    this.busy = true;
    const id = identityOf(alert);
    this.log(`started ${id}`);
    const handle = this.runs.start(alert);
    this.current = handle;
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      handle.stop();
    }, this.timeLimitMs);
    void handle.ended.then((end) => {
      clearTimeout(timer);
      if (end.kind === "failed") {
        this.log(`failed to start ${id}: ${end.reason}`);
      } else if (late) {
        this.log(`time limit ${id} after ${this.timeLimitMs / 1000} seconds`);
      } else {
        this.log(`ended ${id} exit ${end.code ?? end.signal ?? "unknown"}`);
      }
      this.busy = false;
      this.current = undefined;
      this.next();
    });
  }
}

/** The HTTP part: answers each call of Alertmanager at once and gives its alerts to the queue. */
export function createAgentServer(path: string, queue: AgentQueue): Server {
  return createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://agent");
    if (url.pathname !== path) {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== "POST") {
      response.writeHead(405, { allow: "POST" }).end();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= 1_000_000) {
        chunks.push(chunk);
      }
    });
    request.on("end", () => {
      let alerts: Alert[] | undefined;
      if (size <= 1_000_000) {
        try {
          alerts = readAlerts(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch {
          alerts = undefined;
        }
      }
      if (alerts === undefined) {
        response.writeHead(400, { "content-type": "text/plain" }).end("the body is not a webhook call of Alertmanager\n");
        return;
      }
      response.writeHead(200).end();
      queue.receive(alerts);
    });
  });
}

/** Reads a `KEY=value` file; a missing file gives no value. */
function readEnvFile(path: string): Record<string, string> {
  const values: Record<string, string> = {};
  if (!existsSync(path)) {
    return values;
  }
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const found = /^\s*([A-Z0-9_]+)=(.*)$/.exec(line);
    if (found?.[1] !== undefined) {
      values[found[1]] = (found[2] ?? "").trim();
    }
  }
  return values;
}

function port(value: string, name: string): number {
  if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error(`${name} must be a port from 1 to 65535`);
  }
  return Number(value);
}

/** The time limit of oneknock in the lab configuration, in seconds. */
function oneknockTimeLimit(file: string): number {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file}: not read: ${error instanceof Error ? error.message : String(error)}`);
  }
  const value = isObject(data) ? data["timeLimitSeconds"] : undefined;
  if (typeof value !== "number" || !(value > 0)) {
    throw new Error(`${file}: timeLimitSeconds must be a number above 0`);
  }
  return value;
}

/**
 * Reads the flags, the environment and `lab/.env`: a flag overrides the environment, the environment overrides
 * `lab/.env`, and `lab/.env` overrides the default. Throws an error that names the setting.
 */
export function resolveSettings(argv: string[], root: string, env: NodeJS.ProcessEnv): AgentSettings {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      "lab-env-file": { type: "string" },
      "agent-url": { type: "string" },
      "listen-host": { type: "string" },
      "oneknock-url": { type: "string" },
      "time-limit-seconds": { type: "string" },
      "claude-command": { type: "string" },
      configuration: { type: "string" },
    },
  });
  if (positionals.length !== 0) {
    throw new Error("usage: node lab/agent.ts [flags]");
  }
  const file = readEnvFile(values["lab-env-file"] ?? join(root, "lab", ".env"));
  const setting = (key: string): string | undefined => {
    const value = env[key] ?? file[key];
    return value === undefined || value === "" ? undefined : value;
  };
  const pick = (flag: string | undefined, key: string, fallback: string): string => flag ?? setting(key) ?? fallback;

  const agentUrl = pick(values["agent-url"], "LAB_AGENT_URL", "http://host.docker.internal:9000/alerts");
  let address: URL;
  try {
    address = new URL(agentUrl);
  } catch {
    throw new Error("LAB_AGENT_URL must be an address such as http://host.docker.internal:9000/alerts");
  }
  if (address.protocol !== "http:") {
    throw new Error("LAB_AGENT_URL must be an http address");
  }
  const oneknockUrl = pick(values["oneknock-url"], "LAB_ONEKNOCK_URL", `http://127.0.0.1:${setting("ONEKNOCK_PORT") ?? "8080"}`).replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+$/.test(oneknockUrl)) {
    throw new Error("LAB_ONEKNOCK_URL must be an address with no path, such as http://127.0.0.1:8080");
  }
  const token = setting("ONEKNOCK_TOKEN");
  if (token === undefined || token.length < 16 || /\s/.test(token)) {
    throw new Error("ONEKNOCK_TOKEN is not set: it holds the token of the agent, at least 16 characters with no space");
  }
  const limitText = pick(values["time-limit-seconds"], "LAB_AGENT_TIME_LIMIT_SECONDS", "240");
  if (!/^\d+$/.test(limitText) || Number(limitText) < 1) {
    throw new Error("LAB_AGENT_TIME_LIMIT_SECONDS must be a whole number of seconds above 0");
  }
  const timeLimitSeconds = Number(limitText);
  const configuration = values.configuration ?? join(root, "lab", "configuration.json");
  const limit = oneknockTimeLimit(configuration);
  if (timeLimitSeconds >= limit) {
    throw new Error(
      `LAB_AGENT_TIME_LIMIT_SECONDS is ${timeLimitSeconds}: it must be below the time limit of oneknock, ${limit} seconds (timeLimitSeconds of ${configuration})`,
    );
  }
  return {
    listenHost: pick(values["listen-host"], "LAB_AGENT_LISTEN_HOST", "0.0.0.0"),
    port: port(address.port === "" ? "80" : address.port, "the port of LAB_AGENT_URL"),
    path: address.pathname,
    oneknockUrl,
    token,
    timeLimitSeconds,
    claudeCommand: pick(values["claude-command"], "LAB_CLAUDE_COMMAND", "claude"),
    servicePort: port(setting("LAB_SERVICE_PORT") ?? "8000", "LAB_SERVICE_PORT"),
    prometheusPort: port(setting("LAB_PROMETHEUS_PORT") ?? "9090", "LAB_PROMETHEUS_PORT"),
    reader: join(root, "lab", "read-lab.ts"),
  };
}

async function cli(): Promise<number> {
  const root = resolve(import.meta.dirname, "..");
  let settings: AgentSettings;
  try {
    settings = resolveSettings(process.argv.slice(2), root, process.env);
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  let folder: string;
  let settingsFile: string;
  try {
    ({ folder, file: settingsFile } = writeSettingsFile(settings.oneknockUrl));
  } catch (error) {
    console.error(`error: the settings file of the runs was not written: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  const queue = new AgentQueue(processRuns(settings, settingsFile, process.env), settings.timeLimitSeconds * 1000, (line) =>
    console.log(line),
  );
  const server = createAgentServer(settings.path, queue);
  return new Promise((done) => {
    const end = (code: number): void => {
      queue.stop();
      server.close();
      // Wait for the run in work to end (SIGTERM, then SIGKILL), so its process and its folder do not stay.
      void queue.idle().then(() => {
        rmSync(folder, { recursive: true, force: true });
        done(code);
      });
    };
    server.on("error", (error) => {
      console.error(`error: ${error.message}`);
      end(1);
    });
    server.listen(settings.port, settings.listenHost, () => {
      console.log(
        `listening on ${settings.listenHost}:${settings.port}${settings.path}, with no token check; time limit of one run ${settings.timeLimitSeconds} seconds`,
      );
    });
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.once(signal, () => end(0));
    }
  });
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === import.meta.filename) {
  process.exitCode = await cli();
  process.exit();
}
