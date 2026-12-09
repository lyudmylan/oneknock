// The scenario command of the lab: `node lab/scenarios.ts <folder> <result file>`. For each scenario file of the
// folder it starts the lab service again, sends the requests of the scenario, waits for the action of oneknock,
// reads the record, and compares the action with the known answer. It writes the two counts as they are.
// The flags: --service-url, --project, --env-file, --compose-file, --record-file, --record-path, --wait-ms,
// --interval-ms, --agent. Each one can also come from `lab/.env` (LAB_SERVICE_URL, ..., LAB_AGENT). It holds no
// secret.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

export type Answer = "person" | "no-person";
export type Action = "knock" | "no-knock";
export type State = "healthy" | "defect" | "downtime";

export interface LabRequest {
  method: string;
  path: string;
  body?: unknown;
}

export interface Scenario {
  name: string;
  answer: Answer;
  state: State;
  requests: LabRequest[];
}

/** One line of the record that this command reads. */
export interface RecordedMessage {
  level: string;
}

/** The access to the lab. The real one uses `docker compose` and HTTP; a test replaces it. */
export interface Lab {
  /** Starts the lab service again from outside the container, so its counters and stock are at the start. */
  restartService(): Promise<void>;
  /** Stops the container of the lab service from outside. */
  stopService(): Promise<void>;
  /** Starts the container of the lab service after a stop. */
  startService(): Promise<void>;
  /** Sends one request to the lab service; the status does not matter, a refused connection is not an error. */
  send(request: LabRequest): Promise<void>;
  /** Reads all the messages of the record, in order. */
  readRecord(): Promise<RecordedMessage[]>;
  /** Waits for the given number of milliseconds. */
  pause(ms: number): Promise<void>;
}

export interface Options {
  waitMs: number;
  intervalMs: number;
  /** The agent that investigated each alert of the run, for example `claude-code`; with none, `agent` is "none". */
  agent?: string;
}

export interface ScenarioResult {
  name: string;
  answer: Answer;
  action: Action;
  right: boolean;
}

export interface Result {
  /**
   * The agent that investigated each alert of this run, or "none": then no agent took part, and each event ended at
   * the time limit.
   */
  agent: string;
  note: string;
  scenarios: ScenarioResult[];
  falsePositives: number;
  falseNegatives: number;
}

const STATES: State[] = ["healthy", "defect", "downtime"];

/** Reads one scenario file; throws an error that names the file when it does not hold the format. */
export function readScenario(file: string, text: string): Scenario {
  const fail = (reason: string): never => {
    throw new Error(`${file}: ${reason}`);
  };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail("not valid JSON");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return fail("must be a JSON object");
  }
  const o = data as Record<string, unknown>;
  for (const key of Object.keys(o)) {
    if (!["name", "answer", "state", "requests"].includes(key)) {
      fail(`unknown field "${key}"`);
    }
  }
  if (typeof o.name !== "string" || o.name === "") {
    fail('"name" must be a non-empty string');
  }
  if (o.answer !== "person" && o.answer !== "no-person") {
    fail('"answer" must be "person" or "no-person"');
  }
  if (typeof o.state !== "string" || !STATES.includes(o.state as State)) {
    fail(`"state" must be one of ${STATES.join(", ")}`);
  }
  if (!Array.isArray(o.requests)) {
    fail('"requests" must be a list');
  }
  const requests: LabRequest[] = (o.requests as unknown[]).map((item, index) => {
    const r = item as Record<string, unknown> | null;
    if (typeof r !== "object" || r === null || typeof r.method !== "string" || typeof r.path !== "string" || !r.path.startsWith("/")) {
      return fail(`request ${index + 1} needs a "method" and a "path" that starts with /`);
    }
    return r.body === undefined ? { method: r.method, path: r.path } : { method: r.method, path: r.path, body: r.body };
  });
  if (o.state !== "downtime" && requests.length === 0) {
    fail('a scenario that is not "downtime" needs at least one request');
  }
  return { name: o.name as string, answer: o.answer as Answer, state: o.state as State, requests };
}

