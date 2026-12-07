// The record of the judgements in memory and on PostgreSQL. They sit outside the core; this file and the other
// files of this folder are the only code that imports `pg`.

import type { JudgementRecord, JudgementRow } from "../core/judgement-record.ts";
import { FIRST_TEAM, type Pool } from "./postgres.ts";

/** A stored row: the row of the judgement and its team. */
export type StoredRow = JudgementRow & { team: string };

/** Holds the rows in a list; they do not survive a restart. It is for the tests and for a process with no database. */
export class MemoryJudgementRecord implements JudgementRecord {
  private readonly stored: StoredRow[] = [];
  private readonly team: string;

  constructor(team: string = FIRST_TEAM) {
    this.team = team;
  }

  async write(row: JudgementRow): Promise<void> {
    this.stored.push({ ...structuredClone(row), team: this.team });
  }

  /** The rows in the order of their writing. */
  async rows(): Promise<StoredRow[]> {
    return structuredClone(this.stored);
  }

  /** The rows of the team whose time is from `from` (included) to `to` (not included), in the order of their writing. */
  async rowsInRange(from: Date, to: Date): Promise<StoredRow[]> {
    return structuredClone(this.stored.filter((row) => row.at >= from && row.at < to));
  }

  /** The rows of the team for one event, in the order of their writing. */
  async rowsOfEvent(identity: string, startTime: string): Promise<StoredRow[]> {
    return structuredClone(this.stored.filter((row) => row.identity === identity && row.startTime === startTime));
  }
}

interface DatabaseRow {
  team: string;
  moment: JudgementRow["moment"];
  at: Date;
  identity: string;
  start_time: string;
  event: JudgementRow["event"];
  result_text: string | null;
  inconclusive: boolean | null;
  steps: JudgementRow["steps"];
  knowledge: JudgementRow["knowledge"];
  rules: JudgementRow["rules"];
  model: JudgementRow["model"];
  instruction: string | null;
  threshold: number | null;
  time_limit_seconds: number | null;
  rule: string;
  confidence: number | null;
  model_output: string | null;
  model_name: string | null;
  cost: number | null;
  action: JudgementRow["action"];
}

// A JSON value goes to the driver as text: an array would become an array of PostgreSQL otherwise.
function json(value: unknown): string | null {
  return value === null ? null : JSON.stringify(value);
}

/** Keeps the rows in PostgreSQL. Each row holds its team and each read names it. */
export class PostgresJudgementRecord implements JudgementRecord {
  private readonly pool: Pool;
  private readonly team: string;

  constructor(pool: Pool, team: string = FIRST_TEAM) {
    this.pool = pool;
    this.team = team;
  }

  async write(row: JudgementRow): Promise<void> {
    await this.pool.query(
      `INSERT INTO judgements (team, moment, at, identity, start_time, event, result_text, inconclusive, steps,
         knowledge, rules, model, instruction, threshold, time_limit_seconds, rule, confidence, model_output,
         model_name, cost, action)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
      [
        this.team,
        row.moment,
        row.at,
        row.identity,
        row.startTime,
        json(row.event),
        row.resultText,
        row.inconclusive,
        json(row.steps),
        json(row.knowledge),
        json(row.rules),
        json(row.model),
        row.instruction,
        row.threshold,
        row.timeLimitSeconds,
        row.rule,
        row.confidence,
        row.modelOutput,
        row.modelName,
        row.cost,
        row.action,
      ],
    );
  }

  /** The rows of the team in the order of their writing. */
  async rows(): Promise<StoredRow[]> {
    const result = await this.pool.query<DatabaseRow>("SELECT * FROM judgements WHERE team = $1 ORDER BY seq", [
      this.team,
    ]);
    return result.rows.map(toStored);
  }

  /** The rows of the team whose time is from `from` (included) to `to` (not included), in the order of their writing. */
  async rowsInRange(from: Date, to: Date): Promise<StoredRow[]> {
    const result = await this.pool.query<DatabaseRow>(
      "SELECT * FROM judgements WHERE team = $1 AND at >= $2 AND at < $3 ORDER BY seq",
      [this.team, from, to],
    );
    return result.rows.map(toStored);
  }

  /** The rows of the team for one event, in the order of their writing. */
  async rowsOfEvent(identity: string, startTime: string): Promise<StoredRow[]> {
    const result = await this.pool.query<DatabaseRow>(
      "SELECT * FROM judgements WHERE team = $1 AND identity = $2 AND start_time = $3 ORDER BY seq",
      [this.team, identity, startTime],
    );
    return result.rows.map(toStored);
  }
}

function toStored(row: DatabaseRow): StoredRow {
  return {
    team: row.team,
    moment: row.moment,
    at: row.at,
    identity: row.identity,
    startTime: row.start_time,
    event: row.event,
    resultText: row.result_text,
    inconclusive: row.inconclusive,
    steps: row.steps,
    knowledge: row.knowledge,
    rules: row.rules,
    model: row.model,
    instruction: row.instruction,
    threshold: row.threshold,
    timeLimitSeconds: row.time_limit_seconds,
    rule: row.rule,
    confidence: row.confidence,
    modelOutput: row.model_output,
    modelName: row.model_name,
    cost: row.cost,
    action: row.action,
  };
}
