// The settings of the process.
import { expect, test } from "vitest";

import { readBarkSettings, readClaudeKey, readJevKey, readNtfySettings, readSettings } from "../src/settings.ts";

// A token for the tests only: it is 16 characters long and belongs to no process.
const TOKEN = "test-token-000001";
const base = { ONEKNOCK_RECORD_FILE: "a", ONEKNOCK_TOKENS: TOKEN };

// intents/http-endpoint.md, check 12
test("the settings have their defaults", () => {
  expect(readSettings({ ONEKNOCK_RECORD_FILE: "messages.jsonl", ONEKNOCK_TOKENS: TOKEN })).toEqual({
    recordFile: "messages.jsonl",
    port: 8080,
    host: "127.0.0.1",
    configFile: undefined,
    stopWaitMs: 5000,
    databaseWaitMs: 30000,
    databaseUrl: undefined,
    tokens: [TOKEN],
  });
});

// intents/work-item-108.md, check 10
test("the address of the database is optional", () => {
  const url = "postgres://oneknock:secret@db.example:5432/oneknock";
  expect(readSettings({ ...base, ONEKNOCK_DATABASE_URL: url }).databaseUrl).toBe(url);
  expect(readSettings({ ...base, ONEKNOCK_DATABASE_URL: "" }).databaseUrl).toBeUndefined();
  expect(readSettings(base).databaseUrl).toBeUndefined();
});

// intents/work-item-98.md, check 4
test("the settings read the name of the configuration file", () => {
  expect(readSettings({ ...base, ONEKNOCK_CONFIG_FILE: "team.json" }).configFile).toBe("team.json");
  expect(readSettings({ ...base, ONEKNOCK_CONFIG_FILE: "" }).configFile).toBeUndefined();
  expect(readSettings(base).configFile).toBeUndefined();
  // The time limit is no setting of the process any more.
  const settings = readSettings({ ...base, ONEKNOCK_TIME_LIMIT_SECONDS: "abc" });
  expect(settings).not.toHaveProperty("timeLimitSeconds");
});

test("the settings read the port and the host", () => {
  const settings = readSettings({ ...base, ONEKNOCK_PORT: "0", ONEKNOCK_HOST: "0.0.0.0" });
  expect(settings.port).toBe(0);
  expect(settings.host).toBe("0.0.0.0");
});

// intents/review-corrections.md, check 6
test("the port is a plain number in the range", () => {
  for (const text of [" ", "0x10", "1e3", "80.0", "-1", "65536"]) {
    expect(() => readSettings({ ...base, ONEKNOCK_PORT: text })).toThrow("ONEKNOCK_PORT");
  }
  expect(readSettings({ ...base, ONEKNOCK_PORT: "0" }).port).toBe(0);
  expect(readSettings({ ...base, ONEKNOCK_PORT: "8080" }).port).toBe(8080);
});

test("the settings refuse a missing file and a wrong port", () => {
  expect(() => readSettings({ ONEKNOCK_TOKENS: TOKEN })).toThrow("ONEKNOCK_RECORD_FILE");
  expect(() => readSettings({ ...base, ONEKNOCK_PORT: "x" })).toThrow("ONEKNOCK_PORT");
});

// intents/work-item-68.md, check 1
test("the settings read the tokens", () => {
  const second = "test-token-000002";
  expect(readSettings({ ...base, ONEKNOCK_TOKENS: `  ${TOKEN} , ${second},, ,` }).tokens).toEqual([TOKEN, second]);
  expect(readSettings({ ...base, ONEKNOCK_TOKENS: TOKEN }).tokens).toEqual([TOKEN]);
});

