// The documents of the lab: how to start it and what each part does.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");

// intents/work-item-119.md, check 8
test("the documents say how to run the lab scenarios and how to read the result", () => {
  const readme = read("README.md");
  const section = readme.split("### Run the lab scenarios")[1]?.split("\n## ")[0] ?? "";
  for (const text of [
    "node lab/scenarios.ts <folder> <result file>",
    "lab/scenarios/",
    "`answer`",
    "`state`",
    "`requests`",
    "falsePositives",
    "falseNegatives",
    "time limit",
    "no agent",
    "exit code",
    "still firing",
  ]) {
    expect(section).toContain(text);
  }
  for (const name of ["docs/architecture.md", "docs/product.md"]) {
    expect(read(name)).toContain("lab/scenarios");
  }
  expect(read("docs/architecture.md")).toContain("#119");
  expect(read("docs/product.md")).toContain("lab/scenarios.ts <folder>");
});

// intents/work-item-117.md, check 7
test("the documents describe how to start the lab and what each part does", () => {
  const readme = read("README.md");
  expect(readme).toContain("## Start the lab");
  const section = readme.split("## Start the lab")[1]?.split("\n## ")[0] ?? "";
  for (const text of [
    "lab/example.env",
    "docker compose --env-file lab/.env --file lab/compose.yaml up -d",
    "stop prometheus",
    "down",
    "LAB_AGENT_URL",
    "node lab/check.ts",
    "faultline",
    "Prometheus",
    "Alertmanager",
    "PostgreSQL",
    "recording channel",
  ]) {
    expect(section).toContain(text);
  }
  const architecture = read("docs/architecture.md");
  for (const text of ["lab/compose.yaml", "lab/check.ts", "lab/prometheus.yml", "lab/alertmanager.yml", "lab/example.env", "#117"]) {
    expect(architecture).toContain(text);
  }
  expect(read("docs/product.md")).toContain("lab/compose.yaml");
});
