// The scenario command of the lab: `node lab/scenarios.ts <folder> <result file>`. For each scenario file of the
// folder it starts the lab service again, sends the requests of the scenario, waits for the action of oneknock,
// reads the record, and compares the action with the known answer. It writes the two counts as they are, and for
// each scenario what decided its action: a rule, the model, the time limit, or an event that closed before a
// judgement. A short fault is turned on by the scenario, stops after its time, and is turned off (#178); it can send
// its requests at an interval of its own, and the result names the time when it ended and the start of each alert of
// the run (#186).
// Each scenario runs a set number of times (--runs, 1 by default); before each run the command waits until
// Prometheus reports no alert that fires or is pending, and a run counts only the messages whose `startTime` is at
// or after its start, so no alert of one run reaches the next (#181). Before that wait, after the new start of the
// lab service, the command waits until Prometheus holds a sample of `up` of the lab service with the value 1 after
// the restart and has evaluated the alert rules after that sample, so an alert that the restart raises, such as
// `TargetDown`, starts before the start of the run and does not count for it (#183).
// The flags: --service-url, --project, --env-file, --compose-file, --record-file, --record-path, --wait-ms,
// --interval-ms, --agent, --runs, --prometheus-url, --quiet-limit-ms. Each one can also come from `lab/.env`
// (LAB_SERVICE_URL, ..., LAB_AGENT, LAB_RUNS, LAB_PROMETHEUS_URL, LAB_QUIET_LIMIT_MS). It holds no secret.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { CLOSED_BEFORE_RESULT_RULE, MODEL_RULE_START, modelNumberOf } from "../src/core/result.ts";
import { TIME_LIMIT_RULE } from "../src/core/time-limit.ts";

export type Answer = "person" | "no-person";
export type Action = "knock" | "no-knock";
export type State = "healthy" | "defect" | "downtime" | "short-fault";
/** What decided the action of a scenario. */
export type DecidedBy = "rule" | "model" | "time limit" | "closed before judgement" | "no message";
/** The value of `action` or `decidedBy` of a scenario whose runs do not all have the same one. */
export type Mixed = "mixed";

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
  /**
   * A short fault: the pause between the repeats of `requests` while the fault is on, in milliseconds; with none, the
   * interval of the command (#186).
   */
  intervalMs?: number;
}

/** One line of the record that this command reads: its level, the rule that decided it, and the start of its alert. */
export interface RecordedMessage {
  level: string;
  rule: string;
  /** The start of the alert of the message, from Alertmanager. */
  startTime: string;
}

/** One sample of `up` of the lab service in Prometheus. */
export interface ServiceSample {
  /** The time of the scrape, in milliseconds since 1970. */
  time: number;
  /** Whether the value is 1: Prometheus reached the lab service. */
  up: boolean;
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
  /** The names of the alerts that fire or are pending in Prometheus. */
  activeAlerts(): Promise<string[]>;
  /** The last sample of `up` of the lab service that Prometheus holds, or undefined when it holds none. */
  serviceUp(): Promise<ServiceSample | undefined>;
  /** The time of the last evaluation of the alert rules, in milliseconds since 1970, or undefined with no rules. */
  lastRuleEvaluation(): Promise<number | undefined>;
  /** Waits for the given number of milliseconds. */
  pause(ms: number): Promise<void>;
  /** The time of now, in milliseconds since 1970: the time when the `end` requests of a short fault were sent. */
  now(): number;
}

export interface Options {
  waitMs: number;
  intervalMs: number;
  /** The agent that investigated each alert of the run, for example `claude-code`; with none, `agent` is "none". */
  agent?: string;
  /** The number of runs of each scenario, 1 or more; with none, 1. */
  runs?: number;
  /**
   * The limit of the wait for a quiet lab before each run, in milliseconds; with none, `QUIET_LIMIT_MS`. The wait for
   * the lab service after its restart has the same limit, counted on its own.
   */
  quietLimitMs?: number;
}

/** The query of Prometheus for the samples of `up` of the lab service: the job of `lab/prometheus.yml`. */
export const SERVICE_UP_QUERY = 'up{job="lab-service"}[1m]';

