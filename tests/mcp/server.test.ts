// The MCP server: the tests call the tools through the protocol, with JSON-RPC over fetch.
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, expect, test } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import type { JudgementRow } from "../../src/core/judgement-record.ts";
import { defaultConfiguration } from "../../src/configuration.ts";
import { createEndpoint } from "../../src/http/endpoint.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";
import { MemoryJudgementRecord } from "../../src/store/judgement-record.ts";
import { MemoryRejectionRecord } from "../../src/store/rejection-record.ts";
import { hashToken, MemoryTokenStore } from "../../src/store/token-store.ts";

const TOKEN = "test-token-000001";
const servers: Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

function listChannel(): Channel & { messages: Message[] } {
  const messages: Message[] = [];
  return {
    messages,
    async send(message: Message): Promise<"accepted"> {
      messages.push(message);
      return "accepted";
    },
  };
}

interface Started {
  url: string;
  channel: ReturnType<typeof listChannel>;
  lines: string[];
  rejections: MemoryRejectionRecord;
}

async function start(extra: { record?: MemoryJudgementRecord; withReader?: MemoryJudgementRecord; tokenStore?: MemoryTokenStore } = {}): Promise<Started> {
  const channel = listChannel();
  const lines: string[] = [];
  const rejections = new MemoryRejectionRecord();
  const server = createEndpoint({
    rules: defaultConfiguration().rules,
    tokens: [TOKEN],
    channel,
    store: new MemoryEventStore(),
    rejections,
    writeError: (line) => lines.push(line),
    ...(extra.record === undefined ? {} : { record: extra.record }),
    ...(extra.withReader === undefined ? {} : { reader: extra.withReader }),
    ...(extra.tokenStore === undefined ? {} : { tokenStore: extra.tokenStore }),
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, channel, lines, rejections };
}

let nextId = 1;

function rpc(url: string, method: string, params: unknown, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
}

interface ToolResult {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
}

async function callTool(url: string, name: string, args: unknown): Promise<{ result?: ToolResult; error?: { message: string } }> {
  const response = await rpc(url, "tools/call", { name, arguments: args });
  return (await response.json()) as { result?: ToolResult; error?: { message: string } };
}

function payload(call: { result?: ToolResult }): Record<string, unknown> {
  return JSON.parse(call.result!.content[0]!.text) as Record<string, unknown>;
}

function row(values: Partial<JudgementRow>): JudgementRow {
  return {
    moment: "event",
    at: new Date("2026-11-20T08:00:00Z"),
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    event: null,
    resultText: null,
    inconclusive: null,
    steps: [],
    knowledge: [],
    rules: [],
    model: null,
    instruction: null,
    threshold: null,
    timeLimitSeconds: null,
    rule: "an urgent event gets a knock",
    confidence: null,
    modelOutput: null,
    modelName: null,
    cost: null,
    action: "knock",
    ...values,
  };
}

// intents/work-item-113.md, check 1
test("a call with no valid token is rejected and recorded", async () => {
  const { url, channel, lines, rejections } = await start();
  const none = await rpc(url, "tools/list", {}, {});
  expect(none.status).toBe(401);
  expect(none.headers.get("www-authenticate")).toBe("Bearer");
  const unknown = await rpc(url, "tools/call", { name: "send_test_event", arguments: {} }, { authorization: "Bearer not-a-known-token-1" });
  expect(unknown.status).toBe(401);
  expect(channel.messages).toEqual([]);
  expect(lines).toEqual(["POST /mcp: no token", "POST /mcp: unknown token"]);
  const rows = await rejections.rejectedCalls();
  expect(rows.map((item) => [item.method, item.path, item.reason])).toEqual([
    ["POST", "/mcp", "no token"],
    ["POST", "/mcp", "unknown token"],
  ]);
  expect(JSON.stringify(rows)).not.toContain("not-a-known-token-1");
  // The body is not read before the token check: a body over 1 MB with no token gets 401, not 413.
  const big = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: "x".repeat(1024 * 1024 + 1024),
  });
  expect(big.status).toBe(401);
});

// intents/work-item-113.md, check 2
test("the server lists the tools with a description and a schema", async () => {
  const { url } = await start();
  const response = await rpc(url, "tools/list", {});
  expect(response.status).toBe(200);
  const body = (await response.json()) as { result: { tools: Array<{ name: string; description: string; inputSchema: { type: string; properties: Record<string, unknown> } }> } };
  const tools = body.result.tools;
  expect(tools.map((tool) => tool.name).sort()).toEqual(["create_token", "read_judgement", "send_test_event"]);
  for (const tool of tools) {
    expect(tool.description.length).toBeGreaterThan(20);
    expect(tool.inputSchema.type).toBe("object");
    expect(Object.keys(tool.inputSchema.properties).length).toBeGreaterThan(0);
  }
});

