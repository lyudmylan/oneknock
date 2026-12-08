// intents/work-item-116.md, check 4.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { expect, test } from "vitest";

const example = join(import.meta.dirname, "..", "knowledge", "example");

function files(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

function front(text: string): string {
  return /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";
}

test("each file of the example follows the rules of the skill", () => {
  const all = files(example).filter((path) => path.endsWith(".md"));
  const concepts = all.filter((path) => !["index.md", "log.md"].includes(relative(example, path)));
  expect(concepts.length).toBeGreaterThan(0);
  for (const path of concepts) {
    const keys = front(readFileSync(path, "utf8"));
    expect(keys, path).toMatch(/^type: \S.*$/m);
    expect(keys, path).toMatch(/^generated: \S.*$/m);
    expect(keys, path).not.toMatch(/^verified:/m);
  }
  const index = front(readFileSync(join(example, "index.md"), "utf8"));
  expect(index).toContain('okf_version: "0.3"');
});