/** The default limit of the wait for a quiet lab: three windows of one minute of the alert rules. */
export const QUIET_LIMIT_MS = 180000;
/**
 * The margin of the start of a run: a message counts when the start of its alert is at most this much before the
 * start of the run. A scrape is stamped with the time it starts, so an answer just after the start can sit in a
 * sample stamped a moment before it; an alert of a run before started at least one evaluation (5 seconds) before
 * the quiet lab was seen, so this margin does not let it in.
 */
export const RUN_START_MARGIN_MS = 1000;

/** One run of a scenario. */
export interface RunResult {
  action: Action;
  right: boolean;
  /** What decided the action: for a knock, its first knock; for no knock, the messages of the run. */
  decidedBy: DecidedBy;
  /** Whether a message of the run came from a number of the model and the threshold. */
  modelJudged: boolean;
  /** The rules of the messages of the run, in their order, as they are. */
  rules: string[];
  /** The numbers of the model of the messages of the run, in their order. */
  modelNumbers: number[];
  /** A short fault only: the time after the answer of the last `end` request, ISO 8601 in UTC (#186). */
  faultEndedAt?: string;
  /** A short fault only: the `startTime` of each alert of the messages of the run, each one time, in order (#186). */
  alertStartTimes?: string[];
}

export interface ScenarioResult {
  name: string;
  answer: Answer;
  /** The action of each run when all the runs have the same one, else `mixed`. */
  action: Action | Mixed;
  /** Whether each run was right. */
  right: boolean;
  /** What decided the action of each run when all the runs have the same one, else `mixed`. */
  decidedBy: DecidedBy | Mixed;
  /** Whether the model judged in each run. */
  modelJudged: boolean;
  /** The rules of the messages of all the runs, in their order, as they are. */
  rules: string[];
  runCount: number;
  rightRuns: number;
  runs: RunResult[];
  /** The lowest number of the model over the runs, or null when the model gave none. */
  modelLowest: number | null;
  /** The highest number of the model over the runs, or null when the model gave none. */
  modelHighest: number | null;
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
  /** The scenarios that were right in each of their runs. */
  allRightScenarios: number;
  /** The number of runs of each scenario. */
  runsPerScenario: number;
}

