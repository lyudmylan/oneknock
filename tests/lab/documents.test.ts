// The documents of the lab: how to start it and what each part does.
import { readdirSync, readFileSync } from "node:fs";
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
  // intents/work-item-164.md, check 3
  const refusals = ["a pipe (`|`)", "`&`", "a new line"];
  for (const text of refusals) {
    expect(section, text).toContain(text);
  }
  const scenarios = section.split("### Run the lab scenarios")[1] ?? "";
  expect(scenarios).toContain("--agent claude-code");
  const architecture = read("docs/architecture.md");
  const labRow = architecture.split("\n").find((line) => line.startsWith("| oneknock lab |")) ?? "";
  for (const text of ["lab/agent.ts", "lab/read-lab.ts", "dontAsk", `${limit} seconds`, "queue", "0.0.0.0", "#162", ...refusals]) {
    expect(labRow, text).toContain(text);
  }
  expect(read("docs/product.md")).toContain("lab/agent.ts");
});

// intents/work-item-168.md, check 6
test("the documents name the setting that turns off thinking, its default and the reason of the lab", () => {
  const readme = read("README.md");
  const product = read("docs/product.md");
  const architecture = read("docs/architecture.md");
  const row = (text: string, name: string): string => text.split("\n").find((line) => line.startsWith(`| ${name} |`)) ?? "";
  // The README wraps its lines, so its spaces and line ends count as one space.
  const select = (readme.split("## Select a Claude model")[1]?.split("\n## ")[0] ?? "").replace(/\s+/g, " ");
  const claudeParagraph = product.split("\n").find((line) => line.startsWith("The model of the kind `claude`")) ?? "";
  const modelRow = row(architecture, "Model");
  // The setting, its value, its default and the refusal of some models, in each place that names the options.
  for (const [name, text] of [
    ["README", select],
    ["product", claudeParagraph],
    ["architecture", modelRow],
  ] as const) {
    for (const part of [
      "`thinking`",
      '"disabled"',
      "no field `thinking`",
      "model.options.thinking",
      "`claude-haiku-5-5` accepts",
      "`claude-opus-5-5` and `claude-sonnet-5-5` refuse",
      "2026-12-13",
      "knock",
    ]) {
      expect(text, `${name}: ${part}`).toContain(part);
    }
    expect(text, name).toMatch(/refused call is (a 400, )?a failure of the model/);
  }
  // The choice of the lab and its reason.
  const table = readme.split("### The model of the lab")[1]?.split("\n### ")[0] ?? "";
  const thinking = row(table, "Thinking");
  for (const part of ['`"disabled"`', "200 output tokens", "`max_tokens`", "before the number", "refuse"]) {
    expect(thinking, part).toContain(part);
  }
  const labRow = row(architecture, "oneknock lab");
  for (const part of ['"thinking": "disabled"', "200 output tokens", "`max_tokens`", "#168"]) {
    expect(labRow, part).toContain(part);
  }
  const labItem = product.split("\n").find((line) => line.includes("lab/configuration.json") && line.includes("claude-haiku-5-5")) ?? "";
  for (const part of ['"thinking": "disabled"', "200 output tokens", "`max_tokens`"]) {
    expect(labItem, part).toContain(part);
  }
});

// intents/work-item-178.md, check 8
test("the documents describe the short faults and what decided each action", () => {
  const readme = read("README.md");
  const section = readme.split("### Run the lab scenarios")[1]?.split("\n## ")[0] ?? "";
  for (const text of [
    "`short-fault`",
    "`start`",
    "`stopAfterMs`",
    "`end`",
    "`after`",
    "`short-chaos-failures`",
    "`short-chaos-latency`",
    "`no-person`",
    "`decidedBy`",
    "`modelJudged`",
    "`rules`",
    "`noPersonScenarios`",
    "`noPersonModelJudged`",
    "no-person scenarios that the model judged: <n> of <m>",
    "`closed before judgement`",
    "`time limit`",
    "did not test the model",
  ]) {
    expect(section, text).toContain(text);
  }
  const row = read("docs/architecture.md").split("\n").find((line) => line.startsWith("| oneknock lab |")) ?? "";
  for (const text of [
    "#178",
    "`short-fault`",
    "`stopAfterMs`",
    "short-chaos-failures",
    "short-chaos-latency",
    "`decidedBy`",
    "`modelJudged`",
    "`noPersonModelJudged`",
    "did not test the model",
    "Choice of the plan",
  ]) {
    expect(row, text).toContain(text);
  }
  const product = read("docs/product.md");
  for (const text of ["short-chaos-failures", "short-chaos-latency", "no person is needed", "does not test the model"]) {
    expect(product, text).toContain(text);
  }
});

