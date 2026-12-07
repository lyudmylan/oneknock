// The sum of the costs in memory. It sits outside the core. The sums do not survive a restart.

import type { CostSum } from "../core/cost.ts";

/** Holds the sum of each day in a map. */
export class MemoryCostSum implements CostSum {
  private readonly sums = new Map<string, number>();

  async total(day: string): Promise<number> {
    return this.sums.get(day) ?? 0;
  }

  async add(day: string, cost: number): Promise<void> {
    this.sums.set(day, (this.sums.get(day) ?? 0) + cost);
  }
}
