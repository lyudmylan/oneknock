// The store of events and the store of sessions on PostgreSQL. They sit outside the core; only the files of
// this folder import the package `pg`.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import pg from "pg";

import type { EventStore, StateBeforeResult, StepRecord, WaitingEvent } from "../core/event-store.ts";
import type { SessionMatch, SessionStore } from "./session.ts";

/** The name of the one team of the first version. Each row holds it and each read names it. */
export const FIRST_TEAM = "first";

const MIGRATIONS_FOLDER = join(import.meta.dirname, "migrations");
// The key of the advisory lock around the run of the migrations.
const MIGRATION_LOCK = 6_035_001;

// The wait for a connection: a host that does not answer must not hold the start for good.
const CONNECT_TIMEOUT_MS = 10_000;
// The wait for the lock of the migrations has the same limit: a process that holds the lock must not hold the
// start for good. A wait over it fails with the code 55P03 of PostgreSQL.
const MIGRATION_LOCK_TIMEOUT_MS = CONNECT_TIMEOUT_MS;

/** A pool of connections to the database. */
export type Pool = pg.Pool;

/**
 * Opens a pool, checks that the database answers, and makes its tables. An error holds no part of the
 * address: not the password, not the host.
 */
export async function connectPostgres(
  url: string,
  folder: string = MIGRATIONS_FOLDER,
  connectTimeoutMs: number = CONNECT_TIMEOUT_MS,
): Promise<Pool> {
  let pool: pg.Pool | undefined;
  try {
    pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: connectTimeoutMs });
    // An error of an idle connection must not end the process; the next query shows the fault.
    pool.on("error", () => {});
    await migrate(pool, folder);
    return pool;
  } catch (error) {
    await pool?.end().catch(() => {});
    const code = typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : "";
    throw new Error(
      `ONEKNOCK_DATABASE_URL: the database is not reachable or its tables cannot be made${code === "" ? "" : ` (${code})`}`,
    );
  }
}

/**
 * Opens a pool for reading only: it makes no table and runs no migration, and each of its transactions is read
 * only, so an insert or an update fails in the database itself. An error holds no part of the address.
 */
export async function connectPostgresReadOnly(url: string, connectTimeoutMs: number = CONNECT_TIMEOUT_MS): Promise<Pool> {
  let pool: pg.Pool | undefined;
  try {
    pool = new pg.Pool({
      connectionString: url,
      max: 2,
      connectionTimeoutMillis: connectTimeoutMs,
    });
    pool.on("error", () => {});
    // Each connection is read only. A session setting, not a startup parameter, so a pooler accepts it.
    pool.on("connect", (client) => {
      client.query("SET default_transaction_read_only = on").catch(() => {});
    });
    // The first query queues behind the `SET` of its connection. If the setting did not apply, fail the start.
    const shown = await pool.query<{ default_transaction_read_only: string }>("SHOW default_transaction_read_only");
    if (shown.rows[0]?.default_transaction_read_only !== "on") throw new Error("the connection is not read only");
    return pool;
  } catch (error) {
    await pool?.end().catch(() => {});
    const code = typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : "";
    throw new Error(`ONEKNOCK_DATABASE_URL: the database is not reachable${code === "" ? "" : ` (${code})`}`);
  }
}

/**
 * Runs the SQL files of the folder in the order of their names, each one once. Two processes at one time are safe.
 * The wait for the lock ends at `lockTimeoutMs` with the code 55P03 of PostgreSQL.
 */
export async function migrate(
  pool: Pool,
  folder: string = MIGRATIONS_FOLDER,
  lockTimeoutMs: number = MIGRATION_LOCK_TIMEOUT_MS,
): Promise<void> {
  const files = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
  // A whole number of milliseconds, at least 1: the value 0 would turn the limit off.
  const limit = Math.max(1, Math.floor(lockTimeoutMs));
  const client = await pool.connect();
  let broken: unknown;
  try {
    // `SET` takes no parameter; the value is a number that this function made.
    await client.query(`SET lock_timeout = ${limit}`);
    try {
      await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK]);
    } finally {
      // The limit is for the wait of the lock only: the migrations and each later query of the pool run without it.
      try {
        await client.query("RESET lock_timeout");
      } catch (error) {
        broken = error;
      }
    }
    if (broken !== undefined) throw broken;
    try {
      await client.query(
        "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, ran_at timestamptz NOT NULL DEFAULT now())",
      );
      const done = new Set(
        (await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((row) => row.name),
      );
      for (const file of files) {
        if (done.has(file)) continue;
        const sql = await readFile(join(folder, file), "utf8");
        await client.query("BEGIN");
        try {
          await client.query(sql);
          await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK]);
    }
  } finally {
    // A connection whose reset failed leaves the pool, so no later query gets its limit.
    client.release(broken instanceof Error ? broken : undefined);
  }
}

/** Keeps the events and their steps in PostgreSQL. */
export class PostgresEventStore implements EventStore {
  private readonly pool: Pool;
  private readonly team: string;

  constructor(pool: Pool, team: string = FIRST_TEAM) {
    this.pool = pool;
    this.team = team;
  }

