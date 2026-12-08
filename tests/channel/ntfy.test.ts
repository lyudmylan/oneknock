// The ntfy channel. intents/work-item-105.md, checks 1 to 6. The tests use a server in this process.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, expect, test } from "vitest";

import { NtfyChannel } from "../../src/channel/ntfy.ts";
import { RetryChannel } from "../../src/channel/retry.ts";
import type { Message } from "../../src/core/channel.ts";

// Values for the tests only: they belong to no phone.
const TOPIC = "test-topic-0123";
const TOKEN = "tk_testtoken0123456789";

const knock: Message = {
  level: "knock",
  identity: "event-1",
  startTime: "2026-11-20T08:00:00Z",
  rule: "a rule",
  text: "SECRET RESULT TEXT",
  steps: [{ call: "SECRET CALL", output: "SECRET OUTPUT" }],
};
const quiet: Message = { level: "quiet message", identity: "event-2", startTime: "2026-11-20T09:00:00Z", rule: "a rule", text: "SECRET QUIET" };

interface Received {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingMessage["headers"];
  raw: string;
  json: Record<string, unknown>;
}

const servers: Server[] = [];

/** A test server: each request goes to the handler, with its parsed body. */
async function serve(
  handler: (received: Received, response: ServerResponse, count: number) => void,
): Promise<{ address: string; received: Received[] }> {
  const received: Received[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const item: Received = {
        method: request.method,
        url: request.url,
        headers: request.headers,
        raw,
        json: JSON.parse(raw) as Record<string, unknown>,
      };
      received.push(item);
      handler(item, response, received.length);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, received };
}

function ok(_received: Received, response: ServerResponse): void {
  response.statusCode = 200;
  response.end('{"id":"x","time":1}');
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

function channelFor(address: string, token?: string): NtfyChannel {
  return new NtfyChannel({ server: address, topic: TOPIC, token });
}

test("a knock has the priority 5 and a quiet message has the priority 2", async () => {
  const { address, received } = await serve(ok);
  const channel = channelFor(address);
  expect(await channel.send(knock)).toBe("accepted");
  expect(await channel.send(quiet)).toBe("accepted");
  expect(received).toHaveLength(2);
  for (const item of received) {
    expect(item.method).toBe("POST");
    expect(item.url).toBe("/");
    expect(item.json["topic"]).toBe(TOPIC);
  }
  expect(received[0]?.json["priority"]).toBe(5);
  expect(received[1]?.json["priority"]).toBe(2);
  // The address with a slash at its end gives the same root address.
  const slash = await serve(ok);
  expect(await channelFor(`${slash.address}/`).send(knock)).toBe("accepted");
  expect(slash.received[0]?.url).toBe("/");
});

test("the text names the event, the level and the reason", async () => {
  const { address, received } = await serve(ok);
  const channel = channelFor(address);
  await channel.send(knock);
  await channel.send(quiet);
  const [first, second] = received.map((item) => `${String(item.json["title"])}\n${String(item.json["message"])}`);
  for (const text of ["event-1", "2026-11-20T08:00:00Z", "a knock", "a rule"]) {
    expect(first).toContain(text);
  }
  for (const text of ["event-2", "2026-11-20T09:00:00Z", "a quiet message", "a rule"]) {
    expect(second).toContain(text);
  }
});

test("the push holds no text of the result and no step", async () => {
  const { address, received } = await serve(ok);
  await channelFor(address, TOKEN).send(knock);
  await channelFor(address).send(quiet);
  expect(received).toHaveLength(2);
  for (const item of received) {
    expect(Object.keys(item.json).sort()).toEqual(["message", "priority", "title", "topic"]);
    expect(item.raw).not.toContain("SECRET");
    expect(Buffer.byteLength(item.raw, "utf8")).toBeLessThan(1000);
  }
});

test("the token goes in the authorization header only when it is set", async () => {
  const { address, received } = await serve(ok);
  await channelFor(address, TOKEN).send(knock);
  await channelFor(address).send(knock);
  await channelFor(address, "").send(knock);
  expect(received[0]?.headers["authorization"]).toBe(`Bearer ${TOKEN}`);
  expect(received[1]?.headers["authorization"]).toBeUndefined();
  expect(received[2]?.headers["authorization"]).toBeUndefined();
  // The token never stands in the body.
  expect(received[0]?.raw).not.toContain(TOKEN);
});

test("the answer is accepted for a status 2xx and failed for the rest", async () => {
  for (const [status, answer] of [
    [200, "accepted"],
    [201, "accepted"],
    [204, "accepted"],
    [301, "failed"],
    [400, "failed"],
    [401, "failed"],
    [429, "failed"],
    [500, "failed"],
  ] as const) {
    const { address } = await serve((_received, response) => {
      response.statusCode = status;
      response.end();
    });
    expect(await channelFor(address).send(knock), String(status)).toBe(answer);
  }
  // A refused connection: a server that was closed.
  const { address } = await serve(ok);
  const server = servers.pop() as Server;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  expect(await channelFor(address).send(knock)).toBe("failed");
  // A network error: an address that no one can reach.
  expect(await new NtfyChannel({ server: "http://127.0.0.1:1", topic: TOPIC }).send(knock)).toBe("failed");
});

test("a redirect is failed and is not followed", async () => {
  const target = await serve(ok);
  const { address } = await serve((_received, response) => {
    response.statusCode = 301;
    response.setHeader("location", `${target.address}/`);
    response.end();
  });
  expect(await channelFor(address).send(knock)).toBe("failed");
  expect(target.received).toHaveLength(0);
});

test("the tries and the time limit of the earlier work item apply to the push", async () => {
  const lines: string[] = [];
  const wrap = (address: string, timeLimitMs: number): RetryChannel =>
    new RetryChannel(channelFor(address, TOKEN), {
      tries: 3,
      waitMs: 0,
      timeLimitMs,
      writeError: (line) => lines.push(line),
    });
  const once = await serve((_received, response, count) => {
    response.statusCode = count === 1 ? 500 : 200;
    response.end();
  });
  expect(await wrap(once.address, 2000).send(knock)).toBe("accepted");
  expect(once.received).toHaveLength(2);
  expect(lines).toHaveLength(1);
  expect(lines.join("\n")).not.toContain("SECRET");
  expect(lines.join("\n")).not.toContain(TOKEN);
  // A server that never answers.
  const silent = await serve(() => undefined);
  expect(await wrap(silent.address, 50).send(knock)).toBe("failed");
  expect(silent.received).toHaveLength(3);
});

// intents/work-item-122.md, check 6
test("an aborted signal ends the push", async () => {
  // A server that takes the request and never answers.
  const silent = await serve(() => undefined);
  const controller = new AbortController();
  const started = Date.now();
  const answer = channelFor(silent.address, TOKEN).send(knock, controller.signal);
  await new Promise((resolve) => setTimeout(resolve, 50));
  controller.abort(new Error("the write passed its time limit"));
  expect(await answer).toBe("failed");
  expect(Date.now() - started).toBeLessThan(2000);
  // A signal that is aborted before the push sends no request.
  const before = await serve(ok);
  expect(await channelFor(before.address).send(knock, AbortSignal.abort())).toBe("failed");
  expect(before.received).toHaveLength(0);
});
