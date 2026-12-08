// The Bark channel. intents/work-item-104.md, checks 1 to 6. The tests use a server in this process.
import { createDecipheriv } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, expect, test } from "vitest";

import { BarkChannel, MAX_PLAIN_BYTES } from "../../src/channel/bark.ts";
import { RetryChannel } from "../../src/channel/retry.ts";
import type { Message } from "../../src/core/channel.ts";

// Values for the tests only: they belong to no phone.
const KEY = "0123456789abcdef";
const DEVICE_KEY = "test-device-key";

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
  raw: string;
  json: Record<string, string>;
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
      const item: Received = { method: request.method, url: request.url, raw, json: JSON.parse(raw) as Record<string, string> };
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
  response.end("{}");
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

function decrypt(received: Received): Record<string, string> {
  const decipher = createDecipheriv("aes-128-cbc", Buffer.from(KEY, "utf8"), Buffer.from(received.json["iv"] ?? "", "utf8"));
  const plain = Buffer.concat([decipher.update(Buffer.from(received.json["ciphertext"] ?? "", "base64")), decipher.final()]);
  return JSON.parse(plain.toString("utf8")) as Record<string, string>;
}

function channelFor(address: string): BarkChannel {
  return new BarkChannel({ server: address, deviceKey: DEVICE_KEY, key: KEY });
}

test("a knock is a push of the level critical and a quiet message is passive", async () => {
  const { address, received } = await serve(ok);
  const channel = channelFor(address);
  expect(await channel.send(knock)).toBe("accepted");
  expect(await channel.send(quiet)).toBe("accepted");
  expect(received.map((item) => [item.method, item.url])).toEqual([
    ["POST", "/push"],
    ["POST", "/push"],
  ]);
  const [first, second] = received.map(decrypt);
  expect(first?.["level"]).toBe("critical");
  expect(first?.["call"]).toBe("1");
  expect(first?.["group"]).toBe("oneknock");
  expect(first?.["body"]).toContain("SECRET RESULT TEXT");
  expect(first?.["body"]).toContain("SECRET CALL");
  expect(first?.["body"]).toContain("SECRET OUTPUT");
  expect(second?.["level"]).toBe("passive");
  expect(second).not.toHaveProperty("call");
  expect(second?.["body"]).toContain("SECRET QUIET");
});

test("the server sees no text of the result and no step", async () => {
  const { address, received } = await serve(ok);
  await channelFor(address).send(knock);
  const item = received[0];
  expect(Object.keys(item?.json ?? {}).sort()).toEqual(["ciphertext", "device_key", "iv"]);
  expect(item?.json["device_key"]).toBe(DEVICE_KEY);
  for (const secret of ["SECRET", "event-1", "critical", "knock", "a rule", "2026-11-20"]) {
    expect(item?.raw, secret).not.toContain(secret);
  }
  // The raw body is not readable after a Base64 decoding either.
  expect(Buffer.from(item?.json["ciphertext"] ?? "", "base64").toString("latin1")).not.toContain("SECRET");
  expect(item?.raw).not.toContain(KEY);
});

test("the content decrypts with the key and each push has its own iv", async () => {
  const { address, received } = await serve(ok);
  const channel = channelFor(address);
  await channel.send(knock);
  await channel.send(knock);
  const [first, second] = received;
  expect(first?.json["iv"]).toHaveLength(16);
  expect(Buffer.from(first?.json["iv"] ?? "", "utf8")).toHaveLength(16);
  expect(first?.json["iv"]).not.toBe(second?.json["iv"]);
  expect(first?.json["ciphertext"]).not.toBe(second?.json["ciphertext"]);
  expect(first && decrypt(first)).toEqual(second && decrypt(second));
  expect(first && decrypt(first)).toMatchObject({ level: "critical", title: "oneknock: a knock" });
  // The wrong key does not decrypt it.
  const wrong = createDecipheriv("aes-128-cbc", Buffer.from("fedcba9876543210"), Buffer.from(first?.json["iv"] ?? ""));
  expect(() => {
    const plain = Buffer.concat([wrong.update(Buffer.from(first?.json["ciphertext"] ?? "", "base64")), wrong.final()]);
    JSON.parse(plain.toString("utf8"));
  }).toThrow();
});