  async open(identity: string, startTime: string, arrivedAt: Date): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO events (team, identity, start_time, state, arrived_at) VALUES ($1, $2, $3, 'open', $4)
       ON CONFLICT DO NOTHING`,
      [this.team, identity, startTime, arrivedAt],
    );
    return result.rowCount === 1;
  }

  async close(identity: string, startTime: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO events (team, identity, start_time, state) VALUES ($1, $2, $3, 'closed')
       ON CONFLICT (team, identity, start_time) DO UPDATE SET state = 'closed'`,
      [this.team, identity, startTime],
    );
  }

  async forget(identity: string, startTime: string): Promise<void> {
    await this.pool.query("DELETE FROM events WHERE team = $1 AND identity = $2 AND start_time = $3", [
      this.team,
      identity,
      startTime,
    ]);
  }

  async markKnocked(identity: string, startTime: string): Promise<boolean> {
    // One statement: of two calls at the same moment, only one sees a row that still waits.
    const result = await this.pool.query(
      `UPDATE events SET knocked = true
       WHERE team = $1 AND identity = $2 AND start_time = $3 AND state = 'open' AND NOT knocked AND NOT has_result`,
      [this.team, identity, startTime],
    );
    return result.rowCount === 1;
  }

  async unmarkKnocked(identity: string, startTime: string): Promise<void> {
    await this.pool.query(
      "UPDATE events SET knocked = false WHERE team = $1 AND identity = $2 AND start_time = $3 AND state = 'open'",
      [this.team, identity, startTime],
    );
  }

  async markResult(identity: string, startTime: string): Promise<StateBeforeResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      try {
        // The lock of the row makes a second call wait, so it sees the result of the first.
        const found = await client.query<{ state: string; knocked: boolean; has_result: boolean }>(
          "SELECT state, knocked, has_result FROM events WHERE team = $1 AND identity = $2 AND start_time = $3 FOR UPDATE",
          [this.team, identity, startTime],
        );
        const row = found.rows[0];
        let before: StateBeforeResult;
        if (row === undefined) {
          before = "unknown";
        } else if (row.has_result) {
          before = "has result";
        } else {
          await client.query(
            "UPDATE events SET has_result = true WHERE team = $1 AND identity = $2 AND start_time = $3",
            [this.team, identity, startTime],
          );
          before = row.state === "closed" ? "closed" : row.knocked ? "knocked" : "waiting";
        }
        await client.query("COMMIT");
        return before;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    } finally {
      client.release();
    }
  }

  async unmarkResult(identity: string, startTime: string): Promise<void> {
    await this.pool.query(
      "UPDATE events SET has_result = false WHERE team = $1 AND identity = $2 AND start_time = $3",
      [this.team, identity, startTime],
    );
  }

  async addStep(identity: string, startTime: string, step: StepRecord): Promise<boolean> {
    try {
      const result = await this.pool.query(
        `INSERT INTO steps (team, identity, start_time, call, output)
         SELECT team, identity, start_time, $4, $5 FROM events WHERE team = $1 AND identity = $2 AND start_time = $3`,
        [this.team, identity, startTime, step.call, step.output],
      );
      return result.rowCount === 1;
    } catch (error) {
      // The foreign key: a concurrent `forget` removed the event between the read and the write.
      if ((error as { code?: unknown }).code === "23503") return false;
      throw error;
    }
  }

  async steps(identity: string, startTime: string): Promise<StepRecord[]> {
    const result = await this.pool.query<StepRecord>(
      "SELECT call, output FROM steps WHERE team = $1 AND identity = $2 AND start_time = $3 ORDER BY seq",
      [this.team, identity, startTime],
    );
    return result.rows.map((row) => ({ call: row.call, output: row.output }));
  }

  async openEvents(): Promise<WaitingEvent[]> {
    const result = await this.pool.query<{ identity: string; start_time: string }>(
      "SELECT identity, start_time FROM events WHERE team = $1 AND state = 'open' ORDER BY seq",
      [this.team],
    );
    return result.rows.map((row) => ({ identity: row.identity, startTime: row.start_time }));
  }

  async waitingSince(time: Date): Promise<WaitingEvent[]> {
    const result = await this.pool.query<{ identity: string; start_time: string }>(
      `SELECT identity, start_time FROM events
       WHERE team = $1 AND state = 'open' AND NOT knocked AND NOT has_result AND arrived_at IS NOT NULL AND arrived_at <= $2
       ORDER BY arrived_at, seq`,
      [this.team, time],
    );
    return result.rows.map((row) => ({ identity: row.identity, startTime: row.start_time }));
  }
}

/** Keeps the sessions of the agents in PostgreSQL. */
export class PostgresSessionStore implements SessionStore {
  private readonly pool: Pool;
  private readonly team: string;

  constructor(pool: Pool, team: string = FIRST_TEAM) {
    this.pool = pool;
    this.team = team;
  }

  async bind(sessionId: string, match: SessionMatch): Promise<void> {
    await this.pool.query(
      `INSERT INTO sessions (team, session_id, identity, start_time) VALUES ($1, $2, $3, $4)
       ON CONFLICT (team, session_id) DO UPDATE SET identity = excluded.identity, start_time = excluded.start_time`,
      [this.team, sessionId, match.identity, match.startTime],
    );
  }

  async unbind(sessionId: string): Promise<void> {
    await this.pool.query("DELETE FROM sessions WHERE team = $1 AND session_id = $2", [this.team, sessionId]);
  }

  async find(sessionId: string): Promise<SessionMatch | undefined> {
    const result = await this.pool.query<{ identity: string; start_time: string }>(
      "SELECT identity, start_time FROM sessions WHERE team = $1 AND session_id = $2",
      [this.team, sessionId],
    );
    const row = result.rows[0];
    return row === undefined ? undefined : { identity: row.identity, startTime: row.start_time };
  }
}
