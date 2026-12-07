// The wait for the database at the start. It sits outside the core, next to the store it opens.

import { connectPostgres, type Pool } from "./postgres.ts";

/** The pause between two tries, in milliseconds. */
export const PAUSE_BETWEEN_TRIES_MS = 1000;

export interface WaitOptions {
  /** Opens the pool; the default is `connectPostgres`. */
  connect?: (url: string) => Promise<Pool>;
  /** The pause between two tries, in milliseconds. */
  pauseMs?: number;
}

/**
 * Tries `connectPostgres` again until it works or until `limitMs` has passed. With the limit 0 there is one try only.
 * After the limit it throws the error of the last try, which holds no part of the address.
 */
export async function connectPostgresWithWait(
  url: string,
  limitMs: number,
  options: WaitOptions = {},
): Promise<Pool> {
  const connect = options.connect ?? ((address: string) => connectPostgres(address));
  const pauseMs = options.pauseMs ?? PAUSE_BETWEEN_TRIES_MS;
  const start = Date.now();
  for (;;) {
    try {
      return await connect(url);
    } catch (error) {
      const left = limitMs - (Date.now() - start);
      if (left <= 0) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(pauseMs, left)));
    }
  }
}
