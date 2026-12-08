// The store of events on PostgreSQL: what the shared set of tests cannot show.
import { createServer } from "node:net";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, expect, test } from "vitest";
import pg from "pg";

import { connectPostgres, FIRST_TEAM, migrate, PostgresEventStore, type Pool } from "../../src/store/postgres.ts";
import { hashToken, PostgresTokenStore } from "../../src/store/token-store.ts";
import { startTestPostgres, type TestPostgres } from "./postgres-server.ts";

const start = "2026-11-20T08:00:00Z";
const arrival = new Date("2026-11-20T08:00:00Z");

let server: TestPostgres;
const pools: Pool[] = [];

beforeAll(async () => {
  server = await startTestPostgres();
}, 120_000);

afterAll(async () => {
  await Promise.all(pools.map((pool) => pool.end()));
  await server.stop();
});

async function open(url?: string): Promise<{ pool: Pool; url: string }> {
  const address = url ?? (await server.newDatabase());
  const pool = await connectPostgres(address);
  pools.push(pool);
  return { pool, url: address };
}

// intents/work-item-108.md, check 3
test("two marks of a knock at the same moment give one true", async () => {
  const { pool } = await open();
  const store = new PostgresEventStore(pool);
  for (let round = 0; round < 10; round++) {
    const identity = `event-${round}`;
    await store.open(identity, start, arrival);
    const marks = await Promise.all(Array.from({ length: 5 }, () => store.markKnocked(identity, start)));
    expect(marks.filter((mark) => mark)).toHaveLength(1);
  }
});

// intents/work-item-108.md, check 4
test("two calls with one result give one message", async () => {
  const { pool } = await open();
  const store = new PostgresEventStore(pool);
  for (let round = 0; round < 10; round++) {
    const identity = `event-${round}`;
    await store.open(identity, start, arrival);
    const states = await Promise.all(Array.from({ length: 5 }, () => store.markResult(identity, start)));
    expect(states.filter((state) => state === "waiting")).toHaveLength(1);
    expect(states.filter((state) => state === "has result")).toHaveLength(4);
  }
});

// intents/work-item-108.md, check 5
test("a new store on the same database sees the events and the steps of before", async () => {
  const first = await open();
  const store = new PostgresEventStore(first.pool);
  await store.open("event-1", start, arrival);
  await store.open("event-2", start, arrival);
  await store.addStep("event-1", start, { call: "one", output: "1" });
  await store.addStep("event-1", start, { call: "two", output: "" });
  await store.markKnocked("event-2", start);
  await store.markResult("event-2", start);
  await first.pool.end();
  pools.splice(pools.indexOf(first.pool), 1);

  const second = new PostgresEventStore((await open(first.url)).pool);
  expect(await second.openEvents()).toEqual([
    { identity: "event-1", startTime: start },
    { identity: "event-2", startTime: start },
  ]);
  expect(await second.steps("event-1", start)).toEqual([
    { call: "one", output: "1" },
    { call: "two", output: "" },
  ]);
  expect(await second.waitingSince(new Date())).toEqual([{ identity: "event-1", startTime: start }]);
  expect(await second.markResult("event-2", start)).toBe("has result");
  expect(await second.open("event-1", start, arrival)).toBe(false);
});

// intents/work-item-108.md, check 6
test("a read names the team and sees only its rows", async () => {
  const { pool } = await open();
  const mine = new PostgresEventStore(pool, FIRST_TEAM);
  const other = new PostgresEventStore(pool, "another");
  await mine.open("event-1", start, arrival);
  await mine.addStep("event-1", start, { call: "a", output: "b" });
  expect(await other.openEvents()).toEqual([]);
  expect(await other.steps("event-1", start)).toEqual([]);
  expect(await other.waitingSince(new Date())).toEqual([]);
  expect(await other.markResult("event-1", start)).toBe("unknown");
  expect(await other.open("event-1", start, arrival)).toBe(true);
  const teams = await pool.query<{ team: string }>("SELECT team FROM events ORDER BY team");
  expect(teams.rows.map((row) => row.team)).toEqual(["another", FIRST_TEAM]);
  expect(await mine.markResult("event-1", start)).toBe("waiting");
});

