// The sum of the costs from the record of the judgements on PostgreSQL. It sits outside the core. The record holds
// the cost of each call, so the sum survives a restart. It reads the table of the record through the pool of the
// store; only the files of `src/store/` import `pg`.

import type { CostSum } from "../core/cost.ts";
import { FIRST_TEAM, type Pool } from "../store/postgres.ts";

/** Sums the cost of the rows of a team for a day in UTC. */
export class PostgresCostSum implements CostSum {
  private readonly pool: Pool;
  private readonly team: string;

  constructor(pool: Pool, team: string = FIRST_TEAM) {
    this.pool = pool;
    this.team = team;
  }

  async total(day: string): Promise<number> {
    const start = new Date(`${day}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const result = await this.pool.query<{ total: number }>(
      "SELECT COALESCE(SUM(cost), 0) AS total FROM judgements WHERE team = $1 AND at >= $2 AND at < $3",
      [this.team, start, end],
    );
    return Number(result.rows[0]?.total ?? 0);
  }

  /** Does nothing: the row of the judgement holds the cost, and the next sum counts it. */
  async add(): Promise<void> {}
}
