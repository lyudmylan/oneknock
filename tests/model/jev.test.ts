// The model of the kind `jev`. intents/work-item-106.md, checks 1 to 10. The server is in this process;
// no test calls the service of Jev.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";

import { afterEach, expect, test } from "vitest";

import type { ModelInput } from "../../src/core/model.ts";
import { QUESTION_NAME, jevModel } from "../../src/model/jev.ts";

// A key for the tests only; it belongs to no service.
const KEY = "test-key-not-real-0001";
const stored = (name: string): string => readFileSync(join(import.meta.dirname, "jev", name), "utf8");

const input: ModelInput = {
  identity: "payments-api",
  startTime: "2026-11-20T08:00:00Z",
  text: "the agent found the cause",
  knowledge: [
    { path: "index/a.md", text: "about a" },
    { path: "index/b.md", text: "about b" },
  ],
};

interface Seen {
  method: string | undefined;
  headers: IncomingMessage["headers"];
  body: string;
}

let server: Server | undefined;

afterEach(async () => {
  const open = server;
  server = undefined;
  if (open !== undefined) {
    open.closeAllConnections();
    await new Promise((resolve) => open.close(resolve));
  }
});

async function serve(handler: (seen: Seen, response: ServerResponse) => void): Promise<{ url: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const item = { method: request.method, headers: request.headers, body: Buffer.concat(chunks).toString("utf8") };
      seen.push(item);
      handler(item, response);
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server?.address() as AddressInfo).port}/v1/systemone`, seen };
}

const reply = (status: number, body: string) => (_seen: Seen, response: ServerResponse) => {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(body);
};

function model(url: string, overrides: { timeLimitMs?: number; price?: number } = {}) {
  return jevModel({
    model: "jev-latest",
    url,
    inputPricePerMillion: overrides.price ?? 0.042,
    instruction: "Decide whether a person is needed.",
    timeLimitMs: overrides.timeLimitMs ?? 2000,
    apiKey: () => KEY,
  });
}

test("the request holds the model, the state and one noul question", async () => {
  const { url, seen } = await serve(reply(200, stored("answer.json")));
  await model(url).judge(input);
  expect(seen).toHaveLength(1);
  expect(seen[0]?.method).toBe("POST");
  expect(seen[0]?.headers["authorization"]).toBe(`Bearer ${KEY}`);
  expect(seen[0]?.headers["content-type"]).toBe("application/json");
  const body = JSON.parse(seen[0]?.body ?? "") as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(["model", "questions", "state"]);
  expect(body["model"]).toBe("jev-latest");
  expect(body["state"]).toEqual({
    identity: "payments-api",
    startTime: "2026-11-20T08:00:00Z",
    result: "the agent found the cause",
    knowledge: [
      { path: "index/a.md", text: "about a" },
      { path: "index/b.md", text: "about b" },
    ],
  });
  expect(body["questions"]).toEqual({
    [QUESTION_NAME]: {
      type: "noul",
      instructions: "Decide whether a person is needed.",
      criteria: { true: expect.any(String), false: expect.any(String) },
    },
  });
  expect(JSON.stringify(body)).not.toContain(KEY);
});

test("the noul answer gives the confidence number and the full output", async () => {
  const { url } = await serve(reply(200, stored("answer.json")));
  const answer = await model(url).judge(input);
  expect(answer).toMatchObject({ confidence: 0.82, output: stored("answer.json") });
});

test("the output keeps the exact model that answered", async () => {
  const { url, seen } = await serve(reply(200, stored("answer.json")));
  const answer = await model(url).judge(input);
  expect(JSON.parse(seen[0]?.body ?? "")).toMatchObject({ model: "jev-latest" });
  if ("failure" in answer) {
    throw new Error("a failure");
  }
  expect(JSON.parse(answer.output)).toMatchObject({ model: "jev-1.14.0" });
});

test("the cost is the input tokens times the price per million", async () => {
  const { url } = await serve(reply(200, stored("answer.json")));
  const answer = await model(url, { price: 0.042 }).judge(input);
  expect(answer).toMatchObject({ cost: (2500 * 0.042) / 1_000_000 });
  const free = await model(url, { price: 0 }).judge(input);
  expect(free).toMatchObject({ cost: 0 });
});

test("a status outside 2xx is a failure", async () => {
  for (const status of [400, 401, 422, 429, 529]) {
    const { url } = await serve(reply(status, status === 400 ? stored("detail-400.json") : '{"detail":"x"}'));
    const answer = await model(url).judge(input);
    expect(answer, String(status)).toHaveProperty("failure");
    expect((answer as { failure: string }).failure).toContain(String(status));
    expect(answer).not.toHaveProperty("confidence");
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  }
  // A 400 may add a short detail; a long body is cut and never copied whole.
  const long = JSON.stringify({ detail: "d".repeat(5000) });
  const { url } = await serve(reply(422, long));
  const answer = (await model(url).judge(input)) as { failure: string };
  expect(answer.failure.length).toBeLessThan(400);
});

test("a network error is a failure", async () => {
  const { url } = await serve(reply(200, "{}"));
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
  const answer = await model(url).judge(input);
  expect(answer).toHaveProperty("failure");
  expect(answer).not.toHaveProperty("confidence");
});

test("a call over its time limit is a failure with no retry", async () => {
  const { url, seen } = await serve(() => {
    // No answer: the call must end at its time limit.
  });
  const started = Date.now();
  const answer = await model(url, { timeLimitMs: 150 }).judge(input);
  expect(answer).toEqual({ failure: "the call passed its time limit" });
  expect(Date.now() - started).toBeLessThan(1500);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(seen).toHaveLength(1);
});

test("an answer with no probability is a failure", async () => {
  const bodies = [
    stored("no-probability.json"),
    stored("out-of-range.json"),
    '{"answers":{}}',
    '{"answers":{"needs_person":{"noul":"0.5"}}}',
    '{"answers":{"needs_person":{"noul":-0.1}}}',
    "not json at all",
    "[]",
  ];
  for (const body of bodies) {
    const { url } = await serve(reply(200, body));
    const answer = await model(url).judge(input);
    expect(answer, body).toHaveProperty("failure");
    expect(answer, body).not.toHaveProperty("confidence");
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  }
});

test("a failure with usage reports its cost", async () => {
  const { url } = await serve(reply(200, stored("no-probability.json")));
  expect(await model(url).judge(input)).toEqual({
    failure: "the answer of Jev holds no probability",
    cost: 0.042,
    // The answer names the exact model, and the record keeps it also for a failure.
    model: "jev-1.14.0",
  });
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
  const none = await serve(reply(200, "not json"));
  expect(await model(none.url).judge(input)).not.toHaveProperty("cost");
});

test("the key stands in no reason and no output", async () => {
  const echo = (seen: Seen, response: ServerResponse) => {
    response.writeHead(400, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ detail: `bad header ${seen.headers["authorization"]}` }));
  };
  const { url } = await serve(echo);
  const failed = await model(url).judge(input);
  expect(JSON.stringify(failed)).not.toContain(KEY);
  expect(failed).toHaveProperty("failure");
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
  const good = await serve(reply(200, stored("answer.json")));
  expect(JSON.stringify(await model(good.url).judge(input))).not.toContain(KEY);
  const refused = await jevModel({
    model: "jev-1.14.0",
    url: good.url,
    inputPricePerMillion: 1,
    instruction: "i",
    timeLimitMs: 1000,
    apiKey: () => {
      throw new Error("ONEKNOCK_JEV_API_KEY is not set");
    },
  }).judge(input);
  expect(refused).toHaveProperty("failure");
  expect(JSON.stringify(refused)).not.toContain(KEY);
});
