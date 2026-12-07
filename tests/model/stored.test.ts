// The model of the kind `stored`. intents/work-item-100.md, check 6.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import { storedModel } from "../../src/model/stored.ts";

async function withFile<T>(content: unknown, use: (path: string) => Promise<T> | T): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-stored-"));
  try {
    const path = join(folder, "stored.json");
    await writeFile(path, JSON.stringify(content), "utf8");
    return await use(path);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const input = (identity: string) => ({ identity, startTime: "2026-11-20T08:00:00Z", text: "text", knowledge: [] });

test("the stored model returns the number, the output and the cost from its file", async () => {
  const content = {
    good: { confidence: 0.8, output: "the full output", cost: 0.02 },
    low: { confidence: 0, output: "o", cost: 0 },
    high: { confidence: 1, output: "o", cost: 0 },
    "too high": { confidence: 1.2, output: "o", cost: 0 },
    negative: { confidence: -0.1, output: "o", cost: 0 },
    "no number": { output: "I cannot tell" },
    "text number": { confidence: "0.9", output: "o" },
    "not an object": 4,
  };
  await withFile(content, async (path) => {
    const model = storedModel(path);
    expect(await model.judge(input("good"))).toEqual({ confidence: 0.8, output: "the full output", cost: 0.02 });
    expect(await model.judge(input("low"))).toMatchObject({ confidence: 0 });
    expect(await model.judge(input("high"))).toMatchObject({ confidence: 1 });
    for (const identity of ["missing", "too high", "negative", "no number", "text number", "not an object", "__proto__"]) {
      const answer = await model.judge(input(identity));
      expect(answer, identity).toHaveProperty("failure");
    }
  });
});

test("the stored model refuses a file that is missing or holds no object, and names no content", async () => {
  expect(() => storedModel("/nonexistent/stored.json")).toThrow("cannot be read");
  await withFile(["secret-content"], (path) => {
    let message = "";
    try {
      storedModel(path);
    } catch (error) {
      message = String(error);
    }
    expect(message).toMatch(/one JSON object/);
    expect(message).not.toContain("secret-content");
  });
});

// intents/work-item-102.md, check 8
test("an entry with no number still reports its cost", async () => {
  const content = {
    "no number": { output: "I cannot tell", cost: 0.03 },
    "out of range": { confidence: 2, cost: 0.04 },
    "no cost": { output: "I cannot tell" },
    "bad cost": { output: "x", cost: -1 },
  };
  await withFile(content, async (path) => {
    const model = storedModel(path);
    expect(await model.judge(input("no number"))).toMatchObject({ failure: expect.any(String), cost: 0.03 });
    expect(await model.judge(input("out of range"))).toMatchObject({ failure: expect.any(String), cost: 0.04 });
    expect(await model.judge(input("no cost"))).not.toHaveProperty("cost");
    expect(await model.judge(input("bad cost"))).not.toHaveProperty("cost");
  });
});
