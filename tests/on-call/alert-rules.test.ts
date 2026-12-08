// The default alert rules of the on-call use case. intents/work-item-118.md, checks 1, 2, 4 and 7.
// The files are read as text: the repo holds no YAML package, and the rule files keep one fixed layout.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");

type Rule = { alert: string; expr: string; severity: string };

function rules(): Rule[] {
  const text = read("on-call/alert-rules.yml");
  expect(text).toMatch(/^groups:\n {2}- name: \S+\n {4}rules:\n/m);
  return text
    .split(/^ {6}- alert: /m)
    .slice(1)
    .map((block) => {
      const alert = block.split("\n")[0] ?? "";
      const expr = /^ {8}expr: (.+)$/m.exec(block)?.[1] ?? "";
      const severity = /^ {10}severity: (\S+)$/m.exec(block)?.[1] ?? "";
      return { alert, expr, severity };
    });
}

// intents/work-item-118.md, check 1
test("the file of rules holds the four general rules and the rule for a target that cannot be read is critical", () => {
  const found = rules();
  expect(found.map((rule) => rule.alert)).toEqual([
    "ServerErrorShareHigh",
    "UnhandledExceptions",
    "MeanAnswerTimeHigh",
    "TargetDown",
  ]);
  const byName = Object.fromEntries(found.map((rule) => [rule.alert, rule]));
  expect(byName["ServerErrorShareHigh"]?.expr).toContain('http_requests_total{status=~"5.."');
  expect(byName["UnhandledExceptions"]?.expr).toContain("http_exceptions_total");
  expect(byName["MeanAnswerTimeHigh"]?.expr).toContain("http_request_duration_seconds_sum");
  expect(byName["TargetDown"]?.expr).toBe("up == 0");
  expect(byName["TargetDown"]?.severity).toBe("critical");
  for (const rule of found.filter((item) => item.alert !== "TargetDown")) {
    expect(rule.severity, rule.alert).not.toBe("");
    expect(rule.severity, rule.alert).not.toBe("critical");
  }
  // No rule names a row of the lab service.
  const code = read("on-call/alert-rules.yml").replace(/^\s*#.*$/gm, "");
  for (const text of ["product_id", "ZeroDivisionError", "TypeError", "/products", "/orders", "faultline", "chaos"]) {
    expect(code).not.toContain(text);
  }
});

// intents/work-item-118.md, check 2
test("the rules on requests leave out the paths of the reads and of the health check", () => {
  const byName = Object.fromEntries(rules().map((rule) => [rule.alert, rule.expr]));
  const left = 'path!~"/metrics|/health"';
  for (const name of ["ServerErrorShareHigh", "MeanAnswerTimeHigh"]) {
    const expr = byName[name] ?? "";
    const selectors = expr.match(/\w+\{[^}]*\}/g) ?? [];
    expect(selectors.length, name).toBeGreaterThan(0);
    for (const selector of selectors) {
      expect(selector, name).toContain(left);
    }
  }
  // The status rule sums over `path`: chaos mode counts raw paths.
  expect(byName["ServerErrorShareHigh"]).not.toMatch(/\bby\b/);
  const mean = byName["MeanAnswerTimeHigh"] ?? "";
  expect(mean).toContain("http_request_duration_seconds_sum");
  expect(mean).toContain("http_request_duration_seconds_count");
  expect(mean).not.toMatch(/quantile|_bucket/);
});

// intents/work-item-118.md, check 4
test("each rule has a test that fires and a test of the healthy state that does not fire", () => {
  const text = read("on-call/alert-rules.test.yml");
  expect(text).toMatch(/^rule_files:\n {2}- alert-rules\.yml$/m);
  const names = rules().map((rule) => rule.alert);
  const checks = text.split(/^ {6}- eval_time: /m).slice(1);
  for (const name of names) {
    const own = checks.filter((check) => check.includes(`alertname: ${name}\n`));
    expect(
      own.some((check) => /exp_alerts:\n {10}- exp_labels:/.test(check)),
      `${name} fires`,
    ).toBe(true);
    expect(
      own.some((check) => /exp_alerts: \[\]/.test(check)),
      `${name} does not fire`,
    ).toBe(true);
  }
  // The healthy state holds the series of the reads and of the health check, and each rule is tested against it.
  const healthy = text.split(/^ {2}- name: /m).find((block) => block.startsWith("the healthy state")) ?? "";
  expect(healthy).toContain('path="/metrics"');
  expect(healthy).toContain('path="/health"');
  for (const name of names) {
    expect(healthy).toMatch(new RegExp(`alertname: ${name}\\n\\s+exp_alerts: \\[\\]`));
  }
  // The cases of the defects: D1, D2, chaos mode, a slow answer, full downtime.
  for (const word of ["D1", "D2", "chaos mode", "slow answer", "full downtime"]) {
    expect(text).toContain(word);
  }
});

// intents/work-item-118.md, check 7
test("the documents say when the default rules work and which faults they do not cover", () => {
  for (const name of ["README.md", "docs/architecture.md", "docs/product.md"]) {
    const text = read(name);
    expect(text, name).toContain("on-call/alert-rules.yml");
    expect(text, name).toMatch(/work only where the services of a team report measurements under the names that the rules use/);
    for (const metric of ["http_requests_total", "http_exceptions_total", "http_request_duration_seconds_sum", "`up`"]) {
      expect(text, `${name}: ${metric}`).toContain(metric);
    }
    expect(text, name).toContain("rule_files");
    expect(text, name).toMatch(/CPU burn, a hang and held memory/);
    expect(text, name).toContain("#21");
  }
});

// intents/work-item-122.md, check 13
test("no rule has a for clause and the documents state the choice", () => {
  const text = read("on-call/alert-rules.yml");
  const code = text.replace(/^\s*#.*$/gm, "");
  expect(code).not.toMatch(/^\s*for:/m);
  expect(text).toMatch(/^# No rule has a clause `for`/m);
  const row = read("docs/architecture.md").split("\n").find((line) => line.startsWith("| Use case |")) ?? "";
  expect(row).toContain("Choice: no rule has a clause `for`, so one evaluation that holds fires the alert.");
  expect(row).toMatch(/Reason: an event reaches oneknock at the first evaluation/);
});
