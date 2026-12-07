// The HTTP endpoint, with a channel that keeps its messages in a list.
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { join } from "node:path";
import type { AddressInfo } from "node:net";

import { afterEach, expect, test, vi } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import type { Event } from "../../src/core/event.ts";
import { alertmanagerFormat } from "../../src/format/alertmanager.ts";
import { checkEvent, createEndpoint, type EndpointOptions } from "../../src/http/endpoint.ts";
import { defaultConfiguration } from "../../src/configuration.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";
import { MemorySessionStore } from "../../src/store/session.ts";
import { MemoryRejectionRecord } from "../../src/store/rejection-record.ts";
import { hashToken, MemoryTokenStore } from "../../src/store/token-store.ts";

const servers: Server[] = [];

// Tokens for the tests only: each one is at least 16 characters long and belongs to no process.
const urgentGetsKnock = defaultConfiguration().rules[0]!;
const TOKEN = "test-token-000001";
const TOKEN_2 = "test-token-000002";
const TOKENS = [TOKEN, TOKEN_2];

// The calls of this file carry the token, unless a test sets its own header or uses the global fetch.
const rawFetch = globalThis.fetch;
const fetch: typeof globalThis.fetch = (input, init) =>
  rawFetch(input, { ...init, headers: { authorization: `Bearer ${TOKEN}`, ...(init?.headers as Record<string, string>) } });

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

