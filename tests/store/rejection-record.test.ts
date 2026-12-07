// The rows of rejected calls, unknown events, late results and tries on PostgreSQL: intents/work-item-110.md, check 6.
import { afterAll, beforeAll, expect, test } from "vitest";

import { connectPostgres, type Pool } from "../../src/store/postgres.ts";
import { MemoryRejectionRecord, PostgresRejectionRecord } from "../../src/store/rejection-record.ts";
import { startTestPostgres, type TestPostgres } from "./postgres-server.ts";

let server: TestPostgres;
const pools: Pool[] = [];

beforeAll(async () => {
  server = await startTestPostgres();
}, 120_000);

afterAll(async () => {
  await Promise.all(pools.map((pool) => pool.end()));
  await server.stop();
});

const at = new Date("2026-11-20T08:00:00Z");
const START = "2026-11-20T08:00:00Z";

async function writeAll(record: MemoryRejectionRecord | PostgresRejectionRecord): Promise<void> {
  await record.rejectedCall({ at, method: "POST", path: "/events", reason: "unknown token" });
  await record.unknownEventCall({ at, identity: "event-9", startTime: START, kind: "step" });
  await record.lateResult({ at, identity: "event-1", startTime: START, text: "late text", reason: "the event closed before the result" });
  await record.pushTry({
    at,
    message: { level: "knock", identity: "event-1", startTime: START, text: "t", steps: [{ call: "c", output: "o" }] },
    attempt: 2,
    answer: "failed",
  });
  await record.pushTry({
    at,
    message: { level: "quiet message", identity: "event-2", startTime: START, text: null, steps: null },
    attempt: 1,
    answer: "accepted",
  });
}

test("the rows of the four cases hold their team and survive a new store on the same database", async () => {
  const url = await server.newDatabase();
  const pool = await connectPostgres(url);
  pools.push(pool);
  await writeAll(new PostgresRejectionRecord(pool));

  const again = await connectPostgres(url);
  pools.push(again);
  const record = new PostgresRejectionRecord(again);
  expect(await record.rejectedCalls()).toEqual([{ team: null, at, method: "POST", path: "/events", reason: "unknown token" }]);
  const rows = await record.rows();
  expect(rows.unknownEventCalls).toEqual([{ team: "first", at, identity: "event-9", startTime: START, kind: "step" }]);
  expect(rows.lateResults).toEqual([
    { team: "first", at, identity: "event-1", startTime: START, text: "late text", reason: "the event closed before the result" },
  ]);
  expect(rows.pushTries.map((row) => [row.team, row.attempt, row.answer, row.message.steps])).toEqual([
    ["first", 2, "failed", [{ call: "c", output: "o" }]],
    ["first", 1, "accepted", null],
  ]);
  // A read of another team sees none of the rows that hold a team.
  expect(await new PostgresRejectionRecord(again, "other").rows()).toEqual({ unknownEventCalls: [], lateResults: [], pushTries: [] });
  // The raw tables hold the team, and the table of rejected calls holds no column for it.
  const columns = await again.query<{ column_name: string }>(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'rejected_calls'",
  );
  expect(columns.rows.map((row) => row.column_name).sort()).toEqual(["at", "method", "path", "reason", "seq"]);
});

test("the record in memory gives the same rows", async () => {
  const record = new MemoryRejectionRecord();
  await writeAll(record);
  expect(await record.rejectedCalls()).toEqual([{ team: null, at, method: "POST", path: "/events", reason: "unknown token" }]);
  const rows = await record.rows();
  expect(rows.unknownEventCalls).toHaveLength(1);
  expect(rows.lateResults).toHaveLength(1);
  expect(rows.pushTries).toHaveLength(2);
});
