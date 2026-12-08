// oneknock as a process: `node src/main.ts`.
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import { readMessages } from "../src/channel/recording.ts";
import { startTestPostgres } from "./store/postgres-server.ts";

const root = join(import.meta.dirname, "..");
// A token for the tests only: it belongs to no process but the one of the test.
const TOKEN = "test-token-000001";
// A process that starts by a fault must not make a test wait without end.
const SPAWN_TIMEOUT_MS = 20000;

async function run(signal: "SIGTERM" | "SIGINT"): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  const recordFile = join(folder, "messages.jsonl");
  const child = spawn("node", ["src/main.ts"], {
    cwd: root,
    env: { ...process.env, ONEKNOCK_RECORD_FILE: recordFile, ONEKNOCK_PORT: "0", ONEKNOCK_TOKENS: TOKEN },
  });
  try {
    const address = await new Promise<string>((resolve, reject) => {
      let output = "";
      child.stdout.on("data", (chunk: Buffer) => {
        output += chunk.toString();
        const found = /(http:\/\/\S+)\s*$/m.exec(output);
        if (found?.[1] !== undefined) {
          resolve(found[1]);
        }
      });
      child.on("error", reject);
      child.on("exit", () => reject(new Error(`the process ended early: ${output}`)));
    });
    const body = JSON.stringify({
      state: "open",
      identity: "event-1",
      startTime: "2026-11-20T08:00:00Z",
      urgent: true,
    });
    const rejected = await fetch(`${address}/events`, { method: "POST", body });
    expect(rejected.status).toBe(401);
    expect(await readMessages(recordFile)).toEqual([]);
    const response = await fetch(`${address}/events`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}` },
      body,
    });
    expect(response.status).toBe(200);
    const messages = await readMessages(recordFile);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.level).toBe("knock");
    const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
    child.kill(signal);
    expect(await exited).toBe(0);
  } finally {
    child.kill("SIGKILL");
    await rm(folder, { recursive: true, force: true });
  }
}

// intents/http-endpoint.md, check 9
test("oneknock starts, takes an event, and stops", async () => {
  await run("SIGTERM");
  await run("SIGINT");
});

// intents/http-endpoint.md, check 10
test("oneknock does not start without the path of its record file", () => {
  const env: Record<string, string | undefined> = { ...process.env, ONEKNOCK_TOKENS: TOKEN };
  delete env["ONEKNOCK_RECORD_FILE"];
  const result = spawnSync("node", ["src/main.ts"], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: SPAWN_TIMEOUT_MS,
  });
  expect(result.status).toBe(1);
  expect(result.stdout + result.stderr).toContain("ONEKNOCK_RECORD_FILE");
});

// intents/work-item-108.md, check 11
test("a database that is not reachable ends the process with an error that holds no password", () => {
  const password = "hunter2-not-a-real-password";
  // Port 1 on the loopback address answers no one.
  const result = spawnSync("node", ["src/main.ts"], {
    cwd: root,
    env: {
      ...process.env,
      ONEKNOCK_RECORD_FILE: "messages.jsonl",
      ONEKNOCK_TOKENS: TOKEN,
      ONEKNOCK_DATABASE_URL: `postgres://oneknock:${password}@127.0.0.1:1/oneknock`,
      ONEKNOCK_DATABASE_WAIT_MS: "0",
    },
    encoding: "utf8",
    timeout: SPAWN_TIMEOUT_MS,
  });
  expect(result.status).toBe(1);
  expect(result.stdout + result.stderr).toContain("ONEKNOCK_DATABASE_URL");
  expect(result.stdout + result.stderr).not.toContain(password);
  expect(result.stderr.trim().split("\n")).toHaveLength(1);
});

