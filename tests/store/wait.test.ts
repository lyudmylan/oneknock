// The wait for the database at the start.
import { expect, test } from "vitest";

import type { Pool } from "../../src/store/postgres.ts";
import { connectPostgresWithWait } from "../../src/store/wait.ts";

// intents/work-item-112.md, check 5
test("the wait gets a database that starts after the first try", async () => {
  const pool = { name: "pool" } as unknown as Pool;
  let tries = 0;
  const got = await connectPostgresWithWait("postgres://x@db/x", 5000, {
    pauseMs: 5,
    connect: async () => {
      tries += 1;
      if (tries < 3) {
        throw new Error("not yet");
      }
      return pool;
    },
  });
  expect(got).toBe(pool);
  expect(tries).toBe(3);
});

// intents/work-item-112.md, check 6
test("the wait ends after its limit with an error that holds no address", async () => {
  const password = "hunter2-not-a-real-password";
  // Port 1 on the loopback address answers no one.
  const url = `postgres://oneknock:${password}@127.0.0.1:1/oneknock`;
  const started = Date.now();
  const failure = await connectPostgresWithWait(url, 300, { pauseMs: 50 }).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(Error);
  const message = (failure as Error).message;
  expect(message).toContain("ONEKNOCK_DATABASE_URL");
  expect(message).not.toContain(password);
  expect(message).not.toContain("127.0.0.1");
  expect(Date.now() - started).toBeGreaterThanOrEqual(250);
});

// intents/work-item-122.md, scope for #136: the wait of the start tries again after a wait for the lock of the
// migrations that passed its limit. `connectPostgres` throws its own error with the code 55P03 at the end.
test("the wait tries again after the error of a lock wait over its limit", async () => {
  const pool = { name: "pool" } as unknown as Pool;
  let tries = 0;
  const got = await connectPostgresWithWait("postgres://x@db/x", 5000, {
    pauseMs: 5,
    connect: async () => {
      tries += 1;
      if (tries === 1) {
        throw new Error("ONEKNOCK_DATABASE_URL: the database is not reachable or its tables cannot be made (55P03)");
      }
      return pool;
    },
  });
  expect(got).toBe(pool);
  expect(tries).toBe(2);
});

test("the limit 0 gives one try only", async () => {
  let tries = 0;
  await expect(
    connectPostgresWithWait("postgres://x@db/x", 0, {
      connect: async () => {
        tries += 1;
        throw new Error("no");
      },
    }),
  ).rejects.toThrow("no");
  expect(tries).toBe(1);
});
