// The model of the kind `claude`. intents/work-item-107.md, checks 1 to 10. The server is in this process;
// no test calls the Claude API.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";

import { afterEach, expect, test } from "vitest";

import type { ModelInput } from "../../src/core/model.ts";
import { MAX_TOKENS, claudeModel } from "../../src/model/claude.ts";

// A key for the tests only; it belongs to no service.
const KEY = "test-key-not-real-0001";
const stored = (name: string): string => readFileSync(join(import.meta.dirname, "claude", name), "utf8");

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
  return { url: `http://127.0.0.1:${(server?.address() as AddressInfo).port}`, seen };
}

const reply = (status: number, body: string) => (_seen: Seen, response: ServerResponse) => {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(body);
};

function model(url: string, overrides: { timeLimitMs?: number; thinking?: "disabled" } = {}) {
  return claudeModel({
    ...(overrides.thinking === undefined ? {} : { thinking: overrides.thinking }),
    model: "claude-haiku-5-5",
    inputPricePerMillion: 0.1,
    outputPricePerMillion: 0.5,
    instruction: "Decide whether a person is needed.",
    timeLimitMs: overrides.timeLimitMs ?? 2000,
    apiKey: () => KEY,
    baseURL: url,
  });
}

test("the request holds the system prompt, the user message and the output format", async () => {
  const { url, seen } = await serve(reply(200, stored("answer.json")));
  await model(url).judge(input);
  expect(seen).toHaveLength(1);
  expect(seen[0]?.method).toBe("POST");
  expect(seen[0]?.headers["authorization"]).toBe(`Bearer ${KEY}`);
  const body = JSON.parse(seen[0]?.body ?? "") as Record<string, unknown>;
  expect(body["model"]).toBe("claude-haiku-5-5");
  expect(body["max_tokens"]).toBe(MAX_TOKENS);
  expect(body["system"]).toBe("Decide whether a person is needed.");
  const messages = body["messages"] as { role: string; content: string }[];
  expect(messages).toHaveLength(1);
  expect(messages[0]?.role).toBe("user");
  const text = messages[0]?.content ?? "";
  for (const part of ["payments-api", "2026-11-20T08:00:00Z", "the agent found the cause", "index/a.md", "about a", "index/b.md", "about b"]) {
    expect(text).toContain(part);
  }
  expect(text.indexOf("index/a.md")).toBeLessThan(text.indexOf("index/b.md"));
  const format = (body["output_config"] as { format: { type: string; schema: Record<string, unknown> } }).format;
  expect(format.type).toBe("json_schema");
  expect(Object.keys(format.schema["properties"] as object)).toEqual(["confidence"]);
  expect(format.schema["required"]).toEqual(["confidence"]);
  for (const name of ["output_format", "temperature", "top_p", "top_k", "tools", "tool_choice", "cache_control"]) {
    expect(body, name).not.toHaveProperty(name);
  }
  // No prefill: the last message is the one of the user.
  expect(messages.at(-1)?.role).toBe("user");
});

/** The body of one call to a fresh fake server, with the server closed after the call. */
async function bodyOf(overrides: { thinking?: "disabled" } = {}): Promise<Record<string, unknown>> {
  const { url, seen } = await serve(reply(200, stored("answer.json")));
  const result = await model(url, overrides).judge(input);
  expect(result).toMatchObject({ confidence: 0.82 });
  const open = server;
  server = undefined;
  open?.closeAllConnections();
  await new Promise((resolve) => open?.close(resolve));
  expect(seen).toHaveLength(1);
  return JSON.parse(seen[0]?.body ?? "") as Record<string, unknown>;
}

// intents/work-item-168.md, check 1
test("with thinking turned off the request holds thinking of the type disabled", async () => {
  const body = await bodyOf({ thinking: "disabled" });
  const plain = await bodyOf();
  expect(body["thinking"]).toEqual({ type: "disabled" });
  // The other fields of the request stay as they are without the setting.
  const { thinking: _thinking, ...rest } = body;
  expect(rest).toEqual(plain);
  expect(rest["model"]).toBe("claude-haiku-5-5");
  expect(rest["max_tokens"]).toBe(MAX_TOKENS);
});

// intents/work-item-168.md, check 2
test("without the setting the request holds no thinking field", async () => {
  const body = await bodyOf();
  expect(body).not.toHaveProperty("thinking");
  expect(Object.keys(body).sort()).toEqual(["max_tokens", "messages", "model", "output_config", "system"]);
});

