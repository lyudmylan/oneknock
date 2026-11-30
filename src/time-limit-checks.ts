// The checks of the time limits, each interval. It sits outside the core.

import type { Message } from "./core/channel.ts";

/** What one check gives back. */
export interface CheckResult {
  sent: Message[];
  failed: Message[];
}

/**
 * Calls `check` each `intervalMs` milliseconds with the time of that moment. A check does not start
 * while the check before it runs. Each failed message gives one line to `writeError`; a check that
 * throws gives one line, and the checks go on. Returns the function that ends the checks: no check starts
 * after it, and the promise that it returns settles when the check that runs at that moment is done, or
 * at once when none runs.
 */
export function startTimeLimitChecks(
  intervalMs: number,
  check: (time: Date) => Promise<CheckResult>,
  writeError: (line: string) => void,
): () => Promise<void> {
  let running: Promise<void> | undefined;
  let stopped = false;
  const timer = setInterval(() => {
    if (running !== undefined || stopped) {
      return;
    }
    // A throw before the promise exists is caught too.
    const current: Promise<void> = Promise.resolve()
      .then(() => check(new Date()))
      .then((result) => {
        for (const message of result.failed) {
          writeError(
            `the knock at the time limit failed for the event ${message.identity} with the start time ${message.startTime}`,
          );
        }
      })
      .catch((error: unknown) => {
        writeError(`the check of the time limits failed: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        running = undefined;
      });
    running = current;
  }, intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
    return running ?? Promise.resolve();
  };
}

/**
 * Waits for `done`, but for no longer than `limitMs` milliseconds: a check that never ends does not
 * keep the caller waiting without end.
 */
export function waitForChecks(done: Promise<void>, limitMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, limitMs);
    void done.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
