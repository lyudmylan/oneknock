// The record of the judgements on PostgreSQL: intents/work-item-109.md, check 7.
import { afterAll, beforeAll, expect, test } from "vitest";

import type { JudgementRow } from "../../src/core/judgement-record.ts";
import { MemoryJudgementRecord, PostgresJudgementRecord } from "../../src/store/judgement-record.ts";
import { connectPostgres, type Pool } from "../../src/store/postgres.ts";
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