// intents/work-item-181.md, check 9
test("the documents describe the runs of each scenario and the fields of their result", () => {
  const readme = read("README.md");
  const section = readme.split("### Run the lab scenarios")[1]?.split("\n## ")[0] ?? "";
  for (const text of [
    "`--runs`",
    "`LAB_RUNS`",
    "by default 1",
    "starts the lab service again",
    "wait for a quiet lab",
    "/api/v1/alerts",
    "`--prometheus-url`",
    "`LAB_PROMETHEUS_URL`",
    "`--quiet-limit-ms`",
    "`LAB_QUIET_LIMIT_MS`",
    "180000 ms",
    "`startTime`",
    "Only the messages of the run count",
    "`runCount`",
    "`rightRuns`",
    "`runs`",
    "`modelNumbers`",
    "`modelLowest`",
    "`modelHighest`",
    "`mixed`",
    "`allRightScenarios`",
    "scenarios right in each of their runs: <n> of <m>",
    "node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3",
    "a knock at",
    "the time limit is still seen",
    "two and a half to three hours",
  ]) {
    expect(section, text).toContain(text);
  }
  // The known limit of before is stale: the advice of one scenario for each folder is gone.
  expect(section).not.toContain("put one scenario in a folder");
  expect(section).not.toContain("Known limit");

  const row = read("docs/architecture.md").split("\n").find((line) => line.startsWith("| oneknock lab |")) ?? "";
  for (const text of [
    "#181",
    "`--runs`",
    "`LAB_RUNS`",
    "/api/v1/alerts",
    "`activeAlerts`",
    "`LAB_QUIET_LIMIT_MS`",
    "180000 ms",
    "`startTime`",
    "margin of 1000 ms",
    "`modelNumberOf`",
    "`runCount`",
    "`rightRuns`",
    "`modelNumbers`",
    "`modelLowest`",
    "`modelHighest`",
    "`mixed`",
    "`allRightScenarios`",
    "780000 ms",
  ]) {
    expect(row, text).toContain(text);
  }
  expect(row).not.toContain("Known limit");

  const product = read("docs/product.md");
  for (const text of ["set number of times", "`--runs`", "the lowest and the highest number of the model", "right in each of their runs"]) {
    expect(product, text).toContain(text);
  }
});

// intents/work-item-183.md, check 5
test("the documents say that a run waits until Prometheus has seen the lab service up after its restart", () => {
  const readme = read("README.md");
  const section = (readme.split("### Run the lab scenarios")[1]?.split("\n## ")[0] ?? "").replace(/\s+/g, " ");
  for (const text of [
    "The wait for the lab service after its restart (#183)",
    "every 5 seconds",
    "before Prometheus has seen the restart",
    "`TargetDown` then starts in the run",
    '`up{job="lab-service"}[1m]`',
    "`/api/v1/query`",
    "evaluated after that sample",
    "`/api/v1/rules`",
    "A sample with the value 0, or one from before the restart, does not end the wait",
    "`--quiet-limit-ms` or `LAB_QUIET_LIMIT_MS`, counted on its own",
    "exit code 1",
    "no result file",
    "an alert that the restart raises starts before the start of the run and does not count for the run",
  ]) {
    expect(section, text).toContain(text);
  }

  const row = read("docs/architecture.md").split("\n").find((line) => line.startsWith("| oneknock lab |")) ?? "";
  for (const text of [
    "#183",
    "every 5 seconds",
    "`TargetDown`",
    "`serviceUp`",
    "`lastRuleEvaluation`",
    '`up{job="lab-service"}[1m]`',
    "`lastEvaluation`",
    "no margin",
    "`LAB_QUIET_LIMIT_MS`, counted on its own",
    "An alert that the restart raises so starts before the start of the run",
  ]) {
    expect(row, text).toContain(text);
  }

  const product = read("docs/product.md");
  expect(product).toContain(
    "Before each run the command waits until Prometheus has seen the lab service up again after its restart and has evaluated the alert rules after it, because its sample of before becomes stale, and then until no alert fires",
  );
});

