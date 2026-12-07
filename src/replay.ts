// The command of the replay: `node src/replay.ts`. It reads the rows of the record of one team, applies the rules
// and the threshold of the configuration of today to each, and prints the action of then and the action of now.
// It calls no model, sends no message and changes no row: the database opens for reading only, and no channel is
// built. It does not start the server.

import { readConfiguration, type Configuration } from "./configuration.ts";
import { countOutcomes, replay, type ReplayOutcome, type ReplayToday } from "./core/replay.ts";
import { PostgresJudgementRecord, type StoredRow } from "./store/judgement-record.ts";
import { connectPostgresReadOnly } from "./store/postgres.ts";

/** What the command reads: the rows of one team, in the order of the record. */
export interface ReplayReader {
  rowsInRange(from: Date, to: Date): Promise<StoredRow[]>;
  rowsOfEvent(identity: string, startTime: string): Promise<StoredRow[]>;
}

export const USAGE = [
  "usage: node src/replay.ts --identity <identity> --start-time <start time>",
  "       node src/replay.ts --from <time> --to <time>",
  "A time is ISO 8601, such as 2026-11-20T08:00:00Z. The range holds each judgement from the first time (included)",
  "to the second time (not included). ONEKNOCK_DATABASE_URL names the database; ONEKNOCK_CONFIG_FILE names the",
  "configuration of today, and without it the default file is used.",
].join("\n");

type Selection =
  | { kind: "event"; identity: string; startTime: string }
  | { kind: "range"; from: Date; to: Date };

/** Reads the arguments. Gives the selection, or the text of the fault. */
export function readArguments(args: readonly string[]): Selection | string {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index];
    const value = args[index + 1];
    if (name === undefined || !["--identity", "--start-time", "--from", "--to"].includes(name) || value === undefined || values.has(name)) {
      return `the arguments are wrong near ${name === undefined ? "the end" : name}`;
    }
    values.set(name, value);
  }
  const identity = values.get("--identity");
  const startTime = values.get("--start-time");
  const from = values.get("--from");
  const to = values.get("--to");
  if (identity !== undefined || startTime !== undefined) {
    if (identity === undefined || startTime === undefined || from !== undefined || to !== undefined) {
      return "name one judgement with --identity and --start-time together, or a range with --from and --to";
    }
    return { kind: "event", identity, startTime };
  }
  if (from === undefined || to === undefined) {
    return "name one judgement with --identity and --start-time together, or a range with --from and --to";
  }
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "--from and --to must be times such as 2026-11-20T08:00:00Z";
  }
  return { kind: "range", from: start, to: end };
}

function describe(outcome: ReplayOutcome): string[] {
  const then = `  then: ${outcome.then.action} (${outcome.then.rule})`;
  if (outcome.verdict === "needs a new call") {
    return [then, `  now: none; this judgement needs a new call, which is an evaluation (${outcome.reason})`, "  result: needs a new call"];
  }
  return [then, `  now: ${outcome.now.action} (${outcome.now.rule})`, `  result: ${outcome.verdict}`];
}

/**
 * Runs the replay and gives each line to `out`. Returns the exit code: 0 when it replayed, 1 when no row matches or
 * a read failed, 2 when the arguments are wrong. The configuration of today comes as values; no model is called.
 */
export async function runReplay(
  args: readonly string[],
  reader: ReplayReader,
  today: ReplayToday,
  out: (line: string) => void,
): Promise<number> {
  const selection = readArguments(args);
  if (typeof selection === "string") {
    out(selection);
    out(USAGE);
    return 2;
  }
  const rows =
    selection.kind === "event"
      ? await reader.rowsOfEvent(selection.identity, selection.startTime)
      : await reader.rowsInRange(selection.from, selection.to);
  if (rows.length === 0) {
    out("no judgement matches");
    return 1;
  }
  const outcomes: ReplayOutcome[] = [];
  for (const row of rows) {
    const outcome = replay(row, today);
    outcomes.push(outcome);
    out(`${row.identity} ${row.startTime} ${row.moment} at ${row.at.toISOString()}`);
    for (const line of describe(outcome)) {
      out(line);
    }
  }
  const counts = countOutcomes(outcomes);
  out(`kept: ${counts.kept}, changed: ${counts.changed}, needs a new call: ${counts.needsNewCall}`);
  return 0;
}

/** The rules and the model of the configuration of today, as values. The model itself stays out. */
export function todayOf(configuration: Configuration): ReplayToday {
  const model = configuration.model;
  return {
    rules: configuration.rules,
    model:
      model === undefined
        ? null
        : { description: model.description ?? null, instruction: model.instruction, threshold: model.threshold },
  };
}

/** The command with the environment of the process. */
export async function main(args: readonly string[], env: Record<string, string | undefined>): Promise<number> {
  const url = env["ONEKNOCK_DATABASE_URL"];
  if (url === undefined || url === "") {
    console.error("ONEKNOCK_DATABASE_URL is not set: it holds the address of the database with the record");
    return 2;
  }
  const file = env["ONEKNOCK_CONFIG_FILE"];
  let today: ReplayToday;
  try {
    today = todayOf(readConfiguration(file === undefined || file === "" ? undefined : file));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  let pool;
  try {
    pool = await connectPostgresReadOnly(url);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  try {
    return await runReplay(args, new PostgresJudgementRecord(pool), today, (line) => console.log(line));
  } catch {
    console.error("the record could not be read");
    return 1;
  } finally {
    await pool.end().catch(() => {});
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
