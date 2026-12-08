// The on-call use case holds the defaults. intents/work-item-99.md, checks 4, 6 and 7.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const srcFolder = join(root, "src");

function sourceFiles(): string[] {
  return readdirSync(srcFolder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name));
}

// The values of the on-call use case, which only the default file holds.
const values: [string, RegExp][] = [
  ["the name of the rule", /an urgent event gets a knock/i],
  ["the label", /severity/i],
  ["the value", /critical/i],
  ["the time limit", /\b600\b/],
];

test("no file under src holds a value of the on-call use case", () => {
  expect(existsSync(join(srcFolder, "first-rule.ts"))).toBe(false);
  expect(existsSync(join(srcFolder, "first-format.ts"))).toBe(false);
  const files = sourceFiles();
  // A search that reads no file is a broken check.
  expect(files.length).toBeGreaterThan(0);
  const found = files.flatMap((file) => {
    let text = readFileSync(file, "utf8");
    // `critical` is also a level of the Bark protocol. The Bark channel may hold it on one line only, the
    // constant of its levels; the same word on any other line of that file still fails.
    // intents/work-item-104.md, check 15
    if (relative(root, file) === join("src", "channel", "bark.ts")) {
      const levels = 'const LEVELS = { knock: "critical", quiet: "passive" } as const;';
      text = text.split("\n").filter((line) => line !== levels).join("\n");
    }
    return values.filter(([, pattern]) => pattern.test(text)).map(([name]) => `${relative(root, file)}: ${name}`);
  });
  expect(found).toEqual([]);
});

test("the folder of the on-call use case holds the default configuration file", () => {
  const path = join(root, "on-call", "configuration.json");
  expect(existsSync(path)).toBe(true);
  const file = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  expect(file["rules"]).toEqual([
    { name: "an urgent event gets a knock", when: { value: "urgent", equals: true }, action: "knock" },
  ]);
  expect(file["formats"]).toEqual({
    alertmanager: { kind: "alertmanager", options: { urgentLabel: "severity", urgentValue: "critical" } },
  });
  expect(file["timeLimitSeconds"]).toBe(600);
});

test("the README tells a team to copy the default file", () => {
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const start = readme.indexOf("## Configure a team");
  expect(start).toBeGreaterThanOrEqual(0);
  const next = readme.indexOf("\n## ", start + 1);
  const section = readme.slice(start, next === -1 ? undefined : next);
  expect(section).toContain("on-call/configuration.json");
  expect(section).toMatch(/copy/i);
  expect(section).toMatch(/change the copy/i);
  expect(section).toContain("ONEKNOCK_CONFIG_FILE");
});

test("the documents name the default file of the on-call use case", () => {
  const file = "on-call/configuration.json";
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  const lines = architecture.split("\n");
  for (const start of ["| Start of the process |", "| Event format |"]) {
    const row = lines.find((line) => line.startsWith(start));
    expect(row).toBeDefined();
    expect(row).toContain(file);
  }
  // The paragraph about use cases: a block that is no table row and names both a use case and the default file,
  // so a reword of the paragraph keeps the test green. intents/work-item-122.md, check 1
  const paragraph = architecture
    .split(/\n\s*\n/)
    .find((block) => !block.trimStart().startsWith("|") && /use case/.test(block.replace(/\s+/g, " ")) && block.includes(file));
  expect(paragraph).toBeDefined();
  expect(paragraph).toContain(file);
  expect(readFileSync(join(root, "docs", "product.md"), "utf8")).toContain(file);
});

// intents/work-item-103.md, check 13
test("the documents say how many times oneknock tries and what happens after the last try", () => {
  const product = readFileSync(join(root, "docs", "product.md"), "utf8");
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  const lines = architecture.split("\n");
  for (const text of [product, architecture]) {
    expect(text).toContain("`channelTries`");
    expect(text).toContain("`channelWaitMs`");
    expect(text).toContain("`channelTimeLimitMs`");
    expect(text).toMatch(/default 3/);
    expect(text).toMatch(/after the last failed try/i);
    expect(text).toMatch(/never sent a second time/);
  }
  const start = lines.find((line) => line.startsWith("| Start of the process |"));
  expect(start).toContain("`channelTries`");
  expect(start).toContain("is closed");
  expect(start).not.toContain("a known gap");
  expect(lines.find((line) => line.startsWith("| Channel |"))).toContain("`RetryChannel`");
});

// intents/work-item-102.md, check 11
test("the documents name the cost limit setting and say that the sum lives in memory", () => {
  const product = readFileSync(join(root, "docs", "product.md"), "utf8");
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  const lines = architecture.split("\n");
  for (const text of [product, architecture]) {
    expect(text).toContain("`costLimitPerDay`");
    expect(text).toMatch(/in memory/);
    expect(text).toMatch(/restart starts it at zero/);
  }
  expect(lines.find((line) => line.startsWith("| Model |"))).toContain("`costLimitPerDay`");
  expect(lines.find((line) => line.startsWith("| Start of the process |"))).toContain("`costLimitPerDay`");
});

// intents/work-item-101.md, check 11
test("the documents name the knowledge setting and the home of the format", () => {
  const product = readFileSync(join(root, "docs", "product.md"), "utf8");
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  const lines = architecture.split("\n");
  const store = lines.find((line) => line.startsWith("| Knowledge store |"));
  expect(store).toContain("https://github.com/open-knowledge-format/open-knowledge-format");
  expect(store).toContain("0.3");
  expect(store).not.toContain("GoogleCloudPlatform/open-knowledge-format");
  expect(lines.find((line) => line.startsWith("| Start of the process |"))).toContain("`knowledge`");
  expect(lines.find((line) => line.startsWith("| Model |"))).toContain("`knowledge`");
  expect(product).toContain("`knowledge`");
});

