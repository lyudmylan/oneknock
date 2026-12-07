// The record of the judgements on PostgreSQL: intents/work-item-109.md, check 7.
import { afterAll, beforeAll, expect, test } from "vitest";

import type { JudgementRow } from "../../src/core/judgement-record.ts";
import { MemoryJudgementRecord, PostgresJudgementRecord } from "../../src/store/judgement-record.ts";
import { connectPostgres, connectPostgresReadOnly, type Pool } from "../../src/store/postgres.ts";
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

const row: JudgementRow = {
  moment: "result",
  at: new Date("2026-11-20T08:00:00Z"),
  identity: "event-1",
  startTime: "2026-11-20T08:00:00Z",
  event: null,
  resultText: "the disk is full",
  inconclusive: false,
  steps: [{ call: "read the log", output: "disk at 91 percent" }],
  knowledge: [{ path: "a.md", text: "first" }],
  rules: [{ name: "urgent", when: { value: "urgent", equals: true }, action: "knock" }],
  model: { kind: "claude", options: { model: "claude-haiku-5-5", inputPricePerMillion: 0.1 } },
  instruction: "Judge.",
  threshold: 0.7,
  timeLimitSeconds: null,
  rule: "the model confidence 0.9 is at or above the threshold 0.7",
  confidence: 0.9,
  modelOutput: "{\"confidence\":0.9}",
  modelName: "claude-haiku-5-5-20260101",
  cost: 0.000123,
  action: "knock",
};

// intents/work-item-111.md, check 8
test("a read of the rows by range sees the rows of its team only", async () => {
  const url = await server.newDatabase();
  const pool = await connectPostgres(url);
  pools.push(pool);
  const mine = new PostgresJudgementRecord(pool);
  const other = new PostgresJudgementRecord(pool, "other");
  await mine.write(row);
  await other.write({ ...row, identity: "event-2" });
  await mine.write({ ...row, identity: "event-3", at: new Date("2026-11-22T08:00:00Z") });

  const from = new Date("2026-11-20T00:00:00Z");
  const to = new Date("2026-11-21T00:00:00Z");
  const inRange = await mine.rowsInRange(from, to);
  expect(inRange.map((item) => [item.team, item.identity])).toEqual([["first", "event-1"]]);
  expect((await other.rowsInRange(from, to)).map((item) => item.identity)).toEqual(["event-2"]);
  expect(await mine.rowsOfEvent("event-2", row.startTime)).toEqual([]);
  expect((await other.rowsOfEvent("event-2", row.startTime)).map((item) => item.team)).toEqual(["other"]);
  // The end of the range is not included.
  expect(await mine.rowsInRange(from, row.at)).toEqual([]);

  // The same reads on the store in memory, which holds one team.
  const memory = new MemoryJudgementRecord();
  await memory.write(row);
  expect((await memory.rowsInRange(from, to)).map((item) => item.identity)).toEqual(["event-1"]);
  expect(await memory.rowsOfEvent("event-1", row.startTime)).toHaveLength(1);

  // The connection for reading only refuses a write, and it makes no table.
  const reader = await connectPostgresReadOnly(url);
  pools.push(reader);
  expect((await new PostgresJudgementRecord(reader).rowsInRange(from, to)).length).toBe(1);
  expect((await reader.query("SHOW default_transaction_read_only")).rows[0]).toEqual({ default_transaction_read_only: "on" });
  // 25006: read_only_sql_transaction, the refusal of the database and no other cause.
  await expect(new PostgresJudgementRecord(reader).write(row)).rejects.toMatchObject({ code: "25006" });
  const empty = await server.newDatabase();
  const fresh = await connectPostgresReadOnly(empty);
  pools.push(fresh);
  await expect(new PostgresJudgementRecord(fresh).rowsInRange(from, to)).rejects.toThrow();
});

// intents/work-item-109.md, check 7
test("a row holds its team and survives a new store on the same database", async () => {
  const url = await server.newDatabase();
  const pool = await connectPostgres(url);
  pools.push(pool);
  await new PostgresJudgementRecord(pool).write(row);
  await new PostgresJudgementRecord(pool).write({ ...row, moment: "event", event: { state: "open", identity: "event-1", startTime: row.startTime, urgent: true }, resultText: null, inconclusive: null, cost: null, model: null });

  const again = await connectPostgres(url);
  pools.push(again);
  const rows = await new PostgresJudgementRecord(again).rows();
  expect(rows).toHaveLength(2);
  expect(rows[0]).toEqual({ ...row, team: "first" });
  expect(rows[1]).toMatchObject({ team: "first", moment: "event", event: { urgent: true }, cost: null, model: null });
  // Another team sees none of the rows.
  expect(await new PostgresJudgementRecord(again, "other").rows()).toEqual([]);
  // The raw table holds the team in each row.
  const teams = await again.query<{ team: string }>("SELECT DISTINCT team FROM judgements");
  expect(teams.rows).toEqual([{ team: "first" }]);

  // The store in memory holds the same row, with its team.
  const memory = new MemoryJudgementRecord();
  await memory.write(row);
  expect(await memory.rows()).toEqual([{ ...row, team: "first" }]);
});