test("the structured answer gives the confidence number and the full output", async () => {
  const { url } = await serve(reply(200, stored("answer.json")));
  const result = await model(url).judge(input);
  expect(result).toMatchObject({ confidence: 0.82 });
  const output = "output" in result ? result.output : "";
  const answer = JSON.parse(output) as Record<string, unknown>;
  expect(answer["content"]).toEqual([{ type: "text", text: '{"confidence":0.82}' }]);
  expect(answer["stop_reason"]).toBe("end_turn");
});

test("the output keeps the exact model that answered", async () => {
  const { url } = await serve(reply(200, stored("answer.json")));
  const result = await model(url).judge(input);
  const output = "output" in result ? result.output : "";
  expect(JSON.parse(output)).toMatchObject({ model: "claude-haiku-5-5-20260301" });
});

test("the cost comes from the token counts and the prices", async () => {
  const { url } = await serve(reply(200, stored("answer.json")));
  const result = await model(url).judge(input);
  // 1200 input tokens at 0.10 and 10 output tokens at 0.50, per one million.
  expect(result).toMatchObject({ cost: (1200 * 0.1 + 10 * 0.5) / 1_000_000 });
});

test("a stop reason other than a normal end is a failure", async () => {
  for (const [file, reason] of [
    ["refusal.json", "refusal"],
    ["max-tokens.json", "max_tokens"],
    ["tool-use.json", "tool_use"],
  ] as const) {
    const { url } = await serve(reply(200, stored(file)));
    const result = await model(url).judge(input);
    expect("failure" in result ? result.failure : "", file).toContain(reason);
    expect(result, file).not.toHaveProperty("confidence");
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  }
});

test("an error of the package is a failure", async () => {
  for (const [status, file, cause] of [
    [400, "error-400.json", "BadRequestError"],
    [401, "error-401.json", "AuthenticationError"],
    [429, "error-429.json", "RateLimitError"],
    [529, "error-529.json", "OverloadedError"],
  ] as const) {
    const { url, seen } = await serve(reply(status, stored(file)));
    const result = await model(url).judge(input);
    const failure = "failure" in result ? result.failure : "";
    expect(failure, file).toContain(String(status));
    expect(failure, file).toContain(cause);
    expect(failure).not.toContain("secret detail");
    expect(result).not.toHaveProperty("cost");
    expect(seen).toHaveLength(1);
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  }
  // A connection error: nothing listens at the address.
  const closed = await serve(reply(200, ""));
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
  const result = await model(closed.url).judge(input);
  expect("failure" in result ? result.failure : "").toContain("connection");
});

test("a call over its time limit is a failure with no retry", async () => {
  const { url, seen } = await serve(() => {
    // No answer: the connection stays open until the client gives up.
  });
  const started = Date.now();
  const result = await model(url, { timeLimitMs: 300 }).judge(input);
  expect("failure" in result ? result.failure : "").toContain("time limit");
  expect(Date.now() - started).toBeLessThan(1500);
  // The client does not retry, so the server saw one request, also after a wait.
  await new Promise((resolve) => setTimeout(resolve, 700));
  expect(seen).toHaveLength(1);
});

test("an answer with no number is a failure", async () => {
  for (const file of ["no-text.json", "not-json.json", "no-confidence.json", "out-of-range.json", "not-finite.json"]) {
    const { url } = await serve(reply(200, stored(file)));
    const result = await model(url).judge(input);
    expect("failure" in result ? result.failure : "", file).toContain("no number");
    expect(result, file).not.toHaveProperty("confidence");
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  }
});

test("a failure with usage reports its cost", async () => {
  const { url } = await serve(reply(200, stored("max-tokens.json")));
  const result = await model(url).judge(input);
  // 500 input tokens and 200 output tokens.
  expect(result).toMatchObject({ cost: (500 * 0.1 + 200 * 0.5) / 1_000_000 });
  expect(result).toHaveProperty("failure");
});

test("the key stands in no reason and no output", async () => {
  const keyed = (body: string, status: number) => serve(reply(status, body.split("invalid x-api-key").join(KEY)));
  const results = [];
  for (const [status, file] of [
    [200, "answer.json"],
    [200, "refusal.json"],
    [200, "no-text.json"],
    [401, "error-401.json"],
  ] as const) {
    const { url } = await keyed(stored(file), status);
    results.push(await model(url).judge(input));
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  }
  // A key that the setting refuses is a failure too, with no value in it.
  const wrong = claudeModel({
    model: "claude-haiku-5-5",
    inputPricePerMillion: 0.1,
    outputPricePerMillion: 0.5,
    instruction: "x",
    timeLimitMs: 1000,
    apiKey: () => {
      throw new Error("ONEKNOCK_CLAUDE_API_KEY has a space or a control character inside");
    },
  });
  results.push(await wrong.judge(input));
  for (const result of results) {
    expect(JSON.stringify(result)).not.toContain(KEY);
  }
});