const STATES: State[] = ["healthy", "defect", "downtime", "short-fault"];
const FIELDS = ["name", "answer", "state", "requests", "start", "stopAfterMs", "end", "after", "intervalMs"];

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
  if (o.intervalMs !== undefined) {
    if (o.state !== "short-fault") {
      fail('"intervalMs" is allowed only in a "short-fault" scenario');
    }
    if (typeof o.intervalMs !== "number" || !Number.isInteger(o.intervalMs) || o.intervalMs <= 0) {
      fail('"intervalMs" must be a whole number above 0');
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
    if (o.intervalMs !== undefined) {
      scenario.intervalMs = o.intervalMs as number;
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
export function decide(
  action: Action,
  messages: Pick<RecordedMessage, "level" | "rule">[],
): Pick<RunResult, "decidedBy" | "modelJudged" | "rules"> {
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
 * Waits until the lab reports no alert that fires or is pending; the time is the sum of the pauses. An alert that
 * still fires at the limit stops the run: the run would get no event of its own.
 */
async function waitForQuietLab(scenario: Scenario, run: number, lab: Lab, options: Options): Promise<void> {
  const limit = options.quietLimitMs ?? QUIET_LIMIT_MS;
  let waited = 0;
  for (;;) {
    const alerts = await lab.activeAlerts();
    if (alerts.length === 0) {
      return;
    }
    if (waited >= limit) {
      throw new Error(
        `scenario "${scenario.name}", run ${run}: the wait for a quiet lab passed its limit of ${limit} ms; still firing or pending: ${alerts.join(", ")}`,
      );
    }
    const step = Math.min(options.intervalMs, limit - waited);
    await lab.pause(step);
    waited += step;
  }
}

/**
 * Waits until Prometheus has seen the lab service up after its restart at `restartedAt` (a sample of `up` with the
 * value 1 whose time is after it) and has evaluated the alert rules after that sample. The times are compared with
 * no margin: the host and the containers share one clock, and an error costs one more scrape or evaluation. The time
 * is the sum of the pauses; a wait that passes the limit stops the run.
 */
async function waitForService(scenario: Scenario, run: number, restartedAt: number, lab: Lab, options: Options): Promise<void> {
  const limit = options.quietLimitMs ?? QUIET_LIMIT_MS;
  let waited = 0;
  const pauseOr = async (missing: string): Promise<void> => {
    if (waited >= limit) {
      throw new Error(
        `scenario "${scenario.name}", run ${run}: the wait for the lab service after its restart passed its limit of ${limit} ms; Prometheus showed ${missing}`,
      );
    }
    const step = Math.min(options.intervalMs, limit - waited);
    await lab.pause(step);
    waited += step;
  };
  let upAt: number;
  for (;;) {
    const sample = await lab.serviceUp();
    if (sample !== undefined && sample.up && sample.time > restartedAt) {
      upAt = sample.time;
      break;
    }
    await pauseOr("no sample of the lab service up after its restart");
  }
  for (;;) {
    const evaluated = await lab.lastRuleEvaluation();
    if (evaluated !== undefined && evaluated > upAt) {
      return;
    }
    await pauseOr("no evaluation of the alert rules after the sample of the lab service up");
  }
}

/** Whether a message is of the run that started at `start`: its alert started at or after it, less the margin. */
function ofRun(message: RecordedMessage, start: number): boolean {
  const time = Date.parse(message.startTime);
  return !Number.isNaN(time) && time >= start - RUN_START_MARGIN_MS;
}

/**
 * Runs one scenario one time: gives its action and the messages of the record after its start whose alert started
 * in the run, and for a short fault the time when `end` was sent. Before the requests it waits until Prometheus has
 * seen the lab service up after its restart, and then for a quiet lab. Requests go on while the wait runs, so a
 * defect keeps showing. A short fault sends `start` one time, `requests` until `stopAfterMs` (at its own `intervalMs`
 * when it has one), `end` one time, and `after` until the wait ends; `end` is sent also after a knock, a short wait or
 * a failure.
 */
async function runScenario(
  scenario: Scenario,
  run: number,
  lab: Lab,
  options: Options,
): Promise<{ action: Action; messages: RecordedMessage[]; faultEndedAt?: number }> {
  const fault: { endedAt?: number } = {};
  const outcome = await sendScenario(scenario, run, lab, options, fault);
  return fault.endedAt === undefined ? outcome : { ...outcome, faultEndedAt: fault.endedAt };
}

/** Sends `end` one time and keeps the time after its last answer. */
async function endFault(scenario: Scenario, lab: Lab, fault: { endedAt?: number }): Promise<void> {
  for (const request of scenario.end ?? []) {
    await control(scenario, request, lab);
  }
  fault.endedAt = lab.now();
}

async function sendScenario(
  scenario: Scenario,
  run: number,
  lab: Lab,
  options: Options,
  fault: { endedAt?: number },
): Promise<{ action: Action; messages: RecordedMessage[] }> {
  await lab.restartService();
  await waitForService(scenario, run, Date.now(), lab, options);
  await waitForQuietLab(scenario, run, lab, options);
  const start = Date.now();
  const before = (await lab.readRecord()).length;
  let messages: RecordedMessage[] = [];
  const knocked = async (): Promise<boolean> => {
    messages = (await lab.readRecord()).slice(before).filter((message) => ofRun(message, start));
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
        await endFault(scenario, lab, fault);
      }
      const repeated = stopAfter !== undefined && waited >= stopAfter ? (scenario.after ?? []) : scenario.requests;
      for (const request of repeated) {
        await lab.send(request);
      }
      // A pause does not pass the stop, so the fault ends at its time. While the fault is on, its own interval holds.
      const toStop = !ended && stopAfter !== undefined ? stopAfter - waited : Infinity;
      const interval = !ended && scenario.intervalMs !== undefined ? scenario.intervalMs : options.intervalMs;
      const step = Math.min(interval, options.waitMs - waited, toStop);
      // A pause that reaches the stop follows the requests at once, with no read of the record before it, so `end`
      // comes right after the last bad requests and a scrape has almost no time to see them while the fault is on
      // (#186). A knock is then
      // seen at the next read; the guard sends `end` in each case.
      const endsFault = waited < options.waitMs && step === toStop;
      if (!endsFault) {
        if (await knocked()) {
          return { action: "knock", messages };
        }
        if (waited >= options.waitMs) {
          return { action: "no-knock", messages };
        }
      }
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
      guards.push(() => endFault(scenario, lab, fault));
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

/** The value of each run when all the runs have the same one, else `mixed`. */
function same<T extends string>(values: T[]): T | Mixed {
  const first = values[0];
  return first !== undefined && values.every((value) => value === first) ? first : "mixed";
}

/** The row of a scenario from its runs. With one run, each field of today has the value of that run. */
export function rowOf(scenario: Pick<Scenario, "name" | "answer">, runs: RunResult[]): ScenarioResult {
  const numbers = runs.flatMap((run) => run.modelNumbers);
  return {
    name: scenario.name,
    answer: scenario.answer,
    action: same(runs.map((run) => run.action)),
    right: runs.every((run) => run.right),
    decidedBy: same(runs.map((run) => run.decidedBy)),
    modelJudged: runs.every((run) => run.modelJudged),
    rules: runs.flatMap((run) => run.rules),
    runCount: runs.length,
    rightRuns: runs.filter((run) => run.right).length,
    runs,
    modelLowest: numbers.length === 0 ? null : Math.min(...numbers),
    modelHighest: numbers.length === 0 ? null : Math.max(...numbers),
  };
}

/** Runs each scenario the set number of times and gives the result. It changes no number: the counts come from the runs. */
export async function runScenarios(scenarios: Scenario[], lab: Lab, options: Options): Promise<Result> {
  const count = options.runs ?? 1;
  const rows: ScenarioResult[] = [];
  for (const scenario of scenarios) {
    const runs: RunResult[] = [];
    for (let run = 1; run <= count; run++) {
      const { action, messages, faultEndedAt } = await runScenario(scenario, run, lab, options);
      const right = (scenario.answer === "person") === (action === "knock");
      const decided = decide(action, messages);
      const modelNumbers = decided.rules.map(modelNumberOf).filter((n): n is number => n !== undefined);
      const result: RunResult = { action, right, ...decided, modelNumbers };
      if (scenario.state === "short-fault") {
        // So a reader sees that the fault ended before each alert of the run started (#186).
        if (faultEndedAt !== undefined) {
          result.faultEndedAt = new Date(faultEndedAt).toISOString();
        }
        result.alertStartTimes = [...new Set(messages.map((message) => message.startTime))];
      }
      runs.push(result);
    }
    rows.push(rowOf(scenario, runs));
  }
  const noPerson = rows.filter((r) => r.answer === "no-person");
  // The counts of the errors count each run.
  const runsWith = (answer: Answer, action: Action): number =>
    rows.filter((r) => r.answer === answer).reduce((sum, r) => sum + r.runs.filter((run) => run.action === action).length, 0);
  return {
    agent: options.agent ?? "none",
    note:
      options.agent === undefined
        ? "This run had no agent that investigates, so each event ended at the time limit."
        : `An agent (${options.agent}) investigated each alert of this run, so each event ended with the judgement of its result, or at the time limit when no result came.`,
    scenarios: rows,
    falsePositives: runsWith("no-person", "knock"),
    falseNegatives: runsWith("person", "no-knock"),
    noPersonScenarios: noPerson.length,
    noPersonModelJudged: noPerson.filter((r) => r.modelJudged).length,
    allRightScenarios: rows.filter((r) => r.rightRuns === r.runCount).length,
    runsPerScenario: count,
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
  print(`scenarios right in each of their runs: ${result.allRightScenarios} of ${result.scenarios.length}`);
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
  /** The address of Prometheus, for its API of alerts, of queries and of rules. */
  prometheusUrl: string;
  requestTimeoutMs: number;
}

/**
 * Reads the text of the record: one JSON object for each line. A line with no `level`, no `rule`, or no `startTime`
 * that is a time is an error of the record that names the line.
 */
export function readRecordText(text: string): RecordedMessage[] {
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
    if (typeof o.startTime !== "string" || Number.isNaN(Date.parse(o.startTime))) {
      throw new Error(`the record: line ${index + 1} holds no "startTime" that is a time`);
    }
    messages.push({ level: o.level, rule: o.rule, startTime: o.startTime });
  });
  return messages;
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
  /** Asks the API of Prometheus; an answer that is not JSON, or no answer, is not in its format. */
  const askPrometheus = async (path: string): Promise<{ data: unknown; wrong: string }> => {
    const address = `${settings.prometheusUrl}${path}`;
    const wrong = `Prometheus gave no answer in its format at ${address}`;
    try {
      const answer = await fetch(address, { signal: AbortSignal.timeout(settings.requestTimeoutMs) });
      return { data: await answer.json(), wrong };
    } catch {
      throw new Error(wrong);
    }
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
      return readRecordText(text);
    },
    async activeAlerts() {
      const { data, wrong } = await askPrometheus("/api/v1/alerts");
      const alerts = (data as { data?: { alerts?: unknown } } | null)?.data?.alerts;
      if (!Array.isArray(alerts)) {
        throw new Error(wrong);
      }
      return alerts
        .map((alert) => alert as { state?: unknown; labels?: { alertname?: unknown } } | null)
        .filter((alert) => alert?.state === "firing" || alert?.state === "pending")
        .map((alert) => (typeof alert?.labels?.alertname === "string" ? alert.labels.alertname : JSON.stringify(alert?.labels ?? {})));
    },
    async serviceUp() {
      // A range selector gives the samples with the times of their scrapes; an instant query of `up` would give the
      // time of the query.
      const { data, wrong } = await askPrometheus(`/api/v1/query?query=${encodeURIComponent(SERVICE_UP_QUERY)}`);
      const body = (data as { data?: { resultType?: unknown; result?: unknown } } | null)?.data;
      if (body?.resultType !== "matrix" || !Array.isArray(body.result)) {
        throw new Error(wrong);
      }
      let last: ServiceSample | undefined;
      for (const series of body.result as unknown[]) {
        const values = (series as { values?: unknown } | null)?.values;
        if (!Array.isArray(values)) {
          throw new Error(wrong);
        }
        for (const pair of values as unknown[]) {
          if (!Array.isArray(pair) || typeof pair[0] !== "number" || typeof pair[1] !== "string") {
            throw new Error(wrong);
          }
          const time = Math.round(pair[0] * 1000);
          if (last === undefined || time > last.time) {
            last = { time, up: pair[1] === "1" };
          }
        }
      }
      return last;
    },
    async lastRuleEvaluation() {
      const { data, wrong } = await askPrometheus("/api/v1/rules?type=alert");
      const groups = (data as { data?: { groups?: unknown } } | null)?.data?.groups;
      if (!Array.isArray(groups)) {
        throw new Error(wrong);
      }
      // The earliest group: each group was evaluated at or after it.
      let earliest: number | undefined;
      for (const group of groups as unknown[]) {
        const text = (group as { lastEvaluation?: unknown } | null)?.lastEvaluation;
        const time = typeof text === "string" ? Date.parse(text) : NaN;
        if (Number.isNaN(time)) {
          throw new Error(wrong);
        }
        earliest = earliest === undefined ? time : Math.min(earliest, time);
      }
      return earliest;
    },
    pause: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => Date.now(),
  };
}

/** The number of runs of each scenario: a whole number of 1 or more. */
function runsNumber(value: string): number {
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new Error(`runs (--runs or LAB_RUNS) must be a whole number of 1 or more, not "${value}"`);
  }
  return Number(value);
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
      runs: { type: "string" },
      "prometheus-url": { type: "string" },
      "quiet-limit-ms": { type: "string" },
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
    prometheusUrl: pick(values["prometheus-url"], "LAB_PROMETHEUS_URL", `http://127.0.0.1:${env.LAB_PROMETHEUS_PORT ?? "9090"}`),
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
  // Left out when not set, so the options of a run of today stay as they are; the command takes 1 and
  // QUIET_LIMIT_MS then.
  const runs = values.runs ?? env.LAB_RUNS;
  if (runs !== undefined) {
    options.runs = runsNumber(runs);
  }
  const quietLimit = values["quiet-limit-ms"] ?? env.LAB_QUIET_LIMIT_MS;
  if (quietLimit !== undefined) {
    options.quietLimitMs = number(quietLimit, "quiet-limit-ms");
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
