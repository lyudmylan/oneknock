// The store of the sessions of the agents: in memory and on PostgreSQL.
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { connectPostgres, PostgresSessionStore, type Pool } from "../../src/store/postgres.ts";
import { MemorySessionStore, type SessionStore } from "../../src/store/session.ts";
import { startTestPostgres, type TestPostgres } from "./postgres-server.ts";

const start = "2026-11-20T08:00:00Z";

function sessionStoreTests(make: () => Promise<SessionStore>): void {
  // intents/work-item-108.md, check 8
  test("a session keeps its event and loses it when the next prompt matches none", async () => {
    const store = await make();
    expect(await store.find("session-1")).toBeUndefined();
    await store.bind("session-1", { identity: "event-1", startTime: start });
    await store.bind("session-2", { identity: "event-2", startTime: start });
    expect(await store.find("session-1")).toEqual({ identity: "event-1", startTime: start });
    // A new binding replaces the old one.
    await store.bind("session-1", { identity: "event-3", startTime: start });
    expect(await store.find("session-1")).toEqual({ identity: "event-3", startTime: start });
    // The next prompt removes the binding, and a prompt that matches none leaves it removed.
    await store.unbind("session-1");
    expect(await store.find("session-1")).toBeUndefined();
    await store.unbind("session-1");
    expect(await store.find("session-2")).toEqual({ identity: "event-2", startTime: start });
  });
}

describe("the sessions in memory", () => {
  sessionStoreTests(async () => new MemorySessionStore());
});

describe("the sessions on PostgreSQL", () => {
  let server: TestPostgres;
  const pools: Pool[] = [];
  beforeAll(async () => {
    server = await startTestPostgres();
  }, 120_000);
  afterAll(async () => {
    await Promise.all(pools.map((pool) => pool.end()));
    await server.stop();
  });
  sessionStoreTests(async () => {
    const pool = await connectPostgres(await server.newDatabase());
    pools.push(pool);
    return new PostgresSessionStore(pool);
  });

  test("a session survives a new store on the same database", async () => {
    const url = await server.newDatabase();
    const first = await connectPostgres(url);
    await new PostgresSessionStore(first).bind("session-1", { identity: "event-1", startTime: start });
    await first.end();
    const second = await connectPostgres(url);
    pools.push(second);
    expect(await new PostgresSessionStore(second).find("session-1")).toEqual({ identity: "event-1", startTime: start });
    expect(await new PostgresSessionStore(second, "another").find("session-1")).toBeUndefined();
  });
});