// intents/work-item-112.md, check 7
test("oneknock ends after the wait when the database is not reachable", () => {
  const password = "hunter2-not-a-real-password";
  const started = Date.now();
  const result = spawnSync("node", ["src/main.ts"], {
    cwd: root,
    env: {
      ...process.env,
      ONEKNOCK_RECORD_FILE: "messages.jsonl",
      ONEKNOCK_TOKENS: TOKEN,
      ONEKNOCK_DATABASE_URL: `postgres://oneknock:${password}@127.0.0.1:1/oneknock`,
      ONEKNOCK_DATABASE_WAIT_MS: "1500",
    },
    encoding: "utf8",
    timeout: SPAWN_TIMEOUT_MS,
  });
  expect(result.status).toBe(1);
  // It tried again until the limit.
  expect(Date.now() - started).toBeGreaterThanOrEqual(1400);
  expect(result.stdout + result.stderr).toContain("ONEKNOCK_DATABASE_URL");
  expect(result.stdout + result.stderr).not.toContain(password);
  expect(result.stderr.trim().split("\n")).toHaveLength(1);
});

// intents/work-item-68.md, check 8
test("oneknock does not start without a token", () => {
  const env: Record<string, string | undefined> = { ...process.env, ONEKNOCK_RECORD_FILE: "messages.jsonl" };
  delete env["ONEKNOCK_TOKENS"];
  const result = spawnSync("node", ["src/main.ts"], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: SPAWN_TIMEOUT_MS,
  });
  expect(result.status).toBe(1);
  expect(result.stdout + result.stderr).toContain("ONEKNOCK_TOKENS");
  const short = spawnSync("node", ["src/main.ts"], {
    cwd: root,
    env: { ...env, ONEKNOCK_TOKENS: "tiny-secret" },
    encoding: "utf8",
    timeout: SPAWN_TIMEOUT_MS,
  });
  expect(short.status).toBe(1);
  expect(short.stdout + short.stderr).toContain("ONEKNOCK_TOKENS");
  expect(short.stdout + short.stderr).not.toContain("tiny-secret");
});

// intents/work-item-76.md, check 1
test("the stop waits for a check that still runs and ends at the limit", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  const recordFile = join(folder, "messages.jsonl");
  const configFile = join(folder, "configuration.json");
  await writeFile(configFile, JSON.stringify({ timeLimitSeconds: 1 }), "utf8");
  // The preload makes the write of the first knock end never, so its check keeps running.
  const LIMIT_MS = 1500;
  const child = spawn("node", ["--import", "./tests/slow-record-write.ts", "src/main.ts"], {
    cwd: root,
    env: {
      ...process.env,
      ONEKNOCK_RECORD_FILE: recordFile,
      ONEKNOCK_PORT: "0",
      ONEKNOCK_TOKENS: TOKEN,
      ONEKNOCK_CONFIG_FILE: configFile,
      ONEKNOCK_STOP_WAIT_MS: String(LIMIT_MS),
    },
  });
  try {
    const address = await new Promise<string>((resolve, reject) => {
      let output = "";
      child.stdout.on("data", (chunk: Buffer) => {
        output += chunk.toString();
        const found = /(http:\/\/\S+)\s*$/m.exec(output);
        if (found?.[1] !== undefined) {
          resolve(found[1]);
        }
      });
      child.on("error", reject);
      child.on("exit", () => reject(new Error(`the process ended early: ${output}`)));
    });
    // The preload writes a line when the write of the knock begins and never ends.
    const blocked = new Promise<void>((resolve, reject) => {
      let errors = "";
      child.stderr.on("data", (chunk: Buffer) => {
        errors += chunk.toString();
        if (errors.includes("slow-record-write: blocked")) {
          resolve();
        }
      });
      child.on("exit", () => reject(new Error("the process ended before the write began")));
    });
    const response = await fetch(`${address}/events`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({
        state: "open",
        identity: "event-1",
        startTime: "2026-11-20T08:00:00Z",
        urgent: false,
      }),
    });
    expect(response.status).toBe(200);
    await blocked;
    const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
    const started = Date.now();
    child.kill("SIGTERM");
    expect(await exited).toBe(0);
    const waited = Date.now() - started;
    expect(waited).toBeGreaterThanOrEqual(LIMIT_MS - 100);
    expect(waited).toBeLessThan(LIMIT_MS + 3000);
  } finally {
    child.kill("SIGKILL");
    await rm(folder, { recursive: true, force: true });
  }
}, 30000);

