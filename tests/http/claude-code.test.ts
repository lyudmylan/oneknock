// The address of the hooks of Claude Code.
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, expect, test } from "vitest";

import type { Channel, Message } from "../../src/core/channel.ts";
import type { ModelSetting } from "../../src/core/model.ts";
import { judgeTimeLimit } from "../../src/core/time-limit.ts";
import { defaultConfiguration } from "../../src/configuration.ts";
import { createEndpoint } from "../../src/http/endpoint.ts";
import { MemoryEventStore } from "../../src/store/memory.ts";

const urgentGetsKnock = defaultConfiguration().rules[0]!;
const TOKEN = "test-token-000001";
const START = "2026-11-20T08:00:00Z";
const servers: Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

interface Setup {
  url: string;
  store: MemoryEventStore;
  channel: Channel;
  messages: Message[];
  failSends: { on: boolean };
  errors: string[];
}

async function start(model?: ModelSetting): Promise<Setup> {
  const messages: Message[] = [];
  const failSends = { on: false };
  const errors: string[] = [];
  const channel: Channel = {
    async send(message): Promise<"accepted"> {
      if (failSends.on) {
        throw new Error("send failed");
      }
      messages.push(message);
      return "accepted";
    },
  };
  const store = new MemoryEventStore();
  const server = createEndpoint({
    rules: [urgentGetsKnock],
    ...(model === undefined ? {} : { model }),
    tokens: [TOKEN],
    channel,
    store,
    writeError: (line) => errors.push(line),
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, store, channel, messages, failSends, errors };
}

function hook(
  setup: Setup,
  body: unknown,
  headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` },
): Promise<Response> {
  return fetch(`${setup.url}/claude-code`, { method: "POST", headers, body: JSON.stringify(body) });
}

const common = { transcript_path: "t", cwd: "/w", permission_mode: "default" };
const prompt = (session: string, text: string): Record<string, unknown> => ({
  ...common,
  session_id: session,
  hook_event_name: "UserPromptSubmit",
  prompt: text,
});
const used = (session: string, name: string, response: unknown = "ok"): Record<string, unknown> => ({
  ...common,
  session_id: session,
  hook_event_name: "PostToolUse",
  tool_name: name,
  tool_input: { command: "ls" },
  tool_response: response,
  tool_use_id: "u",
});
const failed = (session: string, name: string, error: string): Record<string, unknown> => ({
  ...common,
  session_id: session,
  hook_event_name: "PostToolUseFailure",
  tool_name: name,
  tool_input: { command: "ls" },
  tool_use_id: "u",
  error,
});
const stop = (session: string, text: string): Record<string, unknown> => ({
  ...common,
  session_id: session,
  hook_event_name: "Stop",
  stop_hook_active: false,
  last_assistant_message: text,
});

async function opened(setup: Setup, identity: string): Promise<void> {
  await setup.store.open(identity, START, new Date());
}

// intents/work-item-86.md, check 1
test("a tool call of a matched session becomes a step of its event", async () => {
  const s = await start();
  await opened(s, "event-1");
  expect((await hook(s, prompt("s1", "Investigate event-1 now"))).status).toBe(200);
  expect((await hook(s, used("s1", "Bash", "disk is at 91 percent"))).status).toBe(200);
  expect(await s.store.steps("event-1", START)).toEqual([
    { call: 'Bash {"command":"ls"}', output: "disk is at 91 percent" },
  ]);
});

// intents/work-item-86.md, check 2
test("a failed tool call of a matched session becomes a step with its error", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "event-1"));
  await hook(s, failed("s1", "Bash", "exit code 2"));
  expect(await s.store.steps("event-1", START)).toEqual([
    { call: 'Bash {"command":"ls"}', output: "exit code 2" },
  ]);
});

// intents/work-item-86.md, check 3
test("a stop of a matched session gives a knock with the text and the steps", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "event-1"));
  await hook(s, used("s1", "Read"));
  await hook(s, failed("s1", "Bash", "boom"));
  expect((await hook(s, stop("s1", "The disk is full."))).status).toBe(200);
  expect(s.messages).toEqual([
    {
      level: "knock",
      identity: "event-1",
      startTime: START,
      rule: "no model judges the result yet",
      text: "The disk is full.",
      steps: [
        { call: 'Read {"command":"ls"}', output: "ok" },
        { call: 'Bash {"command":"ls"}', output: "boom" },
      ],
    },
  ]);
});

// intents/work-item-86.md, check 4
test("a run with no match starts nothing", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "nothing about an event"));
  await hook(s, used("s1", "Bash"));
  await hook(s, stop("s1", "done"));
  await hook(s, used("unknown", "Bash"));
  await hook(s, stop("unknown", "done"));
  expect(s.messages).toEqual([]);
  expect(await s.store.steps("event-1", START)).toEqual([]);
});

// intents/work-item-86.md, check 5
test("a prompt with the identity of a closed event does not match", async () => {
  const s = await start();
  await opened(s, "event-1");
  await s.store.close("event-1", START);
  await hook(s, prompt("s1", "event-1 and event-9"));
  await hook(s, used("s1", "Bash"));
  await hook(s, stop("s1", "done"));
  expect(s.messages).toEqual([]);
  expect(await s.store.steps("event-1", START)).toEqual([]);
});

// intents/work-item-86.md, check 6
test("two sessions keep their own events", async () => {
  const s = await start();
  await opened(s, "event-1");
  await opened(s, "event-2");
  await hook(s, prompt("s1", "event-1"));
  await hook(s, prompt("s2", "event-2"));
  await hook(s, used("s1", "A"));
  await hook(s, used("s2", "B"));
  await hook(s, stop("s2", "second"));
  await hook(s, stop("s1", "first"));
  expect(s.messages.map((m) => [m.identity, m.text, m.steps?.length])).toEqual([
    ["event-2", "second", 1],
    ["event-1", "first", 1],
  ]);
  expect(s.messages[0]?.steps?.[0]?.call).toContain("B");
  expect(s.messages[1]?.steps?.[0]?.call).toContain("A");
});

// intents/work-item-86.md, check 7
test("each accepted call gets 200 and an empty body", async () => {
  const s = await start();
  await opened(s, "event-1");
  const calls = [
    prompt("s1", "event-1"),
    used("s1", "Bash", { stdout: "x" }),
    failed("s1", "Bash", "e"),
    stop("s1", "done"),
    prompt("s2", "no event"),
    used("s2", "Bash"),
    stop("s2", "done"),
    used("unknown", "Bash"),
  ];
  for (const call of calls) {
    const response = await hook(s, call);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  }
});

// intents/work-item-86.md, check 8
test("a call with no valid token or a wrong form gets an error", async () => {
  const s = await start();
  await opened(s, "event-1");
  expect((await hook(s, prompt("s1", "event-1"), {})).status).toBe(401);
  expect((await hook(s, prompt("s1", "event-1"), { authorization: "Bearer other" })).status).toBe(401);
  expect((await hook(s, { ...prompt("s1", "event-1"), hook_event_name: "SessionEnd" })).status).toBe(400);
  const missing = prompt("s1", "event-1");
  delete missing["hook_event_name"];
  expect((await hook(s, missing)).status).toBe(400);
  const raw = await fetch(`${s.url}/claude-code`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}` },
    body: "not json",
  });
  expect(raw.status).toBe(400);
  const get = await fetch(`${s.url}/claude-code`, { headers: { authorization: `Bearer ${TOKEN}` } });
  expect(get.status).toBe(405);
  // No refused call matched a session: a later step and stop start nothing.
  await hook(s, used("s1", "Bash"));
  await hook(s, stop("s1", "done"));
  expect(s.messages).toEqual([]);
  expect(await s.store.steps("event-1", START)).toEqual([]);
});

