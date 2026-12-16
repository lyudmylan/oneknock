// The scenario command of the lab: `node lab/scenarios.ts <folder> <result file>`. For each scenario file of the
// folder it starts the lab service again, sends the requests of the scenario, waits for the action of oneknock,
// reads the record, and compares the action with the known answer. It writes the two counts as they are, and for
// each scenario what decided its action: a rule, the model, the time limit, or an event that closed before a
// judgement. A short fault is turned on by the scenario, stops after its time, and is turned off (#178).
// The flags: --service-url, --project, --env-file, --compose-file, --record-file, --record-path, --wait-ms,
// --interval-ms, --agent. Each one can also come from `lab/.env` (LAB_SERVICE_URL, ..., LAB_AGENT). It holds no
// secret.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { CLOSED_BEFORE_RESULT_RULE, MODEL_RULE_START } from "../src/core/result.ts";
import { TIME_LIMIT_RULE } from "../src/core/time-limit.ts";

export type Answer = "person" | "no-person";
export type Action = "knock" | "no-knock";
export type State = "healthy" | "defect" | "downtime" | "short-fault";
/** What decided the action of a scenario. */
export type DecidedBy = "rule" | "model" | "time limit" | "closed before judgement" | "no message";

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
  /** A short fault: the requests that turn it on, sent one time before `requests`. */
  start?: LabRequest[];
  /** A short fault: the time of the scenario, in milliseconds, after which `requests` stop. */
  stopAfterMs?: number;
  /** A short fault: the requests that turn it off, sent one time when `requests` stop. */
  end?: LabRequest[];
  /** A short fault: the requests repeated from the stop to the end of the wait. */
  after?: LabRequest[];
}

/** One line of the record that this command reads: its level and the rule that decided it. */
export interface RecordedMessage {
  level: string;
  rule: string;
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
  /** Sends one request that turns a fault on or off; gives the status of the answer, or undefined for no answer. */
  control(request: LabRequest): Promise<number | undefined>;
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
  /** What decided the action: for a knock, its first knock; for no knock, the messages of the scenario. */
  decidedBy: DecidedBy;
  /** Whether a message of the scenario came from a number of the model and the threshold. */
  modelJudged: boolean;
  /** The rules of the messages of the scenario, in their order, as they are. */
  rules: string[];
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
  /** The scenarios with the answer `no-person`. */
  noPersonScenarios: number;
  /** The scenarios with the answer `no-person` that the model judged; the others did not test the model. */
  noPersonModelJudged: number;
}