// intents/work-item-98.md, check 5
test("oneknock does not start with a configuration file that is missing or wrong", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  try {
    const wrong = join(folder, "wrong.json");
    await writeFile(wrong, JSON.stringify({ timeLimitSeconds: 0 }), "utf8");
    const broken = join(folder, "broken.json");
    await writeFile(broken, `{ ${TOKEN}`, "utf8");
    for (const file of [join(folder, "missing.json"), wrong, broken]) {
      const result = spawnSync("node", ["src/main.ts"], {
        cwd: root,
        env: {
          ...process.env,
          ONEKNOCK_RECORD_FILE: join(folder, "messages.jsonl"),
          ONEKNOCK_TOKENS: TOKEN,
          ONEKNOCK_CONFIG_FILE: file,
        },
        encoding: "utf8",
        timeout: SPAWN_TIMEOUT_MS,
      });
      expect(result.status).toBe(1);
      const output = result.stdout + result.stderr;
      expect(output.trim().split("\n")).toHaveLength(1);
      expect(output).not.toContain(TOKEN);
    }
    const named = spawnSync("node", ["src/main.ts"], {
      cwd: root,
      env: {
        ...process.env,
        ONEKNOCK_RECORD_FILE: join(folder, "messages.jsonl"),
        ONEKNOCK_TOKENS: TOKEN,
        ONEKNOCK_CONFIG_FILE: wrong,
      },
      encoding: "utf8",
      timeout: SPAWN_TIMEOUT_MS,
    });
    expect(named.stderr).toContain("timeLimitSeconds");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// intents/work-item-122.md, check 3; intents/work-item-102.md, check 7
test("oneknock does not start with a wrong cost limit", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  try {
    for (const limit of [0, -1, "5"]) {
      const file = join(folder, "cost.json");
      await writeFile(file, JSON.stringify({ costLimitPerDay: limit }), "utf8");
      const result = spawnSync("node", ["src/main.ts"], {
        cwd: root,
        env: {
          ...process.env,
          ONEKNOCK_RECORD_FILE: join(folder, "messages.jsonl"),
          ONEKNOCK_TOKENS: TOKEN,
          ONEKNOCK_CONFIG_FILE: file,
        },
        encoding: "utf8",
        timeout: SPAWN_TIMEOUT_MS,
      });
      expect(result.status, String(limit)).toBe(1);
      expect(result.stderr, String(limit)).toContain("costLimitPerDay");
      expect(result.stdout + result.stderr).not.toContain(TOKEN);
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// intents/work-item-103.md, check 10
test("the process ends at its stop while a write blocks on a named pipe", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  // A named pipe with no reader: the open for a write blocks for good.
  const pipe = join(folder, "messages.jsonl");
  expect(spawnSync("mkfifo", [pipe]).status).toBe(0);
  const configFile = join(folder, "configuration.json");
  await writeFile(configFile, JSON.stringify({ channelTries: 2, channelWaitMs: 50, channelTimeLimitMs: 300 }), "utf8");
  const child = spawn("node", ["src/main.ts"], {
    cwd: root,
    env: {
      ...process.env,
      ONEKNOCK_RECORD_FILE: pipe,
      ONEKNOCK_PORT: "0",
      ONEKNOCK_TOKENS: TOKEN,
      ONEKNOCK_CONFIG_FILE: configFile,
      ONEKNOCK_STOP_WAIT_MS: "1500",
    },
  });
  try {
    const address = await new Promise<string>((resolve, reject) => {
      let output = "";
      child.stdout.on("data", (chunk: Buffer) => {
        output += chunk.toString();
        const found = /(http:\/\/\S+)\s*$/m.exec(output);
        if (found?.[1] !== undefined) {
          resolve(found[1]);
        }
      });
      child.on("error", reject);
      child.on("exit", () => reject(new Error(`the process ended early: ${output}`)));
    });
    let errors = "";
    child.stderr.on("data", (chunk: Buffer) => {
      errors += chunk.toString();
    });
    const response = await fetch(`${address}/events`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ state: "open", identity: "event-1", startTime: "2026-11-20T08:00:00Z", urgent: true }),
    });
    // Both tries pass their limit, and the failure goes to the sender as before.
    expect(response.status).toBe(500);
    expect(errors).toContain("try 1 of 2");
    expect(errors).toContain("try 2 of 2");
    const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
    const started = Date.now();
    child.kill("SIGTERM");
    expect(await exited).toBe(0);
    expect(Date.now() - started).toBeLessThan(1500 + 3000);
  } finally {
    child.kill("SIGKILL");
    await rm(folder, { recursive: true, force: true });
  }
}, 30000);

// intents/work-item-98.md, check 6
test("the time limit comes from the configuration file", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  const recordFile = join(folder, "messages.jsonl");
  const configFile = join(folder, "configuration.json");
  await writeFile(configFile, JSON.stringify({ timeLimitSeconds: 1 }), "utf8");
  const child = spawn("node", ["src/main.ts"], {
    cwd: root,
    env: {
      ...process.env,
      ONEKNOCK_RECORD_FILE: recordFile,
      ONEKNOCK_PORT: "0",
      ONEKNOCK_TOKENS: TOKEN,
      ONEKNOCK_CONFIG_FILE: configFile,
    },
  });
  try {
    const address = await new Promise<string>((resolve, reject) => {
      let output = "";
      child.stdout.on("data", (chunk: Buffer) => {
        output += chunk.toString();
        const found = /(http:\/\/\S+)\s*$/m.exec(output);
        if (found?.[1] !== undefined) {
          resolve(found[1]);
        }
      });
      child.on("error", reject);
      child.on("exit", () => reject(new Error(`the process ended early: ${output}`)));
    });
    const response = await fetch(`${address}/events`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ state: "open", identity: "event-1", startTime: "2026-11-20T08:00:00Z", urgent: false }),
    });
    expect(response.status).toBe(200);
    expect(await readMessages(recordFile)).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const messages = await readMessages(recordFile);
    expect(messages.map((message) => message.level)).toEqual(["knock"]);
  } finally {
    child.kill("SIGKILL");
    await rm(folder, { recursive: true, force: true });
  }
}, 30000);

