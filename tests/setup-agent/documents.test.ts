// The text checks of the contract look for forbidden text only; this test checks the content of the documents.
// intents/work-item-115.md, check 7.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");

test("the documents say how an engineer gets and runs the skill", () => {
  const readme = read("README.md");
  const start = readme.indexOf("## Set up a team with the setup agent");
  expect(start).toBeGreaterThanOrEqual(0);
  const section = readme.slice(start).split("\n## ")[0] ?? "";
  for (const text of ["skills/oneknock-setup", ".claude/skills/", "SKILL.md", "ONEKNOCK_TOKEN", "three files", "applies nothing", "create_token"]) {
    expect(section, text).toContain(text);
  }
  const architecture = read("docs/architecture.md");
  const row = architecture.split("\n").find((line) => line.startsWith("| Setup agent |"));
  expect(row).toBeDefined();
  for (const text of ["skills/oneknock-setup/SKILL.md", "no code path", "outside the core"]) {
    expect(row, text).toContain(text);
  }
  expect(row).not.toMatch(/\| planned \|/);
  const product = read("docs/product.md");
  const parts = product.slice(product.indexOf("## Parts")).split("\n## ")[0] ?? "";
  expect(parts).toContain("skills/oneknock-setup");
  expect(parts).not.toContain("They\n  are not built yet");
});
