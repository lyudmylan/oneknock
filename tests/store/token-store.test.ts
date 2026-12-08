// The store of tokens in memory: it holds the hash with the team and the sender, and never the token.
import { expect, test } from "vitest";

import { hashToken, MemoryTokenStore } from "../../src/store/token-store.ts";

// intents/work-item-114.md, check 3
test("the store holds the hash and never the token", async () => {
  const store = new MemoryTokenStore();
  const token = "a-token-that-is-long-enough";
  const at = new Date("2026-11-20T08:00:00Z");
  await store.add(hashToken(token), "agent", at);
  const rows = await store.all();
  expect(rows).toEqual([{ hash: hashToken(token), team: "first", sender: "agent", at }]);
  expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify([rows, await store.makings()])).not.toContain(token);
  // A store of another team writes its own team, and the check sees the rows of each team.
  await store.forTeam("other").add(hashToken("second-token-long-enough"), "detector", at);
  expect((await store.all()).map((row) => row.team)).toEqual(["first", "other"]);
  expect(await store.makings()).toHaveLength(1);
});

test("a stored token is found by its hash and an unknown hash finds none", async () => {
  const store = new MemoryTokenStore();
  await store.add(hashToken("one"), "agent", new Date(0));
  expect((await store.find(hashToken("one")))?.sender).toBe("agent");
  expect(await store.find(hashToken("two"))).toBeUndefined();
});