// intents/work-item-105.md, check 9
test("the kind ntfy starts with a topic and ends with the exit code 1 and the variable name without one", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  const received: string[] = [];
  const ntfy = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      received.push(Buffer.concat(chunks).toString("utf8"));
      response.statusCode = 200;
      response.end('{"id":"x","time":1}');
    });
  });
  await new Promise<void>((resolve) => ntfy.listen(0, "127.0.0.1", resolve));
  try {
    const ntfyPort = (ntfy.address() as AddressInfo).port;
    const configFile = join(folder, "configuration.json");
    await writeFile(
      configFile,
      JSON.stringify({ channel: { kind: "ntfy", server: `http://127.0.0.1:${ntfyPort}` }, channelTimeLimitMs: 5000 }),
      "utf8",
    );
    const base: Record<string, string | undefined> = {
      ...process.env,
      ONEKNOCK_RECORD_FILE: join(folder, "messages.jsonl"),
      ONEKNOCK_PORT: "0",
      ONEKNOCK_TOKENS: TOKEN,
      ONEKNOCK_CONFIG_FILE: configFile,
    };
    delete base["ONEKNOCK_NTFY_TOPIC"];
    const missing = spawnSync("node", ["src/main.ts"], { cwd: root, env: base, encoding: "utf8", timeout: SPAWN_TIMEOUT_MS });
    expect(missing.status).toBe(1);
    expect(missing.stdout + missing.stderr).toContain("ONEKNOCK_NTFY_TOPIC");

    const child = spawn("node", ["src/main.ts"], { cwd: root, env: { ...base, ONEKNOCK_NTFY_TOPIC: "test-topic-0123" } });
    try {
      const address = await new Promise<string>((resolve, reject) => {
        let output = "";
        child.stdout.on("data", (chunk: Buffer) => {
          output += chunk.toString();
          const found = /(http:\/\/\S+)\s*$/m.exec(output);
          if (found?.[1] !== undefined) {
            resolve(found[1]);
          }
        });
        child.on("error", reject);
        child.on("exit", () => reject(new Error(`the process ended early: ${output}`)));
      });
      const response = await fetch(`${address}/events`, {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN}` },
        body: JSON.stringify({ state: "open", identity: "event-1", startTime: "2026-11-20T08:00:00Z", urgent: true }),
      });
      expect(response.status).toBe(200);
      expect(received).toHaveLength(1);
      expect(JSON.parse(received[0] as string)).toMatchObject({ topic: "test-topic-0123", priority: 5 });
    } finally {
      child.kill("SIGKILL");
    }
  } finally {
    ntfy.closeAllConnections();
    await new Promise<void>((resolve) => ntfy.close(() => resolve()));
    await rm(folder, { recursive: true, force: true });
  }
}, 30000);

// intents/work-item-107.md, check 12
test("oneknock does not start with the kind claude and no key of Claude, or a wrong one", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  try {
    const configFile = join(folder, "configuration.json");
    await writeFile(
      configFile,
      JSON.stringify({
        model: {
          kind: "claude",
          options: { model: "claude-haiku-5-5", inputPricePerMillion: 0.1, outputPricePerMillion: 0.5 },
          instruction: "Judge whether a person is needed.",
          threshold: 0.6,
          timeLimitMs: 2000,
        },
      }),
      "utf8",
    );
    const secret = "secret key with spaces";
    for (const key of [undefined, secret]) {
      const env: Record<string, string | undefined> = {
        ...process.env,
        ONEKNOCK_RECORD_FILE: join(folder, "messages.jsonl"),
        ONEKNOCK_TOKENS: TOKEN,
        ONEKNOCK_CONFIG_FILE: configFile,
      };
      delete env["ONEKNOCK_CLAUDE_API_KEY"];
      if (key !== undefined) {
        env["ONEKNOCK_CLAUDE_API_KEY"] = key;
      }
      const result = spawnSync("node", ["src/main.ts"], { cwd: root, env, encoding: "utf8", timeout: SPAWN_TIMEOUT_MS });
      expect(result.status).toBe(1);
      const output = result.stdout + result.stderr;
      expect(output).toContain("ONEKNOCK_CLAUDE_API_KEY");
      expect(output).not.toContain(secret);
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}, 30000);

// intents/work-item-106.md, check 12
test("oneknock does not start with the kind jev and no key of Jev, or a wrong one", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  try {
    const configFile = join(folder, "configuration.json");
    await writeFile(
      configFile,
      JSON.stringify({
        model: {
          kind: "jev",
          options: { model: "jev-1.14.0", url: "https://jev.example.test/v1/systemone", inputPricePerMillion: 0.042 },
          instruction: "Judge whether a person is needed.",
          threshold: 0.6,
          timeLimitMs: 2000,
        },
      }),
      "utf8",
    );
    const secret = "secret key with spaces";
    for (const key of [undefined, secret]) {
      const env: Record<string, string | undefined> = {
        ...process.env,
        ONEKNOCK_RECORD_FILE: join(folder, "messages.jsonl"),
        ONEKNOCK_TOKENS: TOKEN,
        ONEKNOCK_CONFIG_FILE: configFile,
      };
      delete env["ONEKNOCK_JEV_API_KEY"];
      if (key !== undefined) {
        env["ONEKNOCK_JEV_API_KEY"] = key;
      }
      const result = spawnSync("node", ["src/main.ts"], { cwd: root, env, encoding: "utf8", timeout: SPAWN_TIMEOUT_MS });
      expect(result.status).toBe(1);
      const output = result.stdout + result.stderr;
      expect(output).toContain("ONEKNOCK_JEV_API_KEY");
      expect(output).not.toContain(secret);
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}, 30000);

// intents/work-item-113.md, check 10
test("oneknock serves the MCP tools with a token", async () => {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  const recordFile = join(folder, "messages.jsonl");
  const child = spawn("node", ["src/main.ts"], {
    cwd: root,
    env: { ...process.env, ONEKNOCK_RECORD_FILE: recordFile, ONEKNOCK_PORT: "0", ONEKNOCK_TOKENS: TOKEN },
  });
  try {
    const address = await new Promise<string>((resolve, reject) => {
      let output = "";
      child.stdout.on("data", (chunk: Buffer) => {
        output += chunk.toString();
        const found = /(http:\/\/\S+)\s*$/m.exec(output);
        if (found?.[1] !== undefined) {
          resolve(found[1]);
        }
      });
      child.on("error", reject);
      child.on("exit", () => reject(new Error(`the process ended early: ${output}`)));
    });
    const call = (headers: Record<string, string>, method: string, params: unknown): Promise<Response> =>
      fetch(`${address}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
    expect((await call({}, "tools/list", {})).status).toBe(401);
    const auth = { authorization: `Bearer ${TOKEN}` };
    const list = (await (await call(auth, "tools/list", {})).json()) as { result: { tools: Array<{ name: string }> } };
    expect(list.result.tools.map((tool) => tool.name).sort()).toEqual(["create_token", "read_judgement", "send_test_event"]);
    const sent = (await (await call(auth, "tools/call", { name: "send_test_event", arguments: {} })).json()) as {
      result: { content: Array<{ text: string }> };
    };
    expect(JSON.parse(sent.result.content[0]!.text)).toMatchObject({ level: "knock" });
    const messages = await readMessages(recordFile);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.identity).toMatch(/^test-/);
    const read = (await (
      await call(auth, "tools/call", { name: "read_judgement", arguments: { identity: "x", startTime: "y" } })
    ).json()) as { result: { content: Array<{ text: string }> } };
    expect(JSON.parse(read.result.content[0]!.text)).toMatchObject({ stored: false });
    const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
    child.kill("SIGTERM");
    expect(await exited).toBe(0);
  } finally {
    child.kill("SIGKILL");
    await rm(folder, { recursive: true, force: true });
  }
}, 30000);