const STATES: State[] = ["healthy", "defect", "downtime", "short-fault"];
const FIELDS = ["name", "answer", "state", "requests", "start", "stopAfterMs", "end", "after"];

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
    if (!FIELDS.includes(key)) {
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
  const list = (field: string): LabRequest[] => {
    if (!Array.isArray(o[field])) {
      return fail(`"${field}" must be a list`);
    }
    return (o[field] as unknown[]).map((item, index) => {
      const r = item as Record<string, unknown> | null;
      if (typeof r !== "object" || r === null || typeof r.method !== "string" || typeof r.path !== "string" || !r.path.startsWith("/")) {
        // The words of today for "requests"; the other lists name their field.
        const which = field === "requests" ? "request" : `"${field}" request`;
        return fail(`${which} ${index + 1} needs a "method" and a "path" that starts with /`);
      }
      return r.body === undefined ? { method: r.method, path: r.path } : { method: r.method, path: r.path, body: r.body };
    });
  };
  const requests = list("requests");
  if (o.state !== "downtime" && requests.length === 0) {
    fail('a scenario that is not "downtime" needs at least one request');
  }
  const scenario: Scenario = { name: o.name as string, answer: o.answer as Answer, state: o.state as State, requests };
  if (o.stopAfterMs !== undefined) {
    if (o.state !== "short-fault") {
      fail('"stopAfterMs" is allowed only in a "short-fault" scenario');
    }
    if (typeof o.stopAfterMs !== "number" || !Number.isInteger(o.stopAfterMs) || o.stopAfterMs <= 0) {
      fail('"stopAfterMs" must be a whole number above 0');
    }
  }
  if (o.start !== undefined && o.state !== "short-fault") {
    // A start with no stop and no end could leave a fault on.
    fail('"start" is allowed only in a "short-fault" scenario');
  }
  for (const field of ["end", "after"]) {
    if (o[field] !== undefined && o.stopAfterMs === undefined) {
      fail(`"${field}" is allowed only with "stopAfterMs"`);
    }
  }
  if (o.state === "short-fault") {
    if (o.stopAfterMs === undefined) {
      fail('a "short-fault" scenario needs "stopAfterMs"');
    }
    if (o.start === undefined) {
      fail('a "short-fault" scenario needs "start" with at least one request');
    }
    scenario.start = list("start");
    if (scenario.start.length === 0) {
      fail('a "short-fault" scenario needs "start" with at least one request');
    }
    scenario.stopAfterMs = o.stopAfterMs as number;
    if (o.end !== undefined) {
      scenario.end = list("end");
    }
    if (o.after !== undefined) {
      scenario.after = list("after");
    }
  }
  return scenario;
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

/** What one message of the record says about its decision, by the texts of the rules of the core. */
function decisionOf(rule: string): DecidedBy {
  if (rule === TIME_LIMIT_RULE) {
    return "time limit";
  }
  if (rule === CLOSED_BEFORE_RESULT_RULE) {
    return "closed before judgement";
  }
  if (rule.startsWith(MODEL_RULE_START)) {
    return "model";
  }
  // A rule of the configuration, and each other rule of the core: a failure of the model, the cost limit, and so on.
  return "rule";
}

/** What decided the action of a scenario, from its messages in their order. */
export function decide(action: Action, messages: RecordedMessage[]): Pick<ScenarioResult, "decidedBy" | "modelJudged" | "rules"> {
  const rules = messages.map((message) => message.rule);
  const kinds = rules.map(decisionOf);
  const modelJudged = kinds.includes("model");
  let decidedBy: DecidedBy;
  const knock = messages.find((message) => message.level === "knock");
  if (action === "knock" && knock !== undefined) {
    decidedBy = decisionOf(knock.rule);
  } else if (modelJudged) {
    decidedBy = "model";
  } else if (kinds.includes("closed before judgement")) {
    decidedBy = "closed before judgement";
  } else if (messages.length > 0) {
    decidedBy = "rule";
  } else {
    decidedBy = "no message";
  }
  return { decidedBy, modelJudged, rules };
}

/** Sends one request that turns a fault on or off; an answer with no status from 200 to 299 stops the run. */
async function control(scenario: Scenario, request: LabRequest, lab: Lab): Promise<void> {
  const status = await lab.control(request);
  if (status === undefined || status < 200 || status > 299) {
    const got = status === undefined ? "got no answer" : `got the status ${status}`;
    throw new Error(`scenario "${scenario.name}": the request ${request.method} ${request.path} ${got}`);
  }
}

/**
 * Runs one scenario: gives its action and the messages of the record after its start. Requests go on while the
 * wait runs, so a defect keeps showing. A short fault sends `start` one time, `requests` until `stopAfterMs`, `end`
 * one time, and `after` until the wait ends; `end` is sent also after a knock, a short wait or a failure.
 */
async function runScenario(scenario: Scenario, lab: Lab, options: Options): Promise<{ action: Action; messages: RecordedMessage[] }> {
  await lab.restartService();
  const before = (await lab.readRecord()).length;
  let messages: RecordedMessage[] = [];
  const knocked = async (): Promise<boolean> => {
    messages = (await lab.readRecord()).slice(before);
    return messages.some((message) => message.level === "knock");
  };
  const stopAfter = scenario.state === "short-fault" ? scenario.stopAfterMs : undefined;
  let ended = stopAfter === undefined;
  let waited = 0;
  if (scenario.state === "downtime") {
    await lab.stopService();
  }
  let failed = false;
  try {
    for (const request of scenario.start ?? []) {
      await control(scenario, request, lab);
    }
    for (;;) {
      if (!ended && stopAfter !== undefined && waited >= stopAfter) {
        ended = true;
        for (const request of scenario.end ?? []) {
          await control(scenario, request, lab);
        }
      }
      const repeated = stopAfter !== undefined && waited >= stopAfter ? (scenario.after ?? []) : scenario.requests;
      for (const request of repeated) {
        await lab.send(request);
      }
      if (await knocked()) {
        return { action: "knock", messages };
      }
      if (waited >= options.waitMs) {
        return { action: "no-knock", messages };
      }
      // A pause does not pass the stop, so the fault ends at its time.
      const toStop = !ended && stopAfter !== undefined ? stopAfter - waited : Infinity;
      const step = Math.min(options.intervalMs, options.waitMs - waited, toStop);
      await lab.pause(step);
      waited += step;
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    // The guards: a fault is not left on and a stopped container is started again. The first error stays.
    const guards: (() => Promise<void>)[] = [];
    if (!ended) {
      guards.push(async () => {
        for (const request of scenario.end ?? []) {
          await control(scenario, request, lab);
        }
      });
    }
    if (scenario.state === "downtime") {
      guards.push(() => lab.startService());
    }
    for (const guard of guards) {
      try {
        await guard();
      } catch (second) {
        // Keep the first error of the scenario; a failed guard does not replace it.
        if (!failed) {
          failed = true;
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
    const { action, messages } = await runScenario(scenario, lab, options);
    const right = (scenario.answer === "person") === (action === "knock");
    rows.push({ name: scenario.name, answer: scenario.answer, action, right, ...decide(action, messages) });
  }
  const noPerson = rows.filter((r) => r.answer === "no-person");
  return {
    agent: options.agent ?? "none",
    note:
      options.agent === undefined
        ? "This run had no agent that investigates, so each event ended at the time limit."
        : `An agent (${options.agent}) investigated each alert of this run, so each event ended with the judgement of its result, or at the time limit when no result came.`,
    scenarios: rows,
    falsePositives: rows.filter((r) => r.answer === "no-person" && r.action === "knock").length,
    falseNegatives: rows.filter((r) => r.answer === "person" && r.action === "no-knock").length,
    noPersonScenarios: noPerson.length,
    noPersonModelJudged: noPerson.filter((r) => r.modelJudged).length,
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
  print(`no-person scenarios that the model judged: ${result.noPersonModelJudged} of ${result.noPersonScenarios}`);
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
    async control(request) {
      try {
        const answer = await fetch(`${settings.serviceUrl}${request.path}`, {
          method: request.method,
          headers: request.body === undefined ? {} : { "content-type": "application/json" },
          body: request.body === undefined ? undefined : JSON.stringify(request.body),
          signal: AbortSignal.timeout(settings.requestTimeoutMs),
        });
        return answer.status;
      } catch {
        return undefined;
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
        let data: unknown;
        try {
          data = JSON.parse(line);
        } catch {
          throw new Error(`the record: line ${index + 1} is not valid JSON`);
        }
        const o = data as Partial<RecordedMessage> | null;
        if (typeof o !== "object" || o === null || typeof o.level !== "string" || typeof o.rule !== "string") {
          throw new Error(`the record: line ${index + 1} holds no "level" or no "rule"`);
        }
        messages.push({ level: o.level, rule: o.rule });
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