// intents/work-item-113.md, check 3
test("the test event gives one message that says it is a test", async () => {
  const { url, channel } = await start();
  const call = await callTool(url, "send_test_event", {});
  expect(call.result?.isError).toBeUndefined();
  expect(channel.messages).toHaveLength(1);
  expect(channel.messages[0]?.level).toBe("knock");
  expect(channel.messages[0]?.identity).toMatch(/^test-/);
  expect(payload(call)).toMatchObject({ level: "knock", identity: channel.messages[0]?.identity });
  const named = await callTool(url, "send_test_event", { identity: "my-check" });
  expect(payload(named)["identity"]).toBe("test-my-check");
});

// intents/work-item-113.md, check 4
test("two test events give two messages", async () => {
  const { url, channel } = await start();
  await callTool(url, "send_test_event", {});
  await callTool(url, "send_test_event", {});
  expect(channel.messages).toHaveLength(2);
  expect(channel.messages[0]?.identity).not.toBe(channel.messages[1]?.identity);
});

// intents/work-item-113.md, check 5
test("the judgements of an event are read in order", async () => {
  const record = new MemoryJudgementRecord();
  await record.write(row({ moment: "time limit", at: new Date("2026-11-20T08:10:00Z"), action: "knock", rule: "later" }));
  await record.write(row({ moment: "event", at: new Date("2026-11-20T08:00:00Z"), action: "none", rule: "earlier" }));
  await record.write(row({ moment: "result", at: new Date("2026-11-20T08:05:00Z"), confidence: 0.4, cost: 0.002, rule: "middle" }));
  const { url } = await start({ withReader: record });
  const call = await callTool(url, "read_judgement", { identity: "event-1", startTime: "2026-11-20T08:00:00Z" });
  const body = payload(call) as { judgements: Array<Record<string, unknown>> };
  expect(body.judgements.map((item) => item["rule"])).toEqual(["earlier", "middle", "later"]);
  expect(body.judgements[1]).toEqual({
    moment: "result",
    at: "2026-11-20T08:05:00.000Z",
    rule: "middle",
    action: "knock",
    confidence: 0.4,
    cost: 0.002,
  });
  expect(body.judgements[0]).not.toHaveProperty("confidence");
});

// intents/work-item-113.md, check 6
// This tests the record that the endpoint is given; there is one team today, and main.ts passes that team's record.
test("the read gives no row of another team", async () => {
  const mine = new MemoryJudgementRecord("first");
  const other = new MemoryJudgementRecord("other");
  await mine.write(row({ rule: "mine" }));
  await other.write(row({ rule: "theirs" }));
  const { url } = await start({ withReader: mine });
  const call = await callTool(url, "read_judgement", { identity: "event-1", startTime: "2026-11-20T08:00:00Z" });
  const body = payload(call) as { judgements: Array<Record<string, unknown>> };
  expect(body.judgements.map((item) => item["rule"])).toEqual(["mine"]);
  expect(JSON.stringify(body)).not.toContain("theirs");
});

// intents/work-item-113.md, check 7
test("an unknown event and a missing record give no judgement", async () => {
  const withRecord = await start({ withReader: new MemoryJudgementRecord() });
  const empty = await callTool(withRecord.url, "read_judgement", { identity: "none", startTime: "2026-11-20T08:00:00Z" });
  expect(empty.result?.isError).toBeUndefined();
  expect(payload(empty)).toEqual({ stored: true, judgements: [] });
  const without = await start();
  const missing = await callTool(without.url, "read_judgement", { identity: "none", startTime: "2026-11-20T08:00:00Z" });
  expect(missing.result?.isError).toBeUndefined();
  expect(payload(missing)).toMatchObject({ stored: false, judgements: [] });
});

// intents/work-item-113.md, check 8
test("a faulty input gives an error and no message", async () => {
  const { url, channel } = await start();
  for (const [name, args] of [
    ["send_test_event", { identity: "" }],
    ["send_test_event", { identity: 5 }],
    ["send_test_event", { surprise: true }],
    ["read_judgement", { identity: "event-1" }],
    ["read_judgement", {}],
  ] as const) {
    const call = await callTool(url, name, args);
    expect(call.error !== undefined || call.result?.isError === true).toBe(true);
  }
  expect(channel.messages).toEqual([]);
});

function tokenOf(call: { result?: ToolResult }): string {
  return payload(call)["token"] as string;
}