// intents/work-item-114.md, check 9
test("oneknock gives a token through the MCP server", async () => {
  const database = await startTestPostgres();
  const folder = await mkdtemp(join(tmpdir(), "oneknock-process-"));
  const recordFile = join(folder, "messages.jsonl");
  const child = spawn("node", ["src/main.ts"], {
    cwd: root,
    env: {
      ...process.env,
      ONEKNOCK_RECORD_FILE: recordFile,
      ONEKNOCK_PORT: "0",
      ONEKNOCK_TOKENS: TOKEN,
      ONEKNOCK_DATABASE_URL: await database.newDatabase(),
    },
  });
  try {
    const address = await new Promise<string>((resolve, reject) => {
      let output = "";
      child.stdout.on("data", (chunk: Buffer) => {
        output += chunk.toString();
        const found = /(http:\/\/\S+)\s*$/m.exec(output);
        if (found?.[1] !== undefined) {
          resolve(found[1]);
        }
      });
      child.on("error", reject);
      child.on("exit", () => reject(new Error(`the process ended early: ${output}`)));
    });
    const call = (token: string, name: string, args: unknown): Promise<Response> =>
      fetch(`${address}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      });
    const made = (await (await call(TOKEN, "create_token", { sender: "detector" })).json()) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(made.result.isError).toBeUndefined();
    const { token, team, sender } = JSON.parse(made.result.content[0]!.text) as { token: string; team: string; sender: string };
    expect([team, sender]).toEqual(["first", "detector"]);
    // The new token works for an event and for the MCP server.
    const event = await fetch(`${address}/events`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ state: "open", identity: "event-1", startTime: "2026-11-20T08:00:00Z", urgent: true }),
    });
    expect(event.status).toBe(200);
    expect(await readMessages(recordFile)).toHaveLength(1);
    const again = await call(token, "create_token", { sender: "agent" });
    expect(again.status).toBe(200);
    const bad = await fetch(`${address}/events`, { method: "POST", headers: { authorization: `Bearer ${token}x` }, body: "{}" });
    expect(bad.status).toBe(401);
    const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
    child.kill("SIGTERM");
    expect(await exited).toBe(0);
  } finally {
    child.kill("SIGKILL");
    await database.stop();
    await rm(folder, { recursive: true, force: true });
  }
}, 120000);
