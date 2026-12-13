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

// intents/work-item-161.md, check 8
test("the documents name the model, the threshold and the cost limit of the lab with their reasons", () => {
  const lab = JSON.parse(read("lab/configuration.json")) as {
    model: { options: { model: string; inputPricePerMillion: number; outputPricePerMillion: number }; threshold: number };
    costLimitPerDay: number;
  };
  const readme = read("README.md");
  const section = readme.split("## Start the lab")[1]?.split("\n## ")[0] ?? "";
  const table = section.split("### The model of the lab")[1]?.split("\n### ")[0] ?? "";
  // Each value of the file has a row with its value and a reason.
  const row = (name: string): string => table.split("\n").find((line) => line.startsWith(`| ${name} |`)) ?? "";
  const reason = (line: string): string => line.split(" | ")[2] ?? "";
  expect(row("Model")).toContain(`\`${lab.model.options.model}\``);
  expect(row("Model")).toContain(`${lab.model.options.inputPricePerMillion} US dollars`);
  expect(row("Model")).toContain(`${lab.model.options.outputPricePerMillion} for one million output tokens`);
  expect(row("Threshold")).toContain(`| ${lab.model.threshold} |`);
  expect(row("Cost limit per day")).toContain(`| ${lab.costLimitPerDay} US dollar`);
  for (const name of ["Model", "Threshold", "Cost limit per day"]) {
    expect(reason(row(name)).length, `the reason of ${name}`).toBeGreaterThan(40);
  }
  for (const text of ["ONEKNOCK_CLAUDE_API_KEY", "lab/.env", "lab/configuration.json", "not a default of the on-call use case"]) {
    expect(section).toContain(text);
  }
  const architecture = read("docs/architecture.md");
  const labRow = architecture.split("\n").find((line) => line.startsWith("| oneknock lab |")) ?? "";
  for (const text of [
    `\`${lab.model.options.model}\``,
    `threshold ${lab.model.threshold}`,
    `cost limit per day ${lab.costLimitPerDay} US dollar`,
    "ONEKNOCK_CLAUDE_API_KEY",
    "lab/.env",
    "lab/configuration.json",
    "#161",
  ]) {
    expect(labRow).toContain(text);
  }
  expect((labRow.match(/Reason:/g) ?? []).length).toBeGreaterThanOrEqual(3);
  expect(read("docs/product.md")).toContain("lab/configuration.json");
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

// intents/work-item-162.md, check 12
test("the documents say how to start the agent of the lab, its tools and its time limit", () => {
  const example = read("lab/example.env");
  const limit = /^LAB_AGENT_TIME_LIMIT_SECONDS=(\d+)$/m.exec(example)?.[1] ?? "";
  const readme = read("README.md");
  const section = readme.split("## Start the lab")[1]?.split("\n## ")[0] ?? "";
  const steps = section.split("### ")[0] ?? "";
  expect(steps).toContain("node lab/agent.ts");
  for (const text of [
    "node lab/agent.ts",
    "Claude Code account",
    "lab/read-lab.ts",
    "dontAsk",
    `${limit} seconds`,
    "LAB_AGENT_TIME_LIMIT_SECONDS",
    "ONEKNOCK_TOKEN",
    "LAB_AGENT_LISTEN_HOST",
    "checks no token",
    "queue",
  ]) {
    expect(section, text).toContain(text);
  }
  const scenarios = section.split("### Run the lab scenarios")[1] ?? "";
  expect(scenarios).toContain("--agent claude-code");
  const architecture = read("docs/architecture.md");
  const labRow = architecture.split("\n").find((line) => line.startsWith("| oneknock lab |")) ?? "";
  for (const text of ["lab/agent.ts", "lab/read-lab.ts", "dontAsk", `${limit} seconds`, "queue", "0.0.0.0", "#162"]) {
    expect(labRow, text).toContain(text);
  }
  expect(read("docs/product.md")).toContain("lab/agent.ts");
});
