// intents/work-item-116.md, check 7.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");

test("the documents say that the knowledge agent exists and how to run it", () => {
  const readme = read("README.md");
  const start = readme.indexOf("## Write the knowledge with the knowledge agent");
  expect(start).toBeGreaterThanOrEqual(0);
  const section = readme.slice(start).split("\n## ")[0] ?? "";
  for (const text of ["skills/oneknock-knowledge", ".claude/skills/", "SKILL.md", "generated", "verified", "applies nothing"]) {
    expect(section, text).toContain(text);
  }
  const product = read("docs/product.md");
  expect(product).not.toContain("writes the knowledge. It is not built yet");
  expect(product).toContain("skills/oneknock-knowledge");
  const architecture = read("docs/architecture.md");
  const row = architecture.split("\n").find((line) => line.startsWith("| Knowledge agent |"));
  expect(row).toBeDefined();
  expect(row).toContain("skills/oneknock-knowledge/SKILL.md");
  expect(row).toMatch(/\| built \|/);
  expect(row).not.toMatch(/\| planned \|/);
  const store = architecture.split("\n").find((line) => line.startsWith("| Knowledge store |"));
  expect(store).not.toContain("The knowledge agent that writes it is planned");
});