// intents/work-item-100.md, check 11
test("the documents name the model setting of the configuration", () => {
  const product = readFileSync(join(root, "docs", "product.md"), "utf8");
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  for (const text of [product, architecture]) {
    expect(text).not.toMatch(/until the judgement of the model exists/i);
  }
  expect(product).toContain("`model`");
  const row = architecture.split("\n").find((line) => line.startsWith("| Start of the process |"));
  expect(row).toContain("`model`");
  expect(row).toContain("`timeLimitMs`");
  const model = architecture.split("\n").find((line) => line.startsWith("| Model |"));
  expect(model).toContain("`model`");
});

// intents/work-item-104.md, check 9
test("the default configuration holds no key of the bark channel", () => {
  const text = readFileSync(join(root, "on-call", "configuration.json"), "utf8");
  expect(text).not.toMatch(/device|bark|key/i);
  const file = JSON.parse(text) as Record<string, unknown>;
  expect(file["channel"] === undefined || (file["channel"] as { kind: string }).kind === "recording").toBe(true);
});

// intents/work-item-104.md, check 12
test("the documents say what a push through bark holds", () => {
  const product = readFileSync(join(root, "docs", "product.md"), "utf8");
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  const readme = readFileSync(join(root, "README.md"), "utf8");
  for (const text of [product, architecture]) {
    expect(text).toContain("`critical`");
    expect(text).toContain("`passive`");
    expect(text).toContain("AES-128-CBC");
    expect(text).toContain("`ONEKNOCK_BARK_DEVICE_KEY`");
    expect(text).toContain("`ONEKNOCK_BARK_KEY`");
    expect(text).toContain("`oneknock`");
    expect(text).toMatch(/2500 bytes/);
    expect(text).toMatch(/in plain text/);
    expect(text).toMatch(/is cut/);
  }
  const channel = architecture.split("\n").find((line) => line.startsWith("| Channel |"));
  expect(channel).toContain("`BarkChannel`");
  expect(channel).toContain("`src/channel/bark.ts`");
  const start = readme.indexOf("## Connect an iPhone");
  expect(start).toBeGreaterThanOrEqual(0);
  const next = readme.indexOf("\n## ", start + 1);
  const section = readme.slice(start, next === -1 ? undefined : next);
  for (const text of ["Bark", "ONEKNOCK_BARK_DEVICE_KEY", "ONEKNOCK_BARK_KEY", "16", '"kind": "bark"', "critical"]) {
    expect(section, text).toContain(text);
  }
});

// intents/work-item-105.md, check 10
test("the default configuration holds no setting of the ntfy channel", () => {
  const text = readFileSync(join(root, "on-call", "configuration.json"), "utf8");
  expect(text).not.toMatch(/ntfy|topic|token/i);
  const file = JSON.parse(text) as Record<string, unknown>;
  expect(file["channel"] === undefined || (file["channel"] as { kind: string }).kind === "recording").toBe(true);
});

// intents/work-item-105.md, check 13
test("the documents say what a push through ntfy holds", () => {
  const product = readFileSync(join(root, "docs", "product.md"), "utf8");
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  const readme = readFileSync(join(root, "README.md"), "utf8");
  for (const text of [product, architecture]) {
    expect(text).toContain("`ONEKNOCK_NTFY_TOPIC`");
    expect(text).toContain("`ONEKNOCK_NTFY_TOKEN`");
    expect(text).toContain("the app ntfy");
    expect(text).toMatch(/does not\s+encrypt/);
    expect(text).toMatch(/no\s+evidence/);
    expect(text).toMatch(/priority\s+5/);
    expect(text).toMatch(/priority\s+2/);
  }
  const channel = architecture.split("\n").find((line) => line.startsWith("| Channel |"));
  expect(channel).toContain("`NtfyChannel`");
  expect(channel).toContain("`src/channel/ntfy.ts`");
  const start = readme.indexOf("## Connect an Android phone");
  expect(start).toBeGreaterThanOrEqual(0);
  const next = readme.indexOf("\n## ", start + 1);
  const section = readme.slice(start, next === -1 ? undefined : next);
  for (const text of ["ntfy", "ONEKNOCK_NTFY_TOPIC", "ONEKNOCK_NTFY_TOKEN", '"kind": "ntfy"', "password", "long and random"]) {
    expect(section, text).toContain(text);
  }
});

// intents/work-item-106.md, check 14
test("the documents say how a team selects Jev", () => {
  const product = readFileSync(join(root, "docs", "product.md"), "utf8");
  const architecture = readFileSync(join(root, "docs", "architecture.md"), "utf8");
  const readme = readFileSync(join(root, "README.md"), "utf8");
  for (const text of [product, architecture]) {
    for (const part of ["`jev`", "`ONEKNOCK_JEV_API_KEY`", "`inputPricePerMillion`", "`jev-latest`", "`noul`", "64,000", "32,000"]) {
      expect(text, part).toContain(part);
    }
    expect(text).toMatch(/leave\s+oneknock/);
    expect(text).toMatch(/divided\s+by\s+one\s+million/);
    expect(text).toMatch(/no\s+retry/);
  }
  const model = architecture.split("\n").find((line) => line.startsWith("| Model |"));
  expect(model).toContain("`src/model/jev.ts`");
  const start = readme.indexOf("## Select Jev as the model");
  expect(start).toBeGreaterThanOrEqual(0);
  const next = readme.indexOf("\n## ", start + 1);
  const section = readme.slice(start, next === -1 ? undefined : next);
  for (const text of ["ONEKNOCK_JEV_API_KEY", '"kind": "jev"', "inputPricePerMillion", "jev-latest", "Authorization"]) {
    expect(section, text).toContain(text);
  }
});