// intents/work-item-86.md, check 9
test("a second or a late stop follows the rules of results", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "event-1"));
  await hook(s, stop("s1", "first"));
  await hook(s, stop("s1", "second"));
  expect(s.messages.map((m) => m.level)).toEqual(["knock"]);

  await s.store.close("event-1", START);
  await opened(s, "event-2");
  await hook(s, prompt("s2", "event-2"));
  const limit = await judgeTimeLimit(new Date(Date.now() + 60_000), 1, s.channel, s.store);
  expect(limit.sent).toHaveLength(1);
  const before = s.messages.length;
  await hook(s, stop("s2", "late"));
  expect(s.messages).toHaveLength(before + 1);
  expect(s.messages.at(-1)).toMatchObject({
    level: "quiet message",
    identity: "event-2",
    text: "late",
  });
});

// intents/work-item-86.md, check 10
test("a failed knock of a stop is judged again at the next stop", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "event-1"));
  s.failSends.on = true;
  const bad = await hook(s, stop("s1", "done"));
  expect(bad.status).toBeGreaterThanOrEqual(500);
  expect(s.messages).toEqual([]);
  s.failSends.on = false;
  expect((await hook(s, stop("s1", "done"))).status).toBe(200);
  expect(s.messages.map((m) => m.level)).toEqual(["knock"]);
});