/** Reads each `*.json` file of the folder in the order of the file names. */
export function readScenarios(folder: string): Scenario[] {
  if (!existsSync(folder)) {
    throw new Error(`${folder}: the folder does not exist`);
  }
  const files = readdirSync(folder).filter((name) => name.endsWith(".json")).sort();
  if (files.length === 0) {
    throw new Error(`${folder}: no scenario file`);
  }
  const scenarios = files.map((name) => readScenario(name, readFileSync(join(folder, name), "utf8")));
  const seen = new Set<string>();
  for (const scenario of scenarios) {
    if (seen.has(scenario.name)) {
      throw new Error(`${folder}: two scenarios have the name "${scenario.name}"`);
    }
    seen.add(scenario.name);
  }
  return scenarios;
}

/** Runs one scenario: gives its action. Requests go on while the wait runs, so a defect keeps showing. */
async function runScenario(scenario: Scenario, lab: Lab, options: Options): Promise<Action> {
  await lab.restartService();
  const before = (await lab.readRecord()).length;
  const knocked = async (): Promise<boolean> =>
    (await lab.readRecord()).slice(before).some((message) => message.level === "knock");
  if (scenario.state === "downtime") {
    await lab.stopService();
  }
  let waited = 0;
  let failed = false;
  try {
    for (;;) {
      for (const request of scenario.requests) {
        await lab.send(request);
      }
      if (await knocked()) {
        return "knock";
      }
      if (waited >= options.waitMs) {
        return "no-knock";
      }
      const step = Math.min(options.intervalMs, options.waitMs - waited);
      await lab.pause(step);
      waited += step;
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (scenario.state === "downtime") {
      try {
        await lab.startService();
      } catch (second) {
        // Keep the first error of the scenario; the failed start does not replace it.
        if (!failed) {
          throw second;
        }
      }
    }
  }
}

/** Runs the scenarios and gives the result. It changes no number: the counts come from the rows. */
export async function runScenarios(scenarios: Scenario[], lab: Lab, options: Options): Promise<Result> {
  const rows: ScenarioResult[] = [];
  for (const scenario of scenarios) {
    const action = await runScenario(scenario, lab, options);
    const right = (scenario.answer === "person") === (action === "knock");
    rows.push({ name: scenario.name, answer: scenario.answer, action, right });
  }
  return {
    agent: options.agent ?? "none",
    note:
      options.agent === undefined
        ? "This run had no agent that investigates, so each event ended at the time limit."
        : `An agent (${options.agent}) investigated each alert of this run, so each event ended with the judgement of its result, or at the time limit when no result came.`,
    scenarios: rows,
    falsePositives: rows.filter((r) => r.answer === "no-person" && r.action === "knock").length,
    falseNegatives: rows.filter((r) => r.answer === "person" && r.action === "no-knock").length,
  };
}

/** Runs the command: gives the exit code. The result file is written only when each scenario ran. */
export async function main(
  folder: string,
  resultFile: string,
  lab: Lab,
  options: Options,
  print: (line: string) => void,
): Promise<number> {
  let result: Result;
  try {
    result = await runScenarios(readScenarios(folder), lab, options);
  } catch (error) {
    print(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  writeFileSync(resultFile, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  print(`scenarios: ${result.scenarios.length}`);
  print(`false positives: ${result.falsePositives}`);
  print(`false negatives: ${result.falseNegatives}`);
  print(result.note);
  print(`result file: ${resultFile}`);
  return 0;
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

export interface RealSettings {
  serviceUrl: string;
  project: string;
  envFile: string;
  composeFile: string;
  /** A record file on this computer; with none, the record is read from the oneknock container. */
  recordFile: string | undefined;
  recordPath: string;
  requestTimeoutMs: number;
}

/** The real lab: `docker compose` for the container, HTTP for the requests. */
export function realLab(settings: RealSettings, root: string): Lab {
  const compose = (args: string[]): string => {
    const result = spawnSync(
      "docker",
      ["compose", "--project-name", settings.project, "--env-file", settings.envFile, "--file", settings.composeFile, ...args],
      { cwd: root, encoding: "utf8" },
    );
    if (result.status !== 0) {
      throw new Error(`docker compose ${args.join(" ")} failed: ${result.stderr || result.error?.message || ""}`);
    }
    return result.stdout;
  };
  const waitReady = async (): Promise<void> => {
    for (let i = 0; i < 60; i++) {
      try {
        const answer = await fetch(`${settings.serviceUrl}/health`, { signal: AbortSignal.timeout(settings.requestTimeoutMs) });
        if (answer.status === 200) {
          return;
        }
      } catch {
        // not ready yet
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(`the lab service is not ready at ${settings.serviceUrl}/health`);
  };
  return {
    async restartService() {
      // A new container for the service, so the counters and the stock are at the start.
      compose(["rm", "--stop", "--force", "lab-service"]);
      compose(["up", "-d", "--no-deps", "lab-service"]);
      await waitReady();
    },
    async stopService() {
      compose(["stop", "lab-service"]);
    },
    async startService() {
      compose(["start", "lab-service"]);
      await waitReady();
    },
    async send(request) {
      try {
        await fetch(`${settings.serviceUrl}${request.path}`, {
          method: request.method,
          headers: request.body === undefined ? {} : { "content-type": "application/json" },
          body: request.body === undefined ? undefined : JSON.stringify(request.body),
          signal: AbortSignal.timeout(settings.requestTimeoutMs),
        });
      } catch {
        // A stopped service refuses the request; that is the state of the scenario, not an error of the command.
      }
    },
    async readRecord() {
      const text = settings.recordFile
        ? existsSync(settings.recordFile)
          ? readFileSync(settings.recordFile, "utf8")
          : ""
        : compose(["exec", "-T", "oneknock", "sh", "-c", `cat ${settings.recordPath} 2>/dev/null || true`]);
      const messages: RecordedMessage[] = [];
      text.split("\n").forEach((line, index) => {
        if (line === "") {
          return;
        }
        try {
          messages.push(JSON.parse(line) as RecordedMessage);
        } catch {
          throw new Error(`the record: line ${index + 1} is not valid JSON`);
        }
      });
      return messages;
    },
    pause: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}

function number(value: string, flag: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${flag} must be a whole number`);
  }
  return Number(value);
}

/** Reads the flags and `lab/.env`: a flag overrides `lab/.env`, and `lab/.env` overrides the default. */
export function resolveSettings(
  argv: string[],
  root: string,
): { folder: string; resultFile: string; settings: RealSettings; options: Options } {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      "service-url": { type: "string" },
      project: { type: "string" },
      "env-file": { type: "string" },
      "compose-file": { type: "string" },
      "record-file": { type: "string" },
      "record-path": { type: "string" },
      "wait-ms": { type: "string" },
      "interval-ms": { type: "string" },
      agent: { type: "string" },
    },
  });
  const [folder, resultFile] = positionals;
  if (folder === undefined || resultFile === undefined || positionals.length !== 2) {
    throw new Error("usage: node lab/scenarios.ts <folder> <result file> [flags]");
  }
  const envFile = values["env-file"] ?? join(root, "lab", ".env");
  const env = readEnvFile(envFile);
  const pick = (flag: string | undefined, key: string, fallback: string): string => flag ?? env[key] ?? fallback;
  const settings: RealSettings = {
    serviceUrl: pick(values["service-url"], "LAB_SERVICE_URL", `http://127.0.0.1:${env.LAB_SERVICE_PORT ?? "8000"}`),
    project: pick(values.project, "LAB_PROJECT", "oneknock-lab"),
    envFile,
    composeFile: pick(values["compose-file"], "LAB_COMPOSE_FILE", join(root, "lab", "compose.yaml")),
    recordFile: values["record-file"] ?? env.LAB_RECORD_FILE,
    recordPath: pick(values["record-path"], "ONEKNOCK_RECORD_FILE", "/data/messages.jsonl"),
    requestTimeoutMs: 5000,
  };
  const options: Options = {
    waitMs: number(pick(values["wait-ms"], "LAB_WAIT_MS", "60000"), "wait-ms"),
    intervalMs: Math.max(1, number(pick(values["interval-ms"], "LAB_INTERVAL_MS", "1000"), "interval-ms")),
  };
  const agent = values.agent ?? env.LAB_AGENT;
  if (agent !== undefined && agent !== "") {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(agent) || agent === "none") {
      throw new Error('agent must be a name of lowercase letters, digits and -, such as claude-code, and not "none"');
    }
    options.agent = agent;
  }
  return { folder, resultFile, settings, options };
}

async function cli(): Promise<number> {
  const root = resolve(import.meta.dirname, "..");
  try {
    const { folder, resultFile, settings, options } = resolveSettings(process.argv.slice(2), root);
    return await main(folder, resultFile, realLab(settings, root), options, (line) => console.log(line));
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === import.meta.filename) {
  process.exitCode = await cli();
}