// intents/work-item-186.md, check 5
test("the documents say that each short fault ends before its alert can fire", () => {
  const values = (name: string) => JSON.parse(read(`lab/scenarios/${name}.json`)) as { intervalMs: number; stopAfterMs: number };
  const failures = values("short-chaos-failures");
  const latency = values("short-chaos-latency");

  const readme = read("README.md");
  const section = (readme.split("### Run the lab scenarios")[1]?.split("\n## ")[0] ?? "").replace(/\s+/g, " ");
  for (const text of [
    "`intervalMs` (#186)",
    "Each short fault ends before its alert can fire (#186)",
    `\`intervalMs\` ${failures.intervalMs}, \`stopAfterMs\` ${failures.stopAfterMs}`,
    `\`intervalMs\` ${latency.intervalMs}, \`stopAfterMs\` ${latency.stopAfterMs}`,
    "two bursts of 10 answers 503",
    "two bursts of one answer of 3 seconds",
    "every 5 seconds",
    "`rate()` needs two samples",
    "the pause of 6500 ms",
    "come after `end`",
    "`group_wait`",
    "`faultEndedAt`",
    "`alertStartTimes`",
    "each time of `alertStartTimes` must be later than `faultEndedAt`",
  ]) {
    expect(section, text).toContain(text);
  }
  // The values of before are gone.
  expect(section).not.toContain("`stopAfterMs` 15000");
  expect(section).not.toContain("`stopAfterMs` 5000");

  const row = read("docs/architecture.md").split("\n").find((line) => line.startsWith("| oneknock lab |")) ?? "";
  for (const text of [
    "#186",
    "Each short fault ends before its alert can fire (#186)",
    "`intervalMs`",
    "`intervalMs` 6500 and `stopAfterMs` 6501",
    "two bursts",
    "Prometheus scrapes every 5 seconds",
    "two samples for `rate()`",
    "the alert can fire only after `end`",
    "`faultEndedAt`",
    "`alertStartTimes`",
    "a method `now`",
  ]) {
    expect(row, text).toContain(text);
  }
  expect(row).not.toContain("for 15000 ms of `GET /products/1`");

  expect(read("docs/product.md")).toContain("each short fault ends before its alert can fire");
});

// intents/work-item-188.md: the part of the README with the result of the lab run of 2026-12-17.
const resultPart = (): string =>
  (read("README.md").split("### The result of the lab run of 2026-12-17\n")[1]?.split("\n## ")[0] ?? "").replace(/\s+/g, " ");

// intents/work-item-188.md, check 1
test("the README publishes the counts of the lab run of 2026-12-17 and says that the limit of zero does not hold for false positives", () => {
  const readme = read("README.md");
  const start = readme.split("## Start the lab")[1]?.split("\n## ")[0] ?? "";
  // The part is inside "Start the lab", right after "Run the lab scenarios".
  const headings = start.split("\n").filter((line) => line.startsWith("### "));
  expect(headings.indexOf("### The result of the lab run of 2026-12-17")).toBe(
    headings.indexOf("### Run the lab scenarios") + 1,
  );
  const part = resultPart();
  for (const text of [
    "2026-12-17",
    "commit `1bebeed` of `main`",
    "Six scenarios, 3 runs each, 18 runs",
    "each scenario started in a clean lab",
    "Claude Code with the model `claude-opus-5-5`",
    "`claude-haiku-5-5`, thinking off, threshold 0.5",
    "faultline 0.2.0",
    "9 runs have the known answer \"a person is needed\" (`person`) and 9 have \"no person is needed\" (`no-person`)",
    "False negatives: 0.",
    "False positives: 1.",
    "Right runs: 17 of 18.",
    "Scenarios right in each of their 3 runs: 5 of 6.",
    "The limit of zero holds for false negatives and does not hold for false positives: one knock in 18 runs did not need a person.",
    "So by the measure of `docs/product.md` the first version is not done",
  ]) {
    expect(part, text).toContain(text);
  }
});