// intents/work-item-114.md, check 1
test("a new token works for the next call", async () => {
  const tokenStore = new MemoryTokenStore();
  const { url, channel } = await start({ tokenStore });
  const made = await callTool(url, "create_token", { sender: "detector" });
  expect(made.result?.isError).toBeUndefined();
  expect(payload(made)).toMatchObject({ team: "first", sender: "detector" });
  const token = tokenOf(made);
  expect(token.length).toBeGreaterThanOrEqual(32);
  // The new token is valid for the MCP server and for the other addresses.
  const sent = await rpc(url, "tools/call", { name: "send_test_event", arguments: {} }, { authorization: `Bearer ${token}` });
  expect(sent.status).toBe(200);
  expect(channel.messages).toHaveLength(1);
  const event = await fetch(url.replace("/mcp", "/events"), {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ state: "open", identity: "event-9", startTime: "2026-11-20T08:00:00Z", urgent: true }),
  });
  expect(event.status).toBe(200);
  // A token that oneknock never made is still rejected.
  const bad = await rpc(url, "tools/list", {}, { authorization: `Bearer ${token}x` });
  expect(bad.status).toBe(401);
  // The new token can make a token for its team, and each token is different.
  const again = await rpc(url, "tools/call", { name: "create_token", arguments: { sender: "agent" } }, { authorization: `Bearer ${token}` });
  const second = payload((await again.json()) as { result: ToolResult });
  expect(second["token"]).not.toBe(token);
  expect(second).toMatchObject({ team: "first", sender: "agent" });
});

// intents/work-item-114.md, check 2
test("the token tool names its sender and refuses another", async () => {
  const tokenStore = new MemoryTokenStore();
  const { url } = await start({ tokenStore });
  const list = (await (await rpc(url, "tools/list", {})).json()) as {
    result: { tools: Array<{ name: string; description: string; inputSchema: { properties: { sender: { enum: string[] } } } }> };
  };
  const tool = list.result.tools.find((item) => item.name === "create_token");
  expect(tool?.description.length).toBeGreaterThan(20);
  expect(tool?.inputSchema.properties.sender.enum).toEqual(["detector", "agent"]);
  for (const args of [{ sender: "operator" }, { sender: "" }, {}, { sender: 5 }, { sender: "agent", extra: 1 }]) {
    const call = await callTool(url, "create_token", args);
    expect(call.error !== undefined || call.result?.isError === true).toBe(true);
  }
  expect(await tokenStore.all()).toEqual([]);
  expect(await tokenStore.makings()).toEqual([]);
  const agent = await callTool(url, "create_token", { sender: "agent" });
  expect(payload(agent)["sender"]).toBe("agent");
});

// intents/work-item-114.md, check 4
test("a token of another team does not read the rows of this team", async () => {
  const mine = new MemoryJudgementRecord("first");
  await mine.write(row({ rule: "mine" }));
  const tokenStore = new MemoryTokenStore();
  const outsider = "another-team-token-001";
  await tokenStore.forTeam("other").add(hashToken(outsider), "agent", new Date());
  const { url } = await start({ withReader: mine, tokenStore });
  const args = { identity: "event-1", startTime: "2026-11-20T08:00:00Z" };
  const ours = await callTool(url, "read_judgement", args);
  expect((payload(ours) as { judgements: unknown[] }).judgements).toHaveLength(1);
  const theirs = await rpc(url, "tools/call", { name: "read_judgement", arguments: args }, { authorization: `Bearer ${outsider}` });
  const body = payload((await theirs.json()) as { result: ToolResult });
  expect(body).toEqual({ stored: true, judgements: [] });
  // A token that it makes belongs to its own team.
  const made = await rpc(url, "tools/call", { name: "create_token", arguments: { sender: "agent" } }, { authorization: `Bearer ${outsider}` });
  expect(payload((await made.json()) as { result: ToolResult })["team"]).toBe("other");
  expect((await tokenStore.forTeam("other").makings())).toHaveLength(2);
  expect(await tokenStore.makings()).toHaveLength(0);
});

// intents/work-item-114.md, check 5
test("the making of a token is recorded without the token", async () => {
  const tokenStore = new MemoryTokenStore();
  const { url } = await start({ tokenStore });
  const at = new Date();
  const made = await callTool(url, "create_token", { sender: "agent" });
  const token = tokenOf(made);
  const makings = await tokenStore.makings();
  expect(makings).toHaveLength(1);
  expect(makings[0]).toEqual({ team: "first", at: expect.any(Date), sender: "agent" });
  expect(Math.abs(makings[0]!.at.getTime() - at.getTime())).toBeLessThan(10_000);
  const text = JSON.stringify(makings);
  expect(text).not.toContain(token);
  expect(text).not.toContain(hashToken(token));
});

// intents/work-item-114.md, check 6
test("the token tool with no database gives an error", async () => {
  const { url, channel } = await start();
  const call = await callTool(url, "create_token", { sender: "agent" });
  expect(call.result?.isError).toBe(true);
  expect(call.result?.content[0]?.text).toContain("needs a database");
  expect(call.result?.content[0]?.text).not.toContain("token\":");
  // The other tools work.
  const sent = await callTool(url, "send_test_event", {});
  expect(sent.result?.isError).toBeUndefined();
  expect(channel.messages).toHaveLength(1);
  const read = await callTool(url, "read_judgement", { identity: "x", startTime: "y" });
  expect(payload(read)).toMatchObject({ stored: false });
});