test("an evidence over the limit is cut and the push says so", async () => {
  const { address, received } = await serve(ok);
  const channel = channelFor(address);
  const steps = Array.from({ length: 40 }, (_, index) => ({ call: `call ${index}`, output: "o".repeat(300) }));
  // 1: the steps go first, the text stays.
  expect(await channel.send({ ...knock, text: "the text stays", steps })).toBe("accepted");
  // 2: the text is cut when no step is left to cut.
  expect(await channel.send({ ...knock, text: "t".repeat(9000), steps })).toBe("accepted");
  // 3: a text over the limit with no step.
  expect(await channel.send({ ...knock, text: "é😀".repeat(5000), steps: undefined })).toBe("accepted");
  // 4: an identity over the limit.
  expect(await channel.send({ ...knock, identity: "i".repeat(9000), text: undefined, steps: undefined })).toBe("accepted");
  // 5: a push under the limit is not cut.
  expect(await channel.send(knock)).toBe("accepted");
  const plains = received.map(decrypt);
  expect(plains).toHaveLength(5);
  for (const [index, plain] of plains.entries()) {
    expect(plain["level"]).toBe("critical");
    if (index < 4) {
      expect(plain["title"]).toContain("(cut)");
      expect(plain["body"]).toContain("[cut");
      expect(Buffer.byteLength(JSON.stringify(plain), "utf8")).toBeLessThanOrEqual(MAX_PLAIN_BYTES);
    } else {
      expect(plain["title"]).not.toContain("(cut)");
    }
  }
  expect(plains[0]?.["body"]).toContain("the text stays");
  expect(plains[0]?.["body"]).toContain("call 0");
  expect(plains[0]?.["body"]).not.toContain("call 39");
  expect(plains[0]?.["body"]).toMatch(/steps left out/);
  expect(plains[1]?.["body"]).toContain("the text is cut");
  expect(plains[1]?.["body"]).toContain("t".repeat(100));
});

test("the answer is accepted for a status 2xx and failed for the rest", async () => {
  const statuses = [200, 201, 204, 299, 300, 302, 400, 404, 500, 503];
  const { address } = await serve((_received, response, count) => {
    response.statusCode = statuses[count - 1] ?? 200;
    response.end();
  });
  const channel = channelFor(address);
  const answers: string[] = [];
  for (let index = 0; index < statuses.length; index += 1) {
    answers.push(await channel.send(quiet));
  }
  expect(answers).toEqual(statuses.map((status) => (status >= 200 && status < 300 ? "accepted" : "failed")));
  // A refused connection: the port of a server that is closed.
  const closed = await serve(ok);
  const dead = channelFor(closed.address);
  const server = servers.pop();
  server?.closeAllConnections();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  expect(await dead.send(knock)).toBe("failed");
  // A network error: an address that no one can reach.
  expect(await channelFor("http://127.0.0.1:1").send(knock)).toBe("failed");
});

test("the tries and the time limit of the earlier work item apply to the push", async () => {
  const lines: string[] = [];
  const wrap = (address: string, timeLimitMs: number): RetryChannel =>
    new RetryChannel(channelFor(address), {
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
  const answer = channelFor(silent.address).send(knock, controller.signal);
  await new Promise((resolve) => setTimeout(resolve, 50));
  controller.abort(new Error("the write passed its time limit"));
  expect(await answer).toBe("failed");
  expect(Date.now() - started).toBeLessThan(2000);
  // A signal that is aborted before the push sends no request.
  const before = await serve(ok);
  expect(await channelFor(before.address).send(knock, AbortSignal.abort())).toBe("failed");
  expect(before.received).toHaveLength(0);
});
