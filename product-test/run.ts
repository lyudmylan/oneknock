// The test of the product: it starts oneknock as a process for each scenario, sends the events of the
// scenario to its HTTP endpoint, and compares the messages that the recording channel wrote with the
// known answer. Run it with `node product-test/run.ts`.

import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { readMessages } from "../src/channel/recording.ts";
import type { Message } from "../src/core/channel.ts";
import { PostgresJudgementRecord } from "../src/store/judgement-record.ts";
import { PostgresRejectionRecord } from "../src/store/rejection-record.ts";
import { connectPostgres } from "../src/store/postgres.ts";

/**
 * A step of a scenario: a call to an address with a body, a wait in milliseconds, or a restart, which stops
 * the process and starts it again with the same settings and the same database.
 */
export type Step = { path: string; body: unknown } | { waitMs: number } | { restart: true };

/** A PostgreSQL that the runner started for one scenario. */
export interface StartedDatabase {
  /** The address for the setting `ONEKNOCK_DATABASE_URL`. */
  url: string;
  /** Removes the database. It must not fail when the database is gone. */
  stop(): Promise<void>;
}

/** Starts a PostgreSQL for a scenario that needs one. */
export interface DatabaseProvider {
  start(): Promise<StartedDatabase>;
}

/** The default provider: a container with Docker, which the runner removes with its volume at the end of the scenario. */
export const dockerDatabase: DatabaseProvider = {
  async start(): Promise<StartedDatabase> {
    const name = `oneknock-product-test-${String(process.pid)}-${randomBytes(4).toString("hex")}`;
    // The password is made for each container at run time: no password stands in a file.
    const password = randomBytes(18).toString("hex");
    const docker = (...args: string[]): Promise<string> =>
      new Promise((resolve, reject) => {
        execFile("docker", args, (error, stdout, stderr) => {
          if (error === null) resolve(stdout);
          else reject(new Error(`docker ${args[0] ?? ""} failed: ${stderr.trim() || error.message}`));
        });
      });
    // The image makes a volume without a name for its data: each removal names the container of this scenario
    // and takes its volume with it (`--volumes`), also after a failed `docker run`, which can leave a container.
    // Nothing else is removed.
    const stop = async (): Promise<void> => {
      await docker("rm", "-f", "--volumes", name).catch(() => {});
    };
    try {
      await docker("run", "-d", "--rm", "--name", name, "-e", `POSTGRES_PASSWORD=${password}`, "-p", "127.0.0.1::5432", "postgres:16");
      const port = /:(\d+)\s*$/m.exec(await docker("port", name, "5432/tcp"))?.[1];
      if (port === undefined) {
        throw new Error("docker gave no port for the database");
      }
      // The image starts a first server on a socket only, and then the real one: ask over TCP.
      for (let tries = 0; ; tries++) {
        try {
          await docker("exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres");
          break;
        } catch (error) {
          if (tries >= 60) throw error;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      return { url: `postgres://postgres:${password}@127.0.0.1:${port}/postgres`, stop };
    } catch (error) {
      await stop();
      throw error;
    }
  },
};

/** A scenario is data: its name, the events to send or the steps to do (one of the two), and the known answer. */
export interface Scenario {
  name: string;
  events?: unknown[];
  /** The calls and the waits, done in the order of the list. Each call must get the answer 200. */
  steps?: Step[];
  messages: Message[];
  /** Names and values that the runner adds to the environment of the process of this scenario. */
  settings?: Record<string, string>;
  /** The configuration file of this scenario, as data. The runner writes it as JSON and names it in `ONEKNOCK_CONFIG_FILE`. */
  configuration?: unknown;
  /** The runner waits this number of milliseconds after the last event, and then it reads the messages. */
  waitMs?: number;
  /** The address of the calls of this scenario. Without it the address is `/events`. */
  path?: string;
  /** The text to send as the token in place of the token of the runner, or null to send no token. */
  token?: string | null;
  /** The scenario needs PostgreSQL: the runner starts one, names it in `ONEKNOCK_DATABASE_URL`, and removes it at the end. */
  database?: boolean;
  /**
   * The known answer for the rows of the record of judgements, in the order of their writing; the scenario must
   * need the database. Each row names only the values to compare, so the time of a row stays out; the number of
   * rows must be the same. Without it the runner reads no row.
   */
  rows?: Array<Record<string, unknown>>;
  /** The known answer for the rows of the rejected calls, compared as `rows` are; the scenario must need the database. */
  rejectedCalls?: Array<Record<string, unknown>>;
}

/** The result of one scenario. */
export interface ScenarioResult {
  file: string;
  name: string;
  passed: boolean;
  /** Why the scenario failed. */
  reason?: string;
  expected: Message[];
  actual: Message[];
  /** The known answer for the rows and the rows of the record, for a scenario that names rows. */
  expectedRows?: Array<Record<string, unknown>>;
  actualRows?: Array<Record<string, unknown>>;
  expectedRejectedCalls?: Array<Record<string, unknown>>;
  actualRejectedCalls?: Array<Record<string, unknown>>;
}

export interface RunOptions {
  /** The folder with the scenario files. */
  scenariosDir: string;
  /** The command that starts oneknock: the program and its arguments. */
  command: string[];
  /** The folder where the command runs. */
  cwd: string;
  /** How long to wait for the address, in milliseconds. */
  addressTimeoutMs: number;
  /** Starts the PostgreSQL of a scenario that needs one. Without it the runner uses a container with Docker. */
  database?: DatabaseProvider;
}

/** The defaults: the scenarios of this folder, and `node src/main.ts` with a time limit of 10 seconds. */
export const defaultOptions: RunOptions = {
  scenariosDir: join(import.meta.dirname, "scenarios"),
  command: ["node", "src/main.ts"],
  cwd: join(import.meta.dirname, ".."),
  addressTimeoutMs: 10_000,
};

const STOP_GRACE_MS = 3000;

function hasEnded(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

/** Stops the process with SIGTERM, and with SIGKILL when it does not end in time. Returns its exit code. */
async function stopProcess(child: ChildProcess): Promise<number | null> {
  if (hasEnded(child)) {
    return child.exitCode;
  }
  const exited = new Promise<number | null>((resolve) => child.once("exit", (code) => resolve(code)));
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), STOP_GRACE_MS);
  try {
    return await exited;
  } finally {
    clearTimeout(timer);
  }
}

function readAddress(child: ChildProcess, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => finish(new Error("no address")), timeoutMs);
    function finish(error: Error | undefined, address?: string): void {
      clearTimeout(timer);
      child.stdout?.off("data", onData);
      child.off("error", onError);
      child.off("exit", onExit);
      if (error !== undefined) {
        reject(error);
      } else {
        resolve(address as string);
      }
    }
    function onData(chunk: Buffer): void {
      output += chunk.toString();
      // Only a complete line counts: the text after the last line break may be a part of an address.
      const complete = output.slice(0, output.lastIndexOf("\n") + 1);
      const found = /(http:\/\/\S+)\s*$/m.exec(complete);
      if (found?.[1] !== undefined) {
        finish(undefined, found[1]);
      }
    }
    function onError(error: Error): void {
      finish(new Error(`no address: the process did not start: ${error.message}`));
    }
    function onExit(): void {
      finish(new Error(`no address: the process ended early: ${output.trim()}`));
    }
    child.stdout?.on("data", onData);
    child.on("error", onError);
    child.on("exit", onExit);
  });
}