// intents/work-item-68.md, check 2
test("the settings refuse a missing or a wrong token", () => {
  const short = "short-token-15ch";
  expect(short).toHaveLength(16);
  const wrong = ["", " , ,", "abc", "has a space inside it", `${TOKEN},tiny`, `${TOKEN},with space inside`];
  for (const value of [undefined, ...wrong]) {
    let message = "";
    try {
      readSettings({ ONEKNOCK_RECORD_FILE: "a", ONEKNOCK_TOKENS: value });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("ONEKNOCK_TOKENS");
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain("tiny");
    expect(message).not.toContain("abc");
    expect(message).not.toContain("with space");
  }
  // 15 characters is too short, 16 is enough.
  expect(() => readSettings({ ...base, ONEKNOCK_TOKENS: "a".repeat(15) })).toThrow("ONEKNOCK_TOKENS");
  expect(readSettings({ ...base, ONEKNOCK_TOKENS: "a".repeat(16) }).tokens).toEqual(["a".repeat(16)]);
});

// intents/work-item-76.md, check 2
test("the limit of the stop wait has a default and refuses a wrong value", () => {
  const read = (value?: string) => readSettings({ ...base, ONEKNOCK_STOP_WAIT_MS: value }).stopWaitMs;
  expect(read()).toBe(5000);
  expect(read("")).toBe(5000);
  expect(read("0")).toBe(0);
  expect(read("1500")).toBe(1500);
  for (const text of ["1.5", "-5", "abc", " ", "1e3", "99999999999999999999"]) {
    expect(() => read(text)).toThrow("ONEKNOCK_STOP_WAIT_MS");
  }
});

// intents/work-item-112.md, check 4
test("the wait for the database has a default and a check", () => {
  const read = (value?: string) => readSettings({ ...base, ONEKNOCK_DATABASE_WAIT_MS: value }).databaseWaitMs;
  expect(read()).toBe(30000);
  expect(read("")).toBe(30000);
  expect(read("0")).toBe(0);
  expect(read("1500")).toBe(1500);
  for (const text of ["1.5", "-5", "abc", " ", "1e3", "99999999999999999999"]) {
    expect(() => read(text)).toThrow("ONEKNOCK_DATABASE_WAIT_MS");
  }
});

// intents/work-item-104.md, check 8
test("the settings of the bark channel are checked", () => {
  const good = { ONEKNOCK_BARK_DEVICE_KEY: "test-device-key", ONEKNOCK_BARK_KEY: "0123456789abcdef" };
  expect(readBarkSettings(good)).toEqual({ deviceKey: "test-device-key", key: "0123456789abcdef" });
  // The settings of the process do not hold them: the recording channel needs none.
  expect(readSettings({ ...base, ...good })).not.toHaveProperty("key");
  const wrong: [string, Record<string, string | undefined>][] = [
    ["ONEKNOCK_BARK_DEVICE_KEY", { ...good, ONEKNOCK_BARK_DEVICE_KEY: undefined }],
    ["ONEKNOCK_BARK_DEVICE_KEY", { ...good, ONEKNOCK_BARK_DEVICE_KEY: " " }],
    ["ONEKNOCK_BARK_DEVICE_KEY", { ...good, ONEKNOCK_BARK_DEVICE_KEY: "has space" }],
    ["ONEKNOCK_BARK_KEY", { ...good, ONEKNOCK_BARK_KEY: undefined }],
    ["ONEKNOCK_BARK_KEY", { ...good, ONEKNOCK_BARK_KEY: "" }],
    ["ONEKNOCK_BARK_KEY", { ...good, ONEKNOCK_BARK_KEY: "SHORTKEY-VALUE" }],
    ["ONEKNOCK_BARK_KEY", { ...good, ONEKNOCK_BARK_KEY: "0123456789abcdefg" }],
    ["ONEKNOCK_BARK_KEY", { ...good, ONEKNOCK_BARK_KEY: "ééééééééé" }],
  ];
  for (const [name, env] of wrong) {
    let message = "";
    try {
      readBarkSettings(env);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message, name).toContain(name);
    for (const value of Object.values(env)) {
      if (value !== undefined && value.length > 3) {
        expect(message).not.toContain(value);
      }
    }
  }
});

// intents/work-item-105.md, check 8
test("the settings of the ntfy channel are checked", () => {
  const good = { ONEKNOCK_NTFY_TOPIC: "test-topic_0123", ONEKNOCK_NTFY_TOKEN: "tk_testtoken0123456789" };
  expect(readNtfySettings(good)).toEqual({ topic: "test-topic_0123", token: "tk_testtoken0123456789" });
  expect(readNtfySettings({ ONEKNOCK_NTFY_TOPIC: "test-topic" })).toEqual({ topic: "test-topic", token: undefined });
  expect(readNtfySettings({ ONEKNOCK_NTFY_TOPIC: "test-topic", ONEKNOCK_NTFY_TOKEN: "" }).token).toBeUndefined();
  // The settings of the process do not hold them.
  expect(readSettings({ ...base, ...good })).not.toHaveProperty("topic");
  const wrong: [string, Record<string, string | undefined>][] = [
    ["ONEKNOCK_NTFY_TOPIC", { ...good, ONEKNOCK_NTFY_TOPIC: undefined }],
    ["ONEKNOCK_NTFY_TOPIC", { ...good, ONEKNOCK_NTFY_TOPIC: "" }],
    ["ONEKNOCK_NTFY_TOPIC", { ...good, ONEKNOCK_NTFY_TOPIC: "has space" }],
    ["ONEKNOCK_NTFY_TOPIC", { ...good, ONEKNOCK_NTFY_TOPIC: "slash/topic" }],
    ["ONEKNOCK_NTFY_TOPIC", { ...good, ONEKNOCK_NTFY_TOPIC: "a".repeat(65) }],
    ["ONEKNOCK_NTFY_TOKEN", { ...good, ONEKNOCK_NTFY_TOKEN: "has space" }],
    ["ONEKNOCK_NTFY_TOKEN", { ...good, ONEKNOCK_NTFY_TOKEN: "tk_é" }],
  ];
  for (const [name, env] of wrong) {
    let message = "";
    try {
      readNtfySettings(env);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message, name).toContain(name);
    for (const value of Object.values(env)) {
      if (value !== undefined && value.length > 3) {
        expect(message).not.toContain(value);
      }
    }
  }
});

// intents/work-item-107.md, check 12
test("the key of Claude is required for the kind claude and never shown", () => {
  const key = "test-key-not-real-0001";
  expect(readClaudeKey({ ONEKNOCK_CLAUDE_API_KEY: key })).toBe(key);
  expect(readSettings({ ...base, ONEKNOCK_CLAUDE_API_KEY: key })).not.toHaveProperty("apiKey");
  for (const value of [undefined, "", "has space-0001", "tab\tkey-0001", "line\nkey-0001", "bell\x07key-0001"]) {
    let message = "";
    try {
      readClaudeKey({ ONEKNOCK_CLAUDE_API_KEY: value });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("ONEKNOCK_CLAUDE_API_KEY");
    if (value !== undefined && value.length > 3) {
      expect(message).not.toContain(value);
    }
  }
});

// intents/work-item-106.md, check 12
test("the key of Jev is required for the kind jev and never shown", () => {
  const key = "test-key-not-real-0001";
  expect(readJevKey({ ONEKNOCK_JEV_API_KEY: key })).toBe(key);
  expect(readSettings({ ...base, ONEKNOCK_JEV_API_KEY: key })).not.toHaveProperty("apiKey");
  for (const value of [undefined, "", "has space-0001", "tab\tkey-0001", "line\nkey-0001", "bell\x07key-0001"]) {
    let message = "";
    try {
      readJevKey({ ONEKNOCK_JEV_API_KEY: value });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("ONEKNOCK_JEV_API_KEY");
    if (value !== undefined && value.length > 3) {
      expect(message).not.toContain(value);
    }
  }
});