async function start(channel: Channel): Promise<string> {
  const server = createEndpoint({ rules: [urgentGetsKnock], tokens: TOKENS, channel, store: new MemoryEventStore() });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function event(values: Partial<Event> = {}): Event {
  return {
    state: "open",
    identity: "event-1",
    startTime: "2026-11-20T08:00:00Z",
    urgent: true,
    ...values,
  };
}

function post(url: string, body: string): Promise<Response> {
  return fetch(`${url}/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

// intents/time-limit-knock.md, check 17
test("the endpoint gives the core the time of the arrival", async () => {
  const fixed = new Date("2026-11-20T08:00:05Z");
  const store = new MemoryEventStore();
  const server = createEndpoint({
    rules: [urgentGetsKnock],
    tokens: TOKENS,
    channel: listChannel(),
    store,
    now: () => fixed,
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const response = await post(url, JSON.stringify(event({ urgent: false })));
  expect(response.status).toBe(200);
  expect(await store.waitingSince(new Date(fixed.getTime() - 1))).toEqual([]);
  expect(await store.waitingSince(fixed)).toEqual([
    { identity: "event-1", startTime: "2026-11-20T08:00:00Z" },
  ]);
});

// intents/alertmanager-format.md, checks 7 to 12, 17 and 18
const formats = {
  alertmanager: alertmanagerFormat({ urgentLabel: "severity", urgentValue: "critical" }),
};

function alertOf(fingerprint: string, severity: string, values: Record<string, unknown> = {}): unknown {
  return {
    status: "firing",
    labels: { severity },
    annotations: {},
    startsAt: `2026-11-20T08:00:0${fingerprint}Z`,
    endsAt: "0001-01-01T00:00:00Z",
    generatorURL: "http://example.invalid",
    fingerprint,
    ...values,
  };
}

function group(...alerts: unknown[]): string {
  return JSON.stringify({ version: "4", alerts });
}

interface Started {
  url: string;
  store: MemoryEventStore;
  lines: string[];
}

async function startWithFormats(channel: Channel, extra: Partial<EndpointOptions> = {}): Promise<Started> {
  const store = new MemoryEventStore();
  const lines: string[] = [];
  const server = createEndpoint({
    rules: [urgentGetsKnock],
    tokens: TOKENS,
    channel,
    store,
    formats,
    writeError: (line) => lines.push(line),
    ...extra,
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, store, lines };
}

function postTo(url: string, path: string, body: string): Promise<Response> {
  return fetch(`${url}${path}`, { method: "POST", body });
}

test("a call in a format gets one judgement for each event", async () => {
  const channel = listChannel();
  const { url } = await startWithFormats(channel);
  const response = await postTo(url, "/events/alertmanager", group(alertOf("1", "critical"), alertOf("2", "warning")));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ messages: ["knock", null], faulty: [] });
  expect(channel.messages).toHaveLength(1);
  expect(channel.messages[0]?.identity).toBe("1");
  expect(channel.messages[0]?.startTime).toBe("2026-11-20T08:00:01Z");
});

// intents/work-item-63.md, check 4
test("a call that is not in the format of its address gets 400 with the reason", async () => {
  const channel = listChannel();
  const { url, store, lines } = await startWithFormats(channel);
  const response = await postTo(url, "/events/alertmanager", JSON.stringify({ version: "3", alerts: [] }));
  expect(response.status).toBe(400);
  const answer = (await response.json()) as { error: string };
  expect(answer.error).toBe('the value version must be "4"');
  expect(channel.messages).toEqual([]);
  expect(await store.waitingSince(new Date("2100-01-01T00:00:00Z"))).toEqual([]);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("/events/alertmanager");
  expect(lines[0]).toBe(`/events/alertmanager: ${answer.error}`);
});

test("a failed knock in a call does not stop the other events", async () => {
  const messages: Message[] = [];
  let calls = 0;
  const channel: Channel = {
    async send(message: Message): Promise<"accepted"> {
      calls += 1;
      if (calls === 1) {
        throw new Error("down");
      }
      messages.push(message);
      return "accepted";
    },
  };
  const { url } = await startWithFormats(channel);
  const body = group(alertOf("1", "critical"), alertOf("2", "critical"));
  const first = await postTo(url, "/events/alertmanager", body);
  expect(first.status).toBe(500);
  expect(await first.json()).toEqual({ error: "the channel failed" });
  expect(messages.map((message) => message.identity)).toEqual(["2"]);
  const second = await postTo(url, "/events/alertmanager", body);
  expect(second.status).toBe(200);
  expect(await second.json()).toEqual({ messages: ["knock", null], faulty: [] });
  expect(messages.map((message) => message.identity)).toEqual(["2", "1"]);
});

test("the events of one call have one time of arrival", async () => {
  let tick = 0;
  const { url, store } = await startWithFormats(listChannel(), {
    now: () => new Date(Date.UTC(2026, 10, 20, 8, 0, 5 + tick++)),
  });
  const response = await postTo(url, "/events/alertmanager", group(alertOf("1", "warning"), alertOf("2", "warning")));
  expect(response.status).toBe(200);
  const first = new Date(Date.UTC(2026, 10, 20, 8, 0, 5));
  expect(await store.waitingSince(new Date(first.getTime() - 1))).toEqual([]);
  expect(await store.waitingSince(first)).toHaveLength(2);
});

test("an unknown format or another method gets an error", async () => {
  const { url } = await startWithFormats(listChannel());
  expect((await postTo(url, "/events/other", group())).status).toBe(404);
  expect((await postTo(url, "/events/constructor", group())).status).toBe(404);
  expect((await fetch(`${url}/events/alertmanager`)).status).toBe(405);
});

test("a faulty alert does not cost the knock of another alert", async () => {
  const channel = listChannel();
  const { url, lines } = await startWithFormats(channel);
  const response = await postTo(url, "/events/alertmanager", group("text", alertOf("2", "critical")));
  expect(response.status).toBe(200);
  const answer = (await response.json()) as { messages: unknown; faulty: Array<{ position: number }> };
  expect(answer.messages).toEqual(["knock"]);
  expect(answer.faulty).toHaveLength(1);
  expect(answer.faulty[0]?.position).toBe(1);
  expect(channel.messages.map((message) => message.identity)).toEqual(["2"]);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("/events/alertmanager");
  expect(lines[0]).toContain("1");
});

test("with no writeError the line goes to the error output", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { url } = await startWithFormats(listChannel(), { writeError: undefined });
    const response = await postTo(url, "/events/alertmanager", "[]");
    expect(response.status).toBe(400);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]?.[0])).toContain("/events/alertmanager");
  } finally {
    spy.mockRestore();
  }
});

test("a failed knock does not hide a faulty alert", async () => {
  const channel: Channel = {
    async send(): Promise<"accepted"> {
      throw new Error("down");
    },
  };
  const { url, lines } = await startWithFormats(channel);
  const response = await postTo(url, "/events/alertmanager", group("text", alertOf("2", "critical")));
  expect(response.status).toBe(500);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("1");
});

// intents/http-endpoint.md, check 1
test("an urgent event gets a knock through the endpoint", async () => {
  const channel = listChannel();
  const url = await start(channel);
  const response = await post(url, JSON.stringify(event()));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ message: "knock" });
  expect(channel.messages).toHaveLength(1);
  expect(channel.messages[0]?.level).toBe("knock");
  expect(channel.messages[0]?.identity).toBe("event-1");
  expect(channel.messages[0]?.startTime).toBe("2026-11-20T08:00:00Z");
});

// intents/http-endpoint.md, check 2
test("an event that no rule matches gets no message", async () => {
  const channel = listChannel();
  const url = await start(channel);
  const response = await post(url, JSON.stringify(event({ urgent: false })));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ message: null });
  expect(channel.messages).toEqual([]);
});

// intents/http-endpoint.md, check 3
test("a missing value gets an error and starts nothing", async () => {
  for (const name of ["state", "identity", "startTime", "urgent"]) {
    const channel = listChannel();
    const url = await start(channel);
    const body: Record<string, unknown> = { ...event() };
    delete body[name];
    const response = await post(url, JSON.stringify(body));
    expect(response.status).toBe(400);
    const answer = (await response.json()) as { error: string };
    expect(answer.error).toContain(name);
    expect(channel.messages).toEqual([]);
  }
});

// intents/http-endpoint.md, check 4
test("a wrong value gets an error and starts nothing", async () => {
  const wrong: unknown[] = [
    { ...event(), state: "pending" },
    { ...event(), identity: "" },
    { ...event(), startTime: 20261120 },
    { ...event(), urgent: "true" },
  ];
  for (const body of wrong) {
    const channel = listChannel();
    const url = await start(channel);
    const response = await post(url, JSON.stringify(body));
    expect(response.status).toBe(400);
    expect(channel.messages).toEqual([]);
  }
});

// intents/http-endpoint.md, check 5
test("a body that is not JSON gets an error", async () => {
  const channel = listChannel();
  const url = await start(channel);
  const response = await post(url, "{not json");
  expect(response.status).toBe(400);
  expect(channel.messages).toEqual([]);
});

// intents/http-endpoint.md, check 6
test("a body that is too large gets an error", async () => {
  const channel = listChannel();
  const url = await start(channel);
  const response = await post(
    url,
    JSON.stringify({ ...event(), filler: "x".repeat(1024 * 1024 + 1) }),
  );
  expect(response.status).toBe(413);
  expect(channel.messages).toEqual([]);
});

// intents/http-endpoint.md, check 7
test("another path or another method gets an error", async () => {
  const url = await start(listChannel());
  expect((await fetch(`${url}/other`, { method: "POST", body: "{}" })).status).toBe(404);
  expect((await fetch(`${url}/events`)).status).toBe(405);
  expect((await fetch(`${url}/events`, { method: "PUT", body: "{}" })).status).toBe(405);
});

// intents/http-endpoint.md, check 8
test("a failure of the channel does not stop the endpoint", async () => {
  let fail = true;
  const messages: Message[] = [];
  const channel: Channel = {
    async send(message: Message): Promise<"accepted"> {
      if (fail) {
        throw new Error("the channel failed");
      }
      messages.push(message);
      return "accepted";
    },
  };
  const url = await start(channel);
  expect((await post(url, JSON.stringify(event()))).status).toBe(500);
  fail = false;
  expect((await post(url, JSON.stringify(event()))).status).toBe(200);
  expect(messages).toHaveLength(1);
});

// intents/http-endpoint.md, check 11
test("a value outside the four is not passed to the core", async () => {
  const channel = listChannel();
  const url = await start(channel);
  const response = await post(url, JSON.stringify({ ...event(), extra: "value" }));
  expect(response.status).toBe(200);
  expect(channel.messages).toHaveLength(1);
  const checked = checkEvent({ ...event(), extra: "value" });
  expect(checked).toStrictEqual({ event: event() });
});

const RESULT = {
  identity: "event-1",
  startTime: "2026-11-20T08:00:00Z",
  inconclusive: true,
  text: "the text of the result",
};

function postResult(url: string, body: string): Promise<Response> {
  return fetch(`${url}/results`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

// intents/agent-result.md, check 12
test("a result gets its judgement through the endpoint", async () => {
  const channel = listChannel();
  const url = await start(channel);
  await post(url, JSON.stringify(event({ urgent: false })));
  const response = await postResult(url, JSON.stringify(RESULT));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ message: "knock" });
  expect(channel.messages).toEqual([
    {
      level: "knock",
      identity: "event-1",
      startTime: "2026-11-20T08:00:00Z",
      rule: "the result is marked as inconclusive",
      text: "the text of the result",
    },
  ]);
});

// intents/agent-result.md, check 13
test("a result with a missing or wrong value gets an error", async () => {
  const channel = listChannel();
  const url = await start(channel);
  await post(url, JSON.stringify(event({ urgent: false })));
  const without = (name: string): Record<string, unknown> => {
    const { [name]: _dropped, ...rest } = RESULT as Record<string, unknown>;
    return rest;
  };
  const bodies: Array<[string, Record<string, unknown>]> = [
    ["identity", without("identity")],
    ["startTime", without("startTime")],
    ["inconclusive", without("inconclusive")],
    ["text", without("text")],
    ["inconclusive", { ...RESULT, inconclusive: "true" }],
    ["text", { ...RESULT, text: "" }],
  ];
  for (const [name, body] of bodies) {
    const response = await postResult(url, JSON.stringify(body));
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toContain(name);
  }
  expect(channel.messages).toEqual([]);
});

// intents/agent-result.md, check 14
test("a result for an event that is not known gets null and one line", async () => {
  const channel = listChannel();
  const lines: string[] = [];
  const server = createEndpoint({
    rules: [urgentGetsKnock],
    tokens: TOKENS,
    channel,
    store: new MemoryEventStore(),
    writeError: (line) => lines.push(line),
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const response = await postResult(url, JSON.stringify(RESULT));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ message: null });
  expect(channel.messages).toEqual([]);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("event-1");
  expect(lines[0]).toContain("2026-11-20T08:00:00Z");
});

// intents/agent-result.md, check 15
test("a failed message of a result gets the answer 500", async () => {
  let fail = true;
  const messages: Message[] = [];
  const channel: Channel = {
    async send(message: Message): Promise<"accepted"> {
      if (fail) {
        fail = false;
        throw new Error("the channel failed");
      }
      messages.push(message);
      return "accepted";
    },
  };
  const url = await start(channel);
  fail = false;
  await post(url, JSON.stringify(event({ urgent: false })));
  fail = true;
  const first = await postResult(url, JSON.stringify(RESULT));
  expect(first.status).toBe(500);
  expect(await first.json()).toEqual({ error: "the channel failed" });
  const second = await postResult(url, JSON.stringify(RESULT));
  expect(second.status).toBe(200);
  expect(await second.json()).toEqual({ message: "knock" });
  expect(messages).toHaveLength(1);
});

// intents/agent-result.md, check 16
test("another method on the address of results gets an error", async () => {
  const url = await start(listChannel());
  expect((await fetch(`${url}/results`)).status).toBe(405);
});

// intents/agent-result.md, check 22
test("a result with a body that is not JSON or too large gets an error", async () => {
  const channel = listChannel();
  const url = await start(channel);
  await post(url, JSON.stringify(event({ urgent: false })));
  expect((await postResult(url, "{not json")).status).toBe(400);
  const large = await postResult(url, JSON.stringify({ ...RESULT, filler: "x".repeat(1024 * 1024 + 1) }));
  expect(large.status).toBe(413);
  expect(channel.messages).toEqual([]);
});

// intents/event-repeats.md, check 9
test("a repeat of an open event gets the answer null", async () => {
  const channel = listChannel();
  const url = await start(channel);
  const first = await post(url, JSON.stringify(event()));
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({ message: "knock" });
  const second = await post(url, JSON.stringify(event()));
  expect(second.status).toBe(200);
  expect(await second.json()).toEqual({ message: null });
  expect(channel.messages).toHaveLength(1);
});

const STEP = {
  identity: "event-1",
  startTime: "2026-11-20T08:00:00Z",
  call: "read the log",
  output: "disk is full",
};

function postStep(url: string, body: string): Promise<Response> {
  return fetch(`${url}/steps`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

async function startWithStore(
  channel: Channel,
  extra: Partial<EndpointOptions> = {},
): Promise<{ url: string; store: MemoryEventStore }> {
  const store = new MemoryEventStore();
  const server = createEndpoint({ rules: [urgentGetsKnock], tokens: TOKENS, channel, store, ...extra });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, store };
}

// intents/work-item-67.md, check 7
test("a step is stored through the endpoint", async () => {
  const channel = listChannel();
  const { url, store } = await startWithStore(channel);
  await post(url, JSON.stringify(event({ urgent: false })));
  const response = await postStep(url, JSON.stringify(STEP));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ known: true });
  expect(channel.messages).toEqual([]);
  expect(await store.steps("event-1", STEP.startTime)).toEqual([
    { call: "read the log", output: "disk is full" },
  ]);
});

// intents/work-item-67.md, check 8
test("a step for an event that is not known gets one line", async () => {
  const channel = listChannel();
  const lines: string[] = [];
  const { url, store } = await startWithStore(channel, { writeError: (line) => lines.push(line) });
  const response = await postStep(url, JSON.stringify(STEP));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ known: false });
  expect(channel.messages).toEqual([]);
  expect(await store.steps("event-1", STEP.startTime)).toEqual([]);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("event-1");
  expect(lines[0]).toContain("2026-11-20T08:00:00Z");
});

// intents/work-item-67.md, check 9
test("a step with a missing or wrong value gets an error", async () => {
  const channel = listChannel();
  const { url, store } = await startWithStore(channel);
  await post(url, JSON.stringify(event({ urgent: false })));
  const without = (name: string): Record<string, unknown> => {
    const { [name]: _dropped, ...rest } = STEP as Record<string, unknown>;
    return rest;
  };
  const bodies: Array<[string, Record<string, unknown>]> = [
    ["identity", without("identity")],
    ["startTime", without("startTime")],
    ["call", without("call")],
    ["output", without("output")],
    ["output", { ...STEP, output: 5 }],
    ["call", { ...STEP, call: "" }],
  ];
  for (const [name, body] of bodies) {
    const response = await postStep(url, JSON.stringify(body));
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toContain(name);
  }
  expect(await store.steps("event-1", STEP.startTime)).toEqual([]);
  const empty = await postStep(url, JSON.stringify({ ...STEP, output: "" }));
  expect(empty.status).toBe(200);
  expect(await store.steps("event-1", STEP.startTime)).toEqual([{ call: "read the log", output: "" }]);
});

// intents/work-item-67.md, check 10
test("another method, a body that is not JSON, and a body too large on the address of steps get an error", async () => {
  const { url, store } = await startWithStore(listChannel());
  await post(url, JSON.stringify(event({ urgent: false })));
  expect((await fetch(`${url}/steps`)).status).toBe(405);
  expect((await postStep(url, "{not json")).status).toBe(400);
  const large = await postStep(url, JSON.stringify({ ...STEP, filler: "x".repeat(1024 * 1024 + 1) }));
  expect(large.status).toBe(413);
  expect(await store.steps("event-1", STEP.startTime)).toEqual([]);
});

// intents/work-item-67.md, check 11
test("a knock from a result through the endpoint holds the steps", async () => {
  const channel = listChannel();
  const { url } = await startWithStore(channel);
  await post(url, JSON.stringify(event({ urgent: false })));
  await postStep(url, JSON.stringify(STEP));
  await postStep(url, JSON.stringify({ ...STEP, call: "list the files", output: "" }));
  await postResult(url, JSON.stringify(RESULT));
  expect(channel.messages).toHaveLength(1);
  expect(channel.messages[0]?.steps).toEqual([
    { call: "read the log", output: "disk is full" },
    { call: "list the files", output: "" },
  ]);
});

// intents/work-item-68.md, checks 3 to 7
const PATHS = ["/events", "/events/alertmanager", "/results", "/steps"];
const BODIES: Record<string, string> = {
  "/events": JSON.stringify(event()),
  "/events/alertmanager": group(alertOf("1", "critical")),
  "/results": JSON.stringify(RESULT),
  "/steps": JSON.stringify(STEP),
};

function call(
  url: string,
  path: string,
  headers: Record<string, string>,
  body = "{}",
  method = "POST",
): Promise<Response> {
  return rawFetch(`${url}${path}`, { method, headers, body: method === "POST" ? body : undefined });
}

test("a call with no valid token gets 401 and starts nothing", async () => {
  const channel = listChannel();
  const { url, store, lines } = await startWithFormats(channel);
  const headers: Array<Record<string, string>> = [
    {},
    { authorization: "Basic dGVzdDp0ZXN0" },
    { authorization: `Basic ${TOKEN}` },
    { authorization: "Bearer" },
    { authorization: "Bearer " },
    { authorization: "Bearer test-token-999999" },
    { authorization: TOKEN },
  ];
  for (const path of PATHS) {
    for (const header of headers) {
      const response = await call(url, path, header, BODIES[path]);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
      expect(await response.json()).toEqual({ error: "a valid token is needed" });
    }
  }
  expect(lines).toHaveLength(PATHS.length * headers.length);
  expect(channel.messages).toEqual([]);
  expect(await store.waitingSince(new Date(Date.now() + 1000))).toEqual([]);
});

test("the token is checked before the address and the method", async () => {
  const { url } = await startWithFormats(listChannel());
  const none = {};
  const good = { authorization: `Bearer ${TOKEN}` };
  expect((await call(url, "/other", none)).status).toBe(401);
  expect((await call(url, "/events/unknown", none)).status).toBe(401);
  expect((await call(url, "/events", none, "", "GET")).status).toBe(401);
  expect((await call(url, "/events", none, "", "PUT")).status).toBe(401);
  expect((await call(url, "/other", good)).status).toBe(404);
  expect((await call(url, "/events", good, "", "GET")).status).toBe(405);
});

test("a call with a valid token is accepted", async () => {
  const channel = listChannel();
  const { url } = await startWithFormats(channel);
  await call(url, "/events", { authorization: `Bearer ${TOKEN}` }, JSON.stringify(event({ urgent: false })));
  for (const token of TOKENS) {
    for (const path of PATHS) {
      const response = await call(url, path, { authorization: `bearer  ${token} ` }, BODIES[path]);
      expect(response.status).toBe(200);
    }
  }
  expect(channel.messages.length).toBeGreaterThan(0);
});

test("a rejected call gives one line with no token", async () => {
  const channel = listChannel();
  const { url, lines } = await startWithFormats(channel);
  const sent = "test-token-999999";
  await call(url, "/events", {}, "{}");
  await call(url, "/events/alertmanager", { authorization: `Bearer ${sent}` }, "{}");
  await call(url, "/results", {}, "{not json");
  const large = await call(url, "/steps", {}, JSON.stringify({ filler: "x".repeat(1024 * 1024 + 1) }));
  expect(large.status).toBe(401);
  expect((await call(url, "/events", {}, "{not json")).status).toBe(401);
  expect(lines).toEqual([
    "POST /events: no token",
    "POST /events/alertmanager: unknown token",
    "POST /results: no token",
    "POST /steps: no token",
    "POST /events: no token",
  ]);
  for (const line of lines) {
    expect(line).not.toContain(sent);
    for (const token of TOKENS) {
      expect(line).not.toContain(token);
    }
  }
});

test("a token of another length is rejected", async () => {
  const { url, lines } = await startWithFormats(listChannel());
  for (const token of ["a", "x".repeat(5000), `${TOKEN}0`, TOKEN.slice(0, -1)]) {
    const response = await call(url, "/events", { authorization: `Bearer ${token}` }, JSON.stringify(event()));
    expect(response.status).toBe(401);
  }
  expect(lines).toHaveLength(4);
  const source = await readFile(join(import.meta.dirname, "../../src/http/endpoint.ts"), "utf8");
  expect(source).toContain("timingSafeEqual");
});

test("the path in the line of a rejected call is cut to 200 characters", async () => {
  const { url, lines } = await startWithFormats(listChannel());
  const res = await call(url, `/${"a".repeat(5000)}`, {}, "{}");
  expect(res.status).toBe(401);
  expect(lines).toEqual([`POST /${"a".repeat(199)}: no token`]);
});

// intents/work-item-110.md, checks 1 to 3 and 9
test("a rejected call gives a row with its method, path and reason and no team", async () => {
  const rejections = new MemoryRejectionRecord();
  const now = new Date("2026-11-20T08:00:00Z");
  const { url } = await startWithStore(listChannel(), { rejections, writeError: () => {}, now: () => now });
  const body = JSON.stringify(event({ identity: "SECRET-BODY" }));
  await rawFetch(`${url}/events?x=1`, { method: "POST", body });
  await rawFetch(`${url}/steps`, { method: "POST", headers: { authorization: "Bearer test-token-999999" }, body });
  const rows = await rejections.rejectedCalls();
  expect(rows).toEqual([
    { team: null, at: now, method: "POST", path: "/events", reason: "no token" },
    { team: null, at: now, method: "POST", path: "/steps", reason: "unknown token" },
  ]);
  // Never a token and never the body.
  expect(JSON.stringify(rows)).not.toContain("test-token-999999");
  expect(JSON.stringify(rows)).not.toContain("SECRET-BODY");
});

test("a failed write of the row of a rejected call changes neither the answer nor the line", async () => {
  const failing = new MemoryRejectionRecord();
  failing.rejectedCall = async () => {
    throw new Error("the write failed");
  };
  const withRecord: string[] = [];
  const without: string[] = [];
  const a = await startWithStore(listChannel(), { rejections: failing, writeError: (line) => withRecord.push(line) });
  const b = await startWithStore(listChannel(), { writeError: (line) => without.push(line) });
  const first = await rawFetch(`${a.url}/events`, { method: "POST", body: "{}" });
  const second = await rawFetch(`${b.url}/events`, { method: "POST", body: "{}" });
  expect(first.status).toBe(401);
  expect(second.status).toBe(401);
  expect(await first.json()).toEqual(await second.json());
  expect(first.headers.get("www-authenticate")).toBe("Bearer");
  expect(without).toEqual(["POST /events: no token"]);
  expect(withRecord[0]).toBe("POST /events: no token");
});

test("a call that names an unknown event gives a row", async () => {
  const rejections = new MemoryRejectionRecord();
  const now = new Date("2026-11-20T08:00:00Z");
  const sessions = new MemorySessionStore();
  await sessions.bind("s-unknown", { identity: "gone-event", startTime: STEP.startTime });
  const { url } = await startWithStore(listChannel(), { rejections, sessions, writeError: () => {}, now: () => now });
  await postStep(url, JSON.stringify(STEP));
  await postResult(url, JSON.stringify(RESULT));
  const hookBody = (extra: Record<string, unknown>): string =>
    JSON.stringify({ session_id: "s-unknown", transcript_path: "t", cwd: "/w", permission_mode: "default", ...extra });
  await fetch(`${url}/claude-code`, {
    method: "POST",
    body: hookBody({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: {}, tool_response: "ok", tool_use_id: "u" }),
  });
  await fetch(`${url}/claude-code`, {
    method: "POST",
    body: hookBody({ hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: "done" }),
  });
  const { unknownEventCalls } = await rejections.rows();
  expect(unknownEventCalls).toEqual([
    { team: "first", at: now, identity: STEP.identity, startTime: STEP.startTime, kind: "step" },
    { team: "first", at: now, identity: RESULT.identity, startTime: RESULT.startTime, kind: "result" },
    { team: "first", at: now, identity: "gone-event", startTime: STEP.startTime, kind: "step" },
    { team: "first", at: now, identity: "gone-event", startTime: STEP.startTime, kind: "result" },
  ]);
});

test("with no record the endpoint answers and writes as before", async () => {
  const lines: string[] = [];
  const { url } = await startWithStore(listChannel(), { writeError: (line) => lines.push(line) });
  expect((await rawFetch(`${url}/events`, { method: "POST", body: "{}" })).status).toBe(401);
  expect(await (await postStep(url, JSON.stringify(STEP))).json()).toEqual({ known: false });
  expect(await (await postResult(url, JSON.stringify(RESULT))).json()).toEqual({ message: null });
  expect(lines).toHaveLength(3);
  expect(lines[0]).toBe("POST /events: no token");
});

// intents/work-item-113.md, check 9
test("the other addresses are unchanged by the MCP address", async () => {
  const channel = listChannel();
  const url = await start(channel);
  expect((await fetch(`${url}/events`)).status).toBe(405);
  expect((await fetch(`${url}/mcp-other`, { method: "POST", body: "{}" })).status).toBe(404);
  expect((await fetch(`${url}/mcp/extra`, { method: "POST", body: "{}" })).status).toBe(404);
  expect((await post(url, JSON.stringify(event()))).status).toBe(200);
  expect(channel.messages).toHaveLength(1);
  // The MCP address checks the token like the other addresses.
  expect((await rawFetch(`${url}/mcp`, { method: "POST", body: "{}" })).status).toBe(401);
});

// intents/work-item-114.md, check 7
test("stored tokens and tokens of the setting are both valid and no token leaks", async () => {
  const stored = "stored-token-0000001";
  const tokenStore = new MemoryTokenStore();
  await tokenStore.add(hashToken(stored), "detector", new Date());
  const lines: string[] = [];
  const rejections = new MemoryRejectionRecord();
  const channel = listChannel();
  const { url } = await startWithStore(channel, { tokenStore, rejections, writeError: (line) => lines.push(line) });
  const body = JSON.stringify(event());
  const send = (token: string | undefined, path = "/events", text = body): Promise<Response> =>
    rawFetch(`${url}${path}`, {
      method: "POST",
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
      body: text,
    });
  // Both kinds work, on /events and on the other addresses.
  expect((await send(TOKEN)).status).toBe(200);
  expect((await send(stored, "/events")).status).toBe(200);
  expect((await send(stored, "/steps", JSON.stringify({ ...STEP }))).status).toBe(200);
  expect(channel.messages).toHaveLength(1);
  // An unknown token, a token with a changed end and a missing token get 401, a line and a row.
  const unknown = "unknown-token-00000001";
  for (const token of [unknown, `${stored}0`, stored.slice(0, -1), undefined]) {
    const response = await send(token);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
  }
  expect(lines).toEqual([
    "POST /events: unknown token",
    "POST /events: unknown token",
    "POST /events: unknown token",
    "POST /events: no token",
  ]);
  const rows = await rejections.rejectedCalls();
  expect(rows.map((row) => row.reason)).toEqual(["unknown token", "unknown token", "unknown token", "no token"]);
  const text = JSON.stringify([lines, rows]);
  for (const token of [unknown, stored, TOKEN, TOKEN_2, hashToken(stored)]) {
    expect(text).not.toContain(token);
  }
  const source = await readFile(join(import.meta.dirname, "../../src/http/endpoint.ts"), "utf8");
  expect(source).toContain("timingSafeEqual");
});