// intents/work-item-108.md, check 7
test("the migrations run in order and only once", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-migrations-"));
  try {
    await mkdir(folder, { recursive: true });
    // The names sort as 1, 2, 10: a sort of the text would put 10 before 2 only with no leading zeros.
    await writeFile(join(folder, "002-second.sql"), "INSERT INTO log (note) VALUES ('second');");
    await writeFile(join(folder, "001-first.sql"), "CREATE TABLE log (id serial PRIMARY KEY, note text);");
    await writeFile(join(folder, "010-third.sql"), "INSERT INTO log (note) VALUES ('third');");
    const { pool } = await open();
    await pool.query("DROP TABLE IF EXISTS schema_migrations");
    await migrate(pool, folder);
    // Two starts at the same moment, and one later: no file runs again.
    await Promise.all([migrate(pool, folder), migrate(pool, folder)]);
    await migrate(pool, folder);
    const notes = await pool.query<{ note: string }>("SELECT note FROM log ORDER BY id");
    expect(notes.rows.map((row) => row.note)).toEqual(["second", "third"]);
    const ran = await pool.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name");
    expect(ran.rows.map((row) => row.name)).toEqual(["001-first.sql", "002-second.sql", "010-third.sql"]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a new database gets the tables of the repository from its first start", async () => {
  const { pool, url } = await open();
  const tables = await pool.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
  );
  expect(tables.rows.map((row) => row.table_name)).toEqual([
    "events",
    "judgements",
    "late_results",
    "push_tries",
    "rejected_calls",
    "schema_migrations",
    "sessions",
    "steps",
    "token_makings",
    "tokens",
    "unknown_event_calls",
  ]);
  // A second start on the same database changes nothing.
  await (await open(url)).pool.query("SELECT 1");
});

test("a host that accepts and never answers ends the start with an error", async () => {
  const sockets = new Set<import("node:net").Socket>();
  const silent = createServer((socket) => {
    sockets.add(socket);
  });
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
  const { port } = silent.address() as { port: number };
  try {
    await expect(
      connectPostgres(`postgres://oneknock:secret-word@127.0.0.1:${port}/oneknock`, undefined, 500),
    ).rejects.toThrow(/ONEKNOCK_DATABASE_URL/);
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => silent.close(resolve));
  }
}, 20_000);

// intents/work-item-114.md, check 8
test("a stored token is valid after a restart", async () => {
  const first = await open();
  const token = "a-token-that-is-long-enough";
  const at = new Date("2026-11-20T08:00:00Z");
  await new PostgresTokenStore(first.pool).add(hashToken(token), "detector", at);
  await first.pool.end();
  pools.splice(pools.indexOf(first.pool), 1);

  const second = new PostgresTokenStore((await open(first.url)).pool);
  expect(await second.all()).toEqual([{ hash: hashToken(token), team: FIRST_TEAM, sender: "detector", at }]);
  expect((await second.find(hashToken(token)))?.sender).toBe("detector");
  expect(await second.find(hashToken("an-unknown-token"))).toBeUndefined();
  expect(await second.makings()).toEqual([{ team: FIRST_TEAM, at, sender: "detector" }]);
  expect(await second.forTeam("another").makings()).toEqual([]);
  // The database holds the hash only.
  const raw = await (await open(first.url)).pool.query("SELECT * FROM tokens");
  expect(JSON.stringify(raw.rows)).not.toContain(token);
});

// intents/work-item-122.md, check 8
test("a migration that waits for the lock of another client ends at its limit", async () => {
  const { url } = await open();
  // One connection only, so the later query runs on the connection of the migration.
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  pools.push(pool);
  const other = new pg.Client({ connectionString: url });
  await other.connect();
  try {
    // The key of the lock of the migrations in src/store/postgres.ts.
    await other.query("SELECT pg_advisory_lock(6035001)");
    const started = Date.now();
    const error: unknown = await migrate(pool, undefined, 200).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as { code?: string }).code).toBe("55P03");
    expect(Date.now() - started).toBeLessThan(5000);
    await other.query("SELECT pg_advisory_unlock(6035001)");
    await migrate(pool, undefined, 200);
    const shown = await pool.query<{ lock_timeout: string }>("SHOW lock_timeout");
    expect(shown.rows[0]?.lock_timeout).toBe("0");
  } finally {
    await other.end();
  }
}, 20_000);