/** Reads the rows of the record of judgements from the database of a scenario. */
async function readRows(url: string): Promise<Array<Record<string, unknown>>> {
  const pool = await connectPostgres(url);
  try {
    // The rows go through JSON, so a time is text and the runner compares plain data.
    return JSON.parse(JSON.stringify(await new PostgresJudgementRecord(pool).rows())) as Array<Record<string, unknown>>;
  } finally {
    await pool.end().catch(() => {});
  }
}

/** Reads the rows of the rejected calls from the database of a scenario. */
async function readRejectedCalls(url: string): Promise<Array<Record<string, unknown>>> {
  const pool = await connectPostgres(url);
  try {
    const rows = await new PostgresRejectionRecord(pool).rejectedCalls();
    return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
  } finally {
    await pool.end().catch(() => {});
  }
}

/** The rows have the same number, and each known row holds the values of the row of the record at its place. */
export function rowsMatch(expected: Array<Record<string, unknown>>, actual: Array<Record<string, unknown>>): boolean {
  return (
    expected.length === actual.length &&
    expected.every((row, index) =>
      Object.entries(row).every(([name, value]) => isDeepStrictEqual(actual[index]?.[name], value)),
    )
  );
}

async function runScenario(file: string, scenario: Scenario, options: RunOptions): Promise<ScenarioResult> {
  const result: ScenarioResult = {
    file,
    name: scenario.name,
    passed: false,
    expected: scenario.messages,
    actual: [],
  };
  if (scenario.rows !== undefined) {
    result.expectedRows = scenario.rows;
    if (scenario.database !== true) {
      result.reason = "a scenario that names rows must need the database";
      return result;
    }
  }
  if (scenario.rejectedCalls !== undefined) {
    result.expectedRejectedCalls = scenario.rejectedCalls;
    if (scenario.database !== true) {
      result.reason = "a scenario that names rows must need the database";
      return result;
    }
  }
  if ((scenario.events === undefined) === (scenario.steps === undefined)) {
    result.reason = "a scenario must hold events or steps, and not both";
    return result;
  }
  if (Object.hasOwn(scenario, "token") && scenario.token !== null && typeof scenario.token !== "string") {
    result.reason = "the value token must be text or null";
    return result;
  }
  const folder = await mkdtemp(join(tmpdir(), "oneknock-product-test-"));
  const recordFile = join(folder, "messages.jsonl");
  // The token is made for each scenario at run time: no token stands in a file.
  const runnerToken = randomBytes(24).toString("hex");
  const hasToken = Object.hasOwn(scenario, "token");
  const sentToken = hasToken ? scenario.token : runnerToken;
  const expectedStatus = hasToken ? 401 : 200;
  const configEnv: Record<string, string> = {};
  if (Object.hasOwn(scenario, "configuration")) {
    const configFile = join(folder, "configuration.json");
    await writeFile(configFile, JSON.stringify(scenario.configuration), "utf8");
    configEnv["ONEKNOCK_CONFIG_FILE"] = configFile;
  }
  const [program, ...args] = options.command;
  let database: StartedDatabase | undefined;
  let child: ChildProcess | undefined;
  const launch = (): ChildProcess => {
    const started = spawn(program as string, args, {
      cwd: options.cwd,
      env: { ...process.env, ...scenario.settings, ...configEnv, ...(database === undefined ? {} : { ONEKNOCK_DATABASE_URL: database.url }),
        ONEKNOCK_RECORD_FILE: recordFile,
        ONEKNOCK_PORT: "0",
        ONEKNOCK_TOKENS: runnerToken,
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    // A spawn error reaches readAddress; this listener keeps a later one from going unhandled.
    started.on("error", () => {});
    return started;
  };
  let code: number | null | undefined;
  try {
    if (scenario.database === true) {
      database = await (options.database ?? dockerDatabase).start();
    }
    child = launch();
    let address = await readAddress(child, options.addressTimeoutMs);
    const steps: Step[] =
      scenario.steps ?? (scenario.events ?? []).map((body) => ({ path: scenario.path ?? "/events", body }));
    for (const step of steps) {
      if ("waitMs" in step) {
        await new Promise((resolve) => setTimeout(resolve, step.waitMs));
        continue;
      }
      if ("restart" in step) {
        const stopped = await stopProcess(child);
        if (stopped !== 0) {
          result.reason = `oneknock ended with the exit code ${String(stopped)}, not 0, at a restart`;
          return result;
        }
        child = launch();
        address = await readAddress(child, options.addressTimeoutMs);
        continue;
      }
      const headers: Record<string, string> = {};
      if (sentToken !== null && sentToken !== undefined) {
        headers["authorization"] = `Bearer ${sentToken}`;
      }
      const response = await fetch(`${address}${step.path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(step.body),
      });
      await response.arrayBuffer();
      if (response.status !== expectedStatus) {
        result.reason = `a call to ${step.path} got the answer ${response.status}, not ${expectedStatus}`;
        return result;
      }
    }
    if (scenario.waitMs !== undefined && scenario.waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, scenario.waitMs));
    }
    result.actual = await readMessages(recordFile);
    if (scenario.rows !== undefined && database !== undefined) {
      result.actualRows = await readRows(database.url);
    }
    if (scenario.rejectedCalls !== undefined && database !== undefined) {
      result.actualRejectedCalls = await readRejectedCalls(database.url);
    }
    code = await stopProcess(child);
    if (code !== 0) {
      result.reason = `oneknock ended with the exit code ${String(code)}, not 0`;
      return result;
    }
    if (!isDeepStrictEqual(result.actual, scenario.messages)) {
      result.reason = "the messages differ from the known answer";
      return result;
    }
    if (scenario.rows !== undefined && !rowsMatch(scenario.rows, result.actualRows ?? [])) {
      result.reason = "the rows of the record differ from the known answer";
      return result;
    }
    if (scenario.rejectedCalls !== undefined && !rowsMatch(scenario.rejectedCalls, result.actualRejectedCalls ?? [])) {
      result.reason = "the rows of the rejected calls differ from the known answer";
      return result;
    }
    result.passed = true;
    return result;
  } catch (error) {
    result.reason = error instanceof Error ? error.message : String(error);
    return result;
  } finally {
    if (code === undefined && child !== undefined) {
      await stopProcess(child);
    }
    // The database goes away also after a failure.
    await database?.stop().catch(() => {});
    await rm(folder, { recursive: true, force: true });
  }
}

/** Runs each scenario of the folder, in the order of the file names, each with its own process. */
export async function runScenarios(options: RunOptions): Promise<ScenarioResult[]> {
  const files = (await readdir(options.scenariosDir)).filter((name) => name.endsWith(".json")).sort();
  const results: ScenarioResult[] = [];
  for (const file of files) {
    let scenario: Scenario;
    try {
      scenario = JSON.parse(await readFile(join(options.scenariosDir, file), "utf8")) as Scenario;
    } catch (error) {
      throw new Error(`the scenario file ${file} is not valid: ${error instanceof Error ? error.message : String(error)}`);
    }
    results.push(await runScenario(file, scenario, options));
  }
  return results;
}

/** Writes one line for each scenario, and the known answer and the messages for a failed one. Returns the exit code. */
export function report(results: ScenarioResult[], write: (line: string) => void = console.log): number {
  if (results.length === 0) {
    write("failed: the folder holds no scenario");
    return 1;
  }
  for (const result of results) {
    if (result.passed) {
      write(`${result.name}: passed`);
    } else {
      write(`${result.name}: failed: ${result.reason ?? "unknown reason"}`);
      write(`  known answer: ${JSON.stringify(result.expected)}`);
      write(`  messages: ${JSON.stringify(result.actual)}`);
      if (result.expectedRows !== undefined) {
        write(`  known rows: ${JSON.stringify(result.expectedRows)}`);
        write(`  rows: ${JSON.stringify(result.actualRows ?? [])}`);
      }
      if (result.expectedRejectedCalls !== undefined) {
        write(`  known rejected calls: ${JSON.stringify(result.expectedRejectedCalls)}`);
        write(`  rejected calls: ${JSON.stringify(result.actualRejectedCalls ?? [])}`);
      }
    }
  }
  return results.every((result) => result.passed) ? 0 : 1;
}

/** Runs the scenarios and writes the report. An error outside a scenario gives one line. Returns the exit code. */
export async function runCommand(
  options: RunOptions,
  write: (line: string) => void = console.log,
): Promise<number> {
  try {
    return report(await runScenarios(options), write);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    write(`failed: ${text.replace(/\s*\n\s*/g, " ")}`);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await runCommand(defaultOptions);
}
