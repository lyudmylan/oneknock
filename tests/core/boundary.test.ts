// Checks that hold for each later change of the core.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import { MODEL_KINDS } from "../../src/model/index.ts";
import { sources } from "./import-sources.ts";

const coreFolder = resolve(dirname(fileURLToPath(import.meta.url)), "../../src/core");

// The terms of the on-call use case that the core must not hold.
const terms = [
  "alert",
  "on-call",
  "Alertmanager",
  "Prometheus",
  "severity",
  "severe",
  "incident",
  "engineer",
];

function coreFiles(): string[] {
  const entries = readdirSync(coreFolder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name));
}

function staysInCore(file: string, source: string): boolean {
  if (!source.startsWith("./") && !source.startsWith("../")) {
    return false;
  }
  const target = relative(coreFolder, resolve(dirname(file), source));
  return target !== "" && !target.startsWith(`..${sep}`) && target !== "..";
}

// intents/urgent-event-knock.md, check 8; intents/work-item-98.md, check 8
test("the core imports no file outside the core", () => {
  const files = coreFiles();
  expect(files.length).toBeGreaterThan(0);
  // The core has imports between its files, so a change that finds no source is a broken check.
  expect(files.flatMap((file) => sources(readFileSync(file, "utf8"))).length).toBeGreaterThan(0);
  const outside = files.flatMap((file) =>
    sources(readFileSync(file, "utf8"))
      .filter((source) => !staysInCore(file, source))
      .map((source) => `${relative(coreFolder, file)}: ${source}`),
  );
  expect(outside).toEqual([]);
  // intents/work-item-103.md, check 11: the tries and their wait live in a channel, so the files that send hold no timer.
  for (const name of ["channel.ts", "judge.ts", "time-limit.ts"]) {
    expect(readFileSync(join(coreFolder, name), "utf8"), name).not.toMatch(/setTimeout|setInterval/);
  }
});

// intents/urgent-event-knock.md, check 9; intents/work-item-98.md, check 9
test("the core holds no term of the on-call use case", () => {
  const files = coreFiles();
  expect(files.length).toBeGreaterThan(0);
  const found = files.flatMap((file) => {
    const text = readFileSync(file, "utf8").toLowerCase();
    return terms
      .filter((term) => text.includes(term.toLowerCase()))
      .map((term) => `${relative(coreFolder, file)}: ${term}`);
  });
  expect(found).toEqual([]);
});

// intents/work-item-100.md, check 9
// The test matches each kind name as a whole word, also in a comment. So a kind name is no common word
// of the core: a comment in the core that uses such a word fails here and needs another word.
test("the core holds no term of a kind of model", () => {
  const files = coreFiles();
  expect(files.length).toBeGreaterThan(0);
  expect(MODEL_KINDS.length).toBeGreaterThan(0);
  const found = files.flatMap((file) => {
    const text = readFileSync(file, "utf8");
    return MODEL_KINDS.filter((kind) => new RegExp(`\\b${kind}\\b`, "i").test(text)).map(
      (kind) => `${relative(coreFolder, file)}: ${kind}`,
    );
  });
  expect(found).toEqual([]);
});
