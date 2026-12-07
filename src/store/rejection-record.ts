// The record of rejected calls, calls that name an unknown event, late results and tries of a push, in memory and on
// PostgreSQL. They sit outside the core; this file and the other files of this folder are the only code that
// imports `pg`.

import type {
  LateResultRow,
  PushTryRow,
  RejectedCallRow,
  RejectionRecord,
  UnknownEventCallRow,
} from "../core/rejection-record.ts";
import { FIRST_TEAM, type Pool } from "./postgres.ts";

/** A stored row of a rejected call: it holds no team, and says so with `team: null`. */
export type StoredRejectedCall = RejectedCallRow & { team: null };
/** A stored row of the other three cases: the row and its team. */
export type StoredUnknownEventCall = UnknownEventCallRow & { team: string };
export type StoredLateResult = LateResultRow & { team: string };
export type StoredPushTry = PushTryRow & { team: string };

/** The rows of the team in the order of their writing, by case. */
export interface TeamRows {
  unknownEventCalls: StoredUnknownEventCall[];
  lateResults: StoredLateResult[];
  pushTries: StoredPushTry[];
}

/** Holds the rows in lists; they do not survive a restart. It is for the tests and for a process with no database. */
export class MemoryRejectionRecord implements RejectionRecord {
  private readonly rejected: StoredRejectedCall[] = [];
  private readonly unknown: StoredUnknownEventCall[] = [];
  private readonly late: StoredLateResult[] = [];
  private readonly tries: StoredPushTry[] = [];
  private readonly team: string;

  constructor(team: string = FIRST_TEAM) {
    this.team = team;
  }

  async rejectedCall(row: RejectedCallRow): Promise<void> {
    this.rejected.push({ ...structuredClone(row), team: null });
  }

  async unknownEventCall(row: UnknownEventCallRow): Promise<void> {
    this.unknown.push({ ...structuredClone(row), team: this.team });
  }

  async lateResult(row: LateResultRow): Promise<void> {
    this.late.push({ ...structuredClone(row), team: this.team });
  }

  async pushTry(row: PushTryRow): Promise<void> {
    this.tries.push({ ...structuredClone(row), team: this.team });
  }

  /** The rejected calls, which belong to no team, in the order of their writing. */
  async rejectedCalls(): Promise<StoredRejectedCall[]> {
    return structuredClone(this.rejected);
  }

  /** The rows of the team in the order of their writing. */
  async rows(): Promise<TeamRows> {
    return structuredClone({ unknownEventCalls: this.unknown, lateResults: this.late, pushTries: this.tries });
  }
}

/** Keeps the rows in PostgreSQL. Each row, except a rejected call, holds its team and each read names it. */
export class PostgresRejectionRecord implements RejectionRecord {
  private readonly pool: Pool;
  private readonly team: string;

  constructor(pool: Pool, team: string = FIRST_TEAM) {
    this.pool = pool;
    this.team = team;
  }

  async rejectedCall(row: RejectedCallRow): Promise<void> {
    await this.pool.query("INSERT INTO rejected_calls (at, method, path, reason) VALUES ($1, $2, $3, $4)", [
      row.at,
      row.method,
      row.path,
      row.reason,
    ]);
  }

  async unknownEventCall(row: UnknownEventCallRow): Promise<void> {
    await this.pool.query(
      "INSERT INTO unknown_event_calls (team, at, identity, start_time, kind) VALUES ($1, $2, $3, $4, $5)",
      [this.team, row.at, row.identity, row.startTime, row.kind],
    );
  }

  async lateResult(row: LateResultRow): Promise<void> {
    await this.pool.query(
      "INSERT INTO late_results (team, at, identity, start_time, text, reason) VALUES ($1, $2, $3, $4, $5, $6)",
      [this.team, row.at, row.identity, row.startTime, row.text, row.reason],
    );
  }

  async pushTry(row: PushTryRow): Promise<void> {
    await this.pool.query(
      `INSERT INTO push_tries (team, at, level, identity, start_time, text, steps, attempt, answer)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        this.team,
        row.at,
        row.message.level,
        row.message.identity,
        row.message.startTime,
        row.message.text,
        // A JSON value goes to the driver as text: an array would become an array of PostgreSQL otherwise.
        row.message.steps === null ? null : JSON.stringify(row.message.steps),
        row.attempt,
        row.answer,
      ],
    );
  }

  /** The rejected calls, which belong to no team, in the order of their writing. */
  async rejectedCalls(): Promise<StoredRejectedCall[]> {
    const result = await this.pool.query<{ at: Date; method: string; path: string; reason: string }>(
      "SELECT at, method, path, reason FROM rejected_calls ORDER BY seq",
    );
    return result.rows.map((row) => ({ team: null, at: row.at, method: row.method, path: row.path, reason: row.reason }));
  }

  /** The rows of the team in the order of their writing. */
  async rows(): Promise<TeamRows> {
    const unknown = await this.pool.query<{ team: string; at: Date; identity: string; start_time: string; kind: "step" | "result" }>(
      "SELECT team, at, identity, start_time, kind FROM unknown_event_calls WHERE team = $1 ORDER BY seq",
      [this.team],
    );
    const late = await this.pool.query<{ team: string; at: Date; identity: string; start_time: string; text: string; reason: string }>(
      "SELECT team, at, identity, start_time, text, reason FROM late_results WHERE team = $1 ORDER BY seq",
      [this.team],
    );
    const tries = await this.pool.query<{
      team: string;
      at: Date;
      level: "knock" | "quiet message";
      identity: string;
      start_time: string;
      text: string | null;
      steps: PushTryRow["message"]["steps"];
      attempt: number;
      answer: "accepted" | "failed";
    }>(
      "SELECT team, at, level, identity, start_time, text, steps, attempt, answer FROM push_tries WHERE team = $1 ORDER BY seq",
      [this.team],
    );
    return {
      unknownEventCalls: unknown.rows.map((row) => ({
        team: row.team,
        at: row.at,
        identity: row.identity,
        startTime: row.start_time,
        kind: row.kind,
      })),
      lateResults: late.rows.map((row) => ({
        team: row.team,
        at: row.at,
        identity: row.identity,
        startTime: row.start_time,
        text: row.text,
        reason: row.reason,
      })),
      pushTries: tries.rows.map((row) => ({
        team: row.team,
        at: row.at,
        message: {
          level: row.level,
          identity: row.identity,
          startTime: row.start_time,
          text: row.text,
          steps: row.steps,
        },
        attempt: row.attempt,
        answer: row.answer,
      })),
    };
  }
}
