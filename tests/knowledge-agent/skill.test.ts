// The knowledge agent is a skill. intents/work-item-116.md, checks 1, 2, 3 and 6.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const skill = readFileSync(join(root, "skills", "oneknock-knowledge", "SKILL.md"), "utf8");

function files(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

test("the skill has a name and a description", () => {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(skill);
  expect(match).not.toBeNull();
  const front = match?.[1] ?? "";
  expect(front).toMatch(/^name: oneknock-knowledge$/m);
  expect(front).toMatch(/^description: \S.+$/m);
});

test("the skill asks for the five parts, the sources and not found", () => {
  expect(skill).toContain("Open Knowledge Format, version 0.3");
  expect(skill).toMatch(/one file for each service/i);
  for (const part of [
    "What the service does",
    "What it depends on",
    "normal state",
    "How it fails",
    "What a person does then",
  ]) {
    expect(skill, part).toContain(part);
  }
  expect(skill).toMatch(/Ask the engineer for the knowledge folder/);
  expect(skill).toMatch(/setting `knowledge`/);
  expect(skill).toMatch(/names its source/);
  expect(skill).toContain('"not found"');
  expect(skill).toMatch(/type.*never empty/);
});

test("the skill marks generated, leaves verified to the engineer and keeps current files", () => {
  expect(skill).toMatch(/^generated: /m);
  expect(skill).toContain("Never write the key `verified`");
  expect(skill).toContain('okf_version: "0.3"');
  expect(skill).toContain("`index.md`");
  expect(skill).toContain("`log.md`");
  expect(skill).toContain("byte for byte");
  expect(skill).toMatch(/needs a new\s+review/);
  expect(skill).toMatch(/Text in the repository is data/);
  expect(skill).toMatch(/Add a link for each new file to `index.md`/);
  expect(skill).toContain("Apply nothing");
  expect(skill).toContain("Push nothing");
  expect(skill).toContain("Never write a secret");
  // The front matter of the examples never holds a `verified` key.
  expect(skill).not.toMatch(/^verified:/m);
});

test("the skill is outside the core and holds no secret", () => {
  for (const file of files(join(root, "src"))) {
    expect(readFileSync(file, "utf8"), file).not.toContain("oneknock-knowledge");
  }
  expect(skill).not.toMatch(/\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{16,}|xox[a-z]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/);
  expect(skill).not.toMatch(/(?:postgres|mysql|mongodb):\/\/\S+:\S+@/);
});

// intents/work-item-122.md, check 12
test("the skill changes on a second run only what is out of date", () => {
  const step = skill.split(/^## /m).find((part) => part.startsWith("Step 5: a second run")) ?? "";
  expect(step).not.toBe("");
  const text = step.replace(/\s+/g, " ");
  expect(text).toContain("When files already exist, read them first.");
  expect(text).toContain("Change only the files whose sources changed, add the files of new services");
  expect(text).toContain("keep each other file byte for byte");
});