// intents/work-item-188.md, check 2
test("the README result of the lab run has one row for each scenario with its action and the numbers of the model", () => {
  const part = read("README.md").split("### The result of the lab run of 2026-12-17\n")[1]?.split("\n## ")[0] ?? "";
  const rows = part.split("\n").filter((line) => line.startsWith("| `"));
  const names = readdirSync(join(root, "lab", "scenarios"))
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.replace(/\.json$/, ""));
  expect(names).toHaveLength(6);
  expect(rows).toHaveLength(names.length);
  const row = (name: string): string => rows.find((line) => line.startsWith(`| \`${name}\``)) ?? "";
  for (const name of names) {
    const answer = (JSON.parse(read(`lab/scenarios/${name}.json`)) as { answer: string }).answer;
    expect(row(name), name).toContain(`| \`${answer}\` |`);
  }
  expect(row("d1")).toContain("knock in 3 of 3 | the model | 0.97, 0.97, 0.95 |");
  expect(row("d2")).toContain("knock in 3 of 3 | the model | 0.97, 0.96, 0.97 |");
  expect(row("downtime")).toContain("knock in 3 of 3 | the rule \"an urgent event gets a knock\" | none: no model |");
  expect(row("healthy")).toContain("no alert and no message in 3 of 3 | no message |");
  expect(row("short-chaos-failures")).toContain("quiet message in 3 of 3");
  expect(row("short-chaos-failures")).toContain("the agent reported that the fault had stopped | the model | 0.10, 0.12, 0.05 |");
  const latency = row("short-chaos-latency");
  for (const text of ["right in 2 of 3", "Run 1: no alert fired, no message", "Run 2: knock", "Run 3: quiet message", "run 2: 0.60; run 3: 0.35"]) {
    expect(latency, text).toContain(text);
  }
});

// intents/work-item-188.md, check 3
test("the README result of the lab run names the wrong run with its cause and the three limits of the run", () => {
  const part = resultPart();
  for (const text of [
    "The wrong run is `short-chaos-latency`, run 2.",
    "The agent saw that chaos mode was off.",
    "Its report was not sure: the cause has probably stopped, but no product request came after it to show that answers are fast again.",
    "a person is needed when the result is unclear or only guesses",
    "The model gave 0.60, above the threshold 0.5, and oneknock knocked.",
    "the model gave 0.35",
    "the number of the model lies near the threshold, and the action can differ from run to run",
    "1. In run 1 of `short-chaos-latency` no alert fired, so the run is right but did not test the judgement.",
    "near the limit of 1 second of the alert rule",
    "2. In run 2 and run 3 of both short faults, the alert started 2 to 4 seconds before the fault ended, because the measurement existed from run 1.",
    "the agent still read the lab after the fault was off",
    "3. In `short-chaos-latency`, the restart of the lab service between run 2 and run 3 raised `TargetDown`, and oneknock knocked by the urgent rule.",
    "the counts above do not hold it",
  ]) {
    expect(part, text).toContain(text);
  }
});

// intents/work-item-188.md, check 4
test("the README result of the lab run says how to repeat it, the earlier runs and where the evidence is", () => {
  const part = resultPart();
  for (const text of [
    "node lab/agent.ts",
    "node lab/scenarios.ts lab/scenarios <result file> --agent claude-code --wait-ms 780000 --runs 3",
    "check out the commit `1bebeed`",
    "The numbers of the model can differ from one run to the next",
    "2026-12-16, commit `ffe6f7b`: 15 of 18 right, 3 false positives, 0 false negatives.",
    "(corrected by #183), one from the model on a short slowness",
    "2026-12-16, commit `bb8a63e`: 15 of 18 right, 3 false positives, 0 false negatives.",
    "the agent read the lab while the short fault was still on (corrected by #186)",
    "stays with a person and is not in the repository",
  ]) {
    expect(part, text).toContain(text);
  }
});

// intents/work-item-188.md, check 5
test("the documents no longer say that the result of the lab comes later and keep the limit of zero", () => {
  for (const name of ["README.md", "docs/product.md", "docs/architecture.md"]) {
    expect(read(name).replace(/\s+/g, " "), name).not.toContain("The published result of the first version comes later");
  }
  const readme = read("README.md");
  const opening = (readme.split("\n## ")[0] ?? "").replace(/\s+/g, " ");
  expect(opening).toContain("0 false negatives and 1 false positive in 18 runs");
  expect(opening).toContain("\"The result of the lab run of 2026-12-17\"");
  const scenarios = (readme.split("### Run the lab scenarios")[1]?.split("\n### ")[0] ?? "").replace(/\s+/g, " ");
  expect(scenarios).toContain("\"The result of the lab run of 2026-12-17\"");
  expect(readme).toContain("\nThe first version is in progress.\n");
  const product = read("docs/product.md").replace(/\s+/g, " ");
  expect(product).toContain("the limit for each error is zero");
  expect(product).toContain("It is done when oneknock runs every lab scenario from alert to action, the count of each error is zero");
});
