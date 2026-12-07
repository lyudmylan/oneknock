// The sum of the cost of the day from the record: intents/work-item-109.md, check 9.
import { afterAll, beforeAll, expect, test } from "vitest";

import type { JudgementRow } from "../../src/core/judgement-record.ts";
import { PostgresCostSum } from "../../src/cost/postgres.ts";
import { PostgresJudgementRecord } from "../../src/store/judgement-record.ts";
import { connectPostgres, type Pool } from "../../src/store/postgres.ts";
import { startTestPostgres, type TestPostgres } from "../store/postgres-server.ts";

let server: TestPostgres;
const pools: Pool[] = [];

beforeAll(async () => {
  server = await startTestPostgres();
}, 120_000);

afterAll(async () => {
  await Promise.all(pools.map((pool) => pool.end()));
  await server.stop();
});

function row(at: string, cost: number | null): JudgementRow {
  return {
    moment: "result",
    at: new Date(at),
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    event: null,
    resultText: "text",
    inconclusive: false,
    steps: [],
    knowledge: [],
    rules: [],
    model: null,
    instruction: null,
    threshold: null,
    timeLimitSeconds: null,
    rule: "a rule",
    confidence: null,
    modelOutput: null,
    modelName: null,
    cost,
    action: "knock",
  };
}

// intents/work-item-109.md, check 9
test("the sum of the day comes from the record and survives a restart", async () => {
  const url = await server.newDatabase();
  const pool = await connectPostgres(url);
  pools.push(pool);
  const record = new PostgresJudgementRecord(pool);
  const other = new PostgresJudgementRecord(pool, "other");
  await record.write(row("2026-11-20T00:00:00Z", 0.25));
  await record.write(row("2026-11-20T23:59:59.999Z", 0.5));
  await record.write(row("2026-11-20T12:00:00Z", null));
  // Another day, and another team.
  await record.write(row("2026-11-19T23:59:59.999Z", 4));
  await record.write(row("2026-11-21T00:00:00Z", 8));
  await other.write(row("2026-11-20T12:00:00Z", 16));

  const sum = new PostgresCostSum(pool);
  expect(await sum.total("2026-11-20")).toBe(0.75);
  expect(await sum.total("2026-11-22")).toBe(0);
  // A call of `add` changes nothing: the row of the judgement holds the cost.
  await sum.add();
  expect(await sum.total("2026-11-20")).toBe(0.75);
  expect(await new PostgresCostSum(pool, "other").total("2026-11-20")).toBe(16);

  // A new store on the same database gives the same sum.
  const again = await connectPostgres(url);
  pools.push(again);
  expect(await new PostgresCostSum(again).total("2026-11-20")).toBe(0.75);
});
