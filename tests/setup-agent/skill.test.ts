// The setup agent is a skill. intents/work-item-115.md, checks 1 to 6 and 8.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { parseConfiguration } from "../../src/configuration.ts";

const root = join(import.meta.dirname, "..", "..");
const folder = join(root, "skills", "oneknock-setup");
const skill = readFileSync(join(folder, "SKILL.md"), "utf8");
const readme = readFileSync(join(root, "README.md"), "utf8");
const server = readFileSync(join(root, "src", "mcp", "server.ts"), "utf8");

function codeBlocks(text: string, language: string): string[] {
  return [...text.matchAll(new RegExp("```" + language + "\\n([\\s\\S]*?)```", "g"))].map((match) => match[1] ?? "");
}

/** Each value that stands where a token goes: after `Bearer`, after `credentials:`, and in an assignment of `ONEKNOCK_TOKEN`. */
function tokenPlaces(text: string): string[] {
  const patterns = [
    /Bearer[ \t]+([^\s"'`]+)/g,
    /\bcredentials:[ \t]*["']?([^\s"'`]+)/g,
    /\bONEKNOCK_TOKEN["']?[ \t]*[=:][ \t]*["']?([^\s"'`,}]+)/g,
  ];
  return patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1] ?? ""));
}

/** The values of the places of a token that are neither the variable nor a placeholder in angle brackets. */
function literalTokens(text: string): string[] {
  return tokenPlaces(text).filter((value) => !/^(\$ONEKNOCK_TOKEN|\$\{ONEKNOCK_TOKEN\}|<[^>]+>)$/.test(value));
}

/** The cells of the row of the table of step 1 for a value. */
function tableRow(value: string): string[] {
  const row = skill.split("\n").find((line) => line.startsWith(`| ${value} |`)) ?? "";
  return row.split("|").map((cell) => cell.trim()).filter((cell) => cell !== "");
}

test("the skill has a name, a description and asks for the values of the team", () => {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(skill);
  expect(match).not.toBeNull();
  const front = match?.[1] ?? "";
  expect(front).toMatch(/^name: oneknock-setup$/m);
  expect(front).toMatch(/^description: \S.+$/m);
  const table = skill.split("\n").filter((line) => line.startsWith("| "));
  for (const value of ["address", "urgent label", "time limit", "model", "channel"]) {
    const row = table.find((line) => line.startsWith(`| ${value} |`));
    expect(row, value).toBeDefined();
    // Each row has a question and a default.
    expect(row?.split("|").filter((cell) => cell.trim() !== "").length).toBe(3);
  }
});

test("the example configuration passes the check of the configuration", () => {
  const data: unknown = JSON.parse(readFileSync(join(folder, "example-configuration.json"), "utf8"));
  const configuration = parseConfiguration(data);
  expect(configuration.rules.length).toBeGreaterThan(0);
  expect(configuration.modelKind).toBe("claude");
  expect(configuration.channel.kind).toBe("ntfy");
  expect(JSON.stringify(data)).not.toMatch(/token|api[-_ ]?key/i);
});

test("each tool that the skill names exists in the MCP server", () => {
  const registered = [...server.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((match) => match[1]);
  expect(registered).toEqual(expect.arrayContaining(["create_token", "send_test_event", "read_judgement"]));
  const named = new Set([...skill.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((match) => match[1] ?? ""));
  // The names with an underscore in the skill that are tools, and no other: a name of a tool that does not exist fails.
  const tools = [...named].filter((name) => /^(create|send|read|list|get|set)_/.test(name));
  for (const name of tools) {
    expect(registered, name).toContain(name);
  }
  for (const name of ["create_token", "send_test_event", "read_judgement"]) {
    expect(named.has(name), name).toBe(true);
  }
});

test("each hook that the skill names is a hook of the README", () => {
  const readmeBlock = codeBlocks(readme, "json").find((block) => block.includes('"hooks"') && block.includes("/claude-code")) ?? "";
  const readmeHooks = Object.keys((JSON.parse(readmeBlock) as { hooks: Record<string, unknown> }).hooks);
  expect(readmeHooks.sort()).toEqual(["PostToolUse", "PostToolUseFailure", "Stop", "UserPromptSubmit"]);
  const skillBlock = codeBlocks(skill, "json").find((block) => block.includes('"hooks"')) ?? "";
  const skillHooks = Object.keys((JSON.parse(skillBlock) as { hooks: Record<string, unknown> }).hooks);
  expect(skillHooks.sort()).toEqual(readmeHooks);
  // The text names each hook, and each name of a hook in the text is one of the four.
  for (const name of readmeHooks) {
    expect(skill).toContain(`\`${name}\``);
  }
  const named = [...skill.matchAll(/`((?:[A-Z][a-z]+){2,})`/g)].map((match) => match[1] ?? "");
  for (const name of named) {
    expect(readmeHooks, name).toContain(name);
  }
  expect(skillBlock).toContain("$ONEKNOCK_TOKEN");
});

test("the skill applies nothing and keeps no token in a file", () => {
  const text = skill.replace(/\s+/g, " ");
  for (const sentence of [
    "Write exactly three files",
    "Apply nothing",
    "Change no running system",
    "Push nothing",
    "Never write a token into a file",
    "nothing was applied, no token is in a file, and nothing was pushed",
  ]) {
    expect(text, sentence).toContain(sentence);
  }
  // No literal token, short or long: each place of a token holds the variable or a placeholder.
  // intents/work-item-122.md, check 9
  expect(tokenPlaces(skill).length).toBeGreaterThan(0);
  expect(literalTokens(skill)).toEqual([]);
  // The check finds a short literal token in each place.
  for (const line of [
    'Authorization: Bearer abc123"',
    "credentials: abc123",
    "ONEKNOCK_TOKEN=abc123",
    'export ONEKNOCK_TOKEN="abc123"',
    '"ONEKNOCK_TOKEN": "abc123"',
    "Bearer $ONEKNOCK_TOKENX",
  ]) {
    expect(literalTokens(line), line).toHaveLength(1);
  }
  // Alertmanager reads the token from a file only.
  expect(skill).not.toMatch(/^\s*credentials:/m);
  expect(skill).not.toMatch(/\b[A-Za-z0-9_-]{32,}\b/);
});

test("the lines for Alertmanager name the address and the place of the token", () => {
  const block = codeBlocks(skill, "yaml").find((text) => text.includes("webhook_configs")) ?? "";
  expect(block).toMatch(/^receivers:$/m);
  expect(block).toMatch(/^\s+- name: oneknock$/m);
  expect(block).toMatch(/^\s+- url: https?:\/\/\S+\/events\/alertmanager$/m);
  expect(block).toMatch(/^\s+credentials_file: \/\S+$/m);
  expect(block).toMatch(/^\s+- receiver: oneknock$/m);
  expect(block).not.toMatch(/^\s+credentials: /m);
  // The path of the events of Alertmanager is an address of the endpoint, in the format named `alertmanager`.
  const endpoint = readFileSync(join(root, "src", "http", "endpoint.ts"), "utf8");
  expect(endpoint).toContain('"/events/"');
  const configuration = JSON.parse(readFileSync(join(folder, "example-configuration.json"), "utf8")) as { formats: Record<string, unknown> };
  expect(Object.keys(configuration.formats)).toContain("alertmanager");
});

test("the skill hands over to the knowledge agent and stops when it is absent", () => {
  const step = skill.split(/^## /m).find((part) => part.startsWith("Step 6")) ?? "";
  expect(step).toMatch(/knowledge agent/);
  expect(step).toMatch(/not present/);
  expect(step).toMatch(/tell the engineer/);
  expect(step).toMatch(/stop/);
  // It is the last step, before the result.
  expect(skill.indexOf("## Step 6")).toBeGreaterThan(skill.indexOf("## Step 5"));
  expect(skill.indexOf("## Step 6")).toBeLessThan(skill.indexOf("## The result"));
});

// intents/work-item-122.md, check 10
test("the defaults of the table equal the default configuration file", () => {
  const file = JSON.parse(readFileSync(join(root, "on-call", "configuration.json"), "utf8")) as {
    timeLimitSeconds: number;
    formats: { alertmanager: { options: { urgentLabel: string; urgentValue: string } } };
  };
  const { urgentLabel, urgentValue } = file.formats.alertmanager.options;
  const label = tableRow("urgent label")[2] ?? "";
  expect([...label.matchAll(/`([^`]+)`/g)].map((match) => match[1])).toEqual([urgentLabel, urgentValue]);
  expect(label).toMatch(new RegExp(`^\`${urgentLabel}\` with the value \`${urgentValue}\`$`));
  const limit = tableRow("time limit")[2] ?? "";
  expect(limit).toBe(`\`${file.timeLimitSeconds}\` (\`timeLimitSeconds\`)`);
});

// intents/work-item-122.md, check 11
test("the option keys of step 2 pass the check of the configuration", () => {
  const step = skill.split(/^## /m).find((part) => part.startsWith("Step 2")) ?? "";
  // The defaults in brackets name addresses, not keys.
  const text = step.replace(/\s+/g, " ").replace(/ \([^)]*\)/g, "");
  /** The keys that step 2 names for a kind: the names in backticks after "`<kind>` takes", up to ", and no" or ";". */
  const keys = (kind: string): string[] => {
    const found = new RegExp(`\`${kind}\` takes ([^;.]*?)(?:, and no [^;.]*)?(?:;|\\. )`).exec(text);
    expect(found, kind).not.toBeNull();
    const part = found?.[1] ?? "";
    return [...part.matchAll(/`([A-Za-z]+)`/g)].map((match) => match[1] ?? "");
  };
  const example = JSON.parse(readFileSync(join(folder, "example-configuration.json"), "utf8")) as {
    model: { options: Record<string, unknown> } & Record<string, unknown>;
  } & Record<string, unknown>;
  // A value for each key the example lacks; the others come from the example.
  const values: Record<string, unknown> = {
    ...example.model.options,
    url: "https://jev.example.test/v1/systemone",
  };
  const withModel = (kind: string, names: string[]): unknown => ({
    ...example,
    model: { ...example.model, kind, options: Object.fromEntries(names.map((name) => [name, values[name]])) },
  });
  const servers: Record<string, string> = { ntfy: "https://ntfy.sh", bark: "https://api.day.app" };
  const withChannel = (kind: string, names: string[]): unknown => ({
    ...example,
    channel: { kind, ...Object.fromEntries(names.map((name) => [name, servers[kind] ?? "https://example.test"])) },
  });
  const named: Record<string, string[]> = {};
  for (const kind of ["claude", "jev", "ntfy", "bark", "recording"]) {
    named[kind] = keys(kind);
  }
  expect(named["claude"]).toEqual(["model", "inputPricePerMillion", "outputPricePerMillion"]);
  expect(named["jev"]).toEqual(["model", "url", "inputPricePerMillion"]);
  expect(named["ntfy"]).toEqual(["server"]);
  expect(named["bark"]).toEqual(["server"]);
  expect(named["recording"]).toEqual([]);
  for (const kind of ["claude", "jev"]) {
    expect(parseConfiguration(withModel(kind, named[kind] ?? [])).modelKind, kind).toBe(kind);
  }
  for (const kind of ["ntfy", "bark", "recording"]) {
    expect(parseConfiguration(withChannel(kind, named[kind] ?? [])).channel.kind, kind).toBe(kind);
  }
  // A key of the other kind fails.
  expect(() => parseConfiguration(withModel("jev", [...(named["jev"] ?? []), "outputPricePerMillion"]))).toThrow(
    "outputPricePerMillion",
  );
  expect(() => parseConfiguration(withChannel("recording", ["server"]))).toThrow("server");
});