// intents/work-item-86.md, check 5 (a new prompt without an identity ends the old binding)
test("a later prompt with no identity ends the binding of the session", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "event-1"));
  await hook(s, prompt("s1", "something else"));
  await hook(s, used("s1", "Bash"));
  expect(await s.store.steps("event-1", START)).toEqual([]);
});

// intents/work-item-86.md, check 5 (an identity inside a longer one does not match)
test("a prompt that names event-10 does not match event-1", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "look at event-10"));
  await hook(s, used("s1", "Bash"));
  expect(await s.store.steps("event-1", START)).toEqual([]);
});

// a stop with no text is dropped; a later stop with text is judged
test("a stop with no text sends nothing and a later stop is judged", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "event-1"));
  await hook(s, stop("s1", ""));
  expect(s.messages).toEqual([]);
  await hook(s, stop("s1", "done"));
  expect(s.messages.map((m) => m.text)).toEqual(["done"]);
});

// intents/work-item-90.md, check 1
test("a prompt that names event-1é does not match event-1", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "look at event-1é"));
  await hook(s, used("s1", "Bash"));
  expect(await s.store.steps("event-1", START)).toEqual([]);
  await hook(s, prompt("s1", "look at event-1."));
  await hook(s, used("s1", "Bash"));
  expect(await s.store.steps("event-1", START)).toHaveLength(1);
});

// intents/work-item-90.md, check 1 (a letter outside the basic plane is one character)
test("a prompt that names event-1 with an astral letter next to it does not match event-1", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "look at event-1\u{1D4B3}"));
  await hook(s, used("s1", "Bash"));
  expect(await s.store.steps("event-1", START)).toEqual([]);
});

// one identity with two start times is one event: the last stored wins
test("a prompt that names one identity with two start times still matches", async () => {
  const s = await start();
  await opened(s, "event-1");
  await s.store.open("event-1", "2026-11-21T08:00:00Z", new Date());
  await hook(s, prompt("s1", "look at event-1"));
  await hook(s, used("s1", "Bash"));
  expect(await s.store.steps("event-1", "2026-11-21T08:00:00Z")).toHaveLength(1);
});

// intents/work-item-90.md, check 2
test("a prompt that names xevent-1 does not match event-1", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "look at xevent-1"));
  await hook(s, used("s1", "Bash"));
  expect(await s.store.steps("event-1", START)).toEqual([]);
});

// intents/work-item-90.md, check 3
test("a prompt that names two open events gets no match", async () => {
  const s = await start();
  await opened(s, "event-1");
  await opened(s, "event-1-b");
  await hook(s, prompt("s1", "event-1"));
  await hook(s, prompt("s1", "event-1 and event-1-b"));
  expect(s.errors.filter((line) => line.includes("two or more"))).toHaveLength(1);
  await hook(s, used("s1", "Bash"));
  await hook(s, stop("s1", "done"));
  expect(s.messages).toEqual([]);
  expect(await s.store.steps("event-1", START)).toEqual([]);
  expect(await s.store.steps("event-1-b", START)).toEqual([]);
  // An identity that holds another one whole matches one event only.
  await hook(s, prompt("s2", "event-1-b"));
  await hook(s, used("s2", "Bash"));
  expect(await s.store.steps("event-1-b", START)).toHaveLength(1);
});

