// The sum of the cost of the model calls for each day in UTC. The sum lives behind an interface; the
// implementations sit outside the core. The core holds no clock: the caller gives the time.

/** The day of a time: its date in UTC, as `YYYY-MM-DD`. */
export function dayOf(time: Date): string {
  return time.toISOString().slice(0, 10);
}

/** The sum of the costs of a day in US dollars. A day that holds no cost has the sum 0. */
export interface CostSum {
  /** The sum of the costs added for the day. */
  total(day: string): Promise<number>;
  /** Adds the cost to the sum of the day. A failure reaches the caller; the core does not catch it. */
  add(day: string, cost: number): Promise<void>;
}
