// The text checks of the contract look for forbidden text only; this test checks the content of the documents.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");

// intents/work-item-113.md, check 11
test("the documents describe the MCP server", () => {
  const readme = read("README.md");
  for (const text of ["claude mcp add --transport http", "/mcp", "Authorization: Bearer", "send_test_event", "read_judgement"]) {
    expect(readme).toContain(text);
  }
  const architecture = read("docs/architecture.md");
  const row = architecture.split("\n").find((line) => line.startsWith("| MCP server |"));
  expect(row).toBeDefined();
  for (const text of ["src/mcp/server.ts", "send_test_event", "read_judgement", "token", "Request", "Response"]) {
    expect(row).toContain(text);
  }
  expect(row).not.toMatch(/\| planned \|/);
  const product = read("docs/product.md");
  expect(product).toContain("MCP server");
  expect(product).toContain("send_test_event");
  expect(product).toContain("read_judgement");
});