// intents/work-item-90.md, check 4
test("the time limit knocks for the events of a prompt that got no match", async () => {
  const s = await start();
  await opened(s, "event-1");
  await opened(s, "event-2");
  await hook(s, prompt("s1", "event-1 event-2"));
  await hook(s, stop("s1", "done"));
  expect(s.messages).toEqual([]);
  const limit = await judgeTimeLimit(new Date(Date.now() + 60_000), 1, s.channel, s.store);
  expect(limit.sent).toHaveLength(2);
  expect(s.messages.map((m) => [m.level, m.identity]).sort()).toEqual([
    ["knock", "event-1"],
    ["knock", "event-2"],
  ]);
});

// intents/work-item-90.md, check 5
test("the hook settings of the README fit the endpoint", async () => {
  const readme = await readFile(new URL("../../README.md", import.meta.url), "utf8");
  const block = [...readme.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => m[1]).find((b) => b?.includes('"hooks"'));
  expect(block).toBeDefined();
  const settings = JSON.parse(block ?? "") as {
    hooks: Record<string, { hooks: Record<string, unknown>[] }[]>;
  };
  expect(Object.keys(settings.hooks).sort()).toEqual([
    "PostToolUse",
    "PostToolUseFailure",
    "Stop",
    "UserPromptSubmit",
  ]);
  for (const groups of Object.values(settings.hooks)) {
    expect(groups).toHaveLength(1);
    for (const entry of groups[0]?.hooks ?? []) {
      expect(entry["type"]).toBe("http");
      expect(new URL(entry["url"] as string).pathname).toBe("/claude-code");
      const value = (entry["headers"] as Record<string, string>)["Authorization"] ?? "";
      const name = /^Bearer \$([A-Z_][A-Z0-9_]*)$/.exec(value)?.[1];
      expect(name).toBeDefined();
      expect(entry["allowedEnvVars"]).toContain(name);
    }
  }
});

// intents/work-item-90.md, check 6
test("a hook call over the limit is refused and stores no step", async () => {
  const s = await start();
  await opened(s, "event-1");
  await hook(s, prompt("s1", "event-1"));
  const big = await hook(s, used("s1", "Bash", "x".repeat(1_100_000)));
  expect(big.status).toBe(413);
  expect(await s.store.steps("event-1", START)).toEqual([]);
  await hook(s, used("s1", "Bash", "small"));
  expect(await s.store.steps("event-1", START)).toHaveLength(1);
});

// intents/work-item-100.md, check 8
test("a stop of a run is judged by the model because the agent marks nothing", async () => {
  const seen: string[] = [];
  const answers: Record<string, number> = { "event-1": 0.9, "event-2": 0.1 };
  const s = await start({
    instruction: "Judge whether a person is needed.",
    threshold: 0.5,
    timeLimitMs: 1000,
    model: {
      async judge(input) {
        seen.push(input.text);
        return { confidence: answers[input.identity] ?? 0, output: "o", cost: 0 };
      },
    },
  });
  for (const [session, identity, text] of [
    ["s1", "event-1", "The cause is unclear."],
    ["s2", "event-2", "Restarted the service."],
  ] as const) {
    await s.store.open(identity, START, new Date(START));
    await hook(s, prompt(session, `Investigate ${identity}`));
    expect((await hook(s, stop(session, text))).status).toBe(200);
  }
  expect(seen).toEqual(["The cause is unclear.", "Restarted the service."]);
  expect(s.messages.map((message) => [message.identity, message.level])).toEqual([
    ["event-1", "knock"],
    ["event-2", "quiet message"],
  ]);
  expect(s.messages[1]?.rule).toBe("the model confidence 0.1 is below the threshold 0.5");
});
