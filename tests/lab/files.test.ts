// The files of the lab: the compose file, the configuration of Prometheus and Alertmanager, and the example env file.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");

/** The text of one service of the lab compose file, from its name to the next service or the end. */
function service(name: string): string {
  const file = read("lab/compose.yaml");
  const found = new RegExp(`^ {2}${name}:\\n((?: {4}.*\\n|\\s*\\n| {2}#.*\\n)*)`, "m").exec(file);
  expect(found, `the service ${name}`).not.toBeNull();
  return found?.[1] ?? "";
}

// intents/work-item-117.md, check 1
test("the lab file names the five parts with their versions", () => {
  const file = read("lab/compose.yaml");
  // oneknock and PostgreSQL come from the installation file; the three others are in the lab file.
  expect(file).toMatch(/^include:\n\s+- path: \.\.\/compose\.yaml$/m);
  expect(read("compose.yaml")).toMatch(/^ {4}image: postgres:\d+$/m);
  expect(service("lab-service")).toContain(
    "image: ghcr.io/lyudmylan/faultline:0.2.0@sha256:13ef2f3cb3446768610e3d2f517b0621bb8960e13443f9d4a49aabd521c8a58e",
  );
  expect(service("prometheus")).toMatch(/image: prom\/prometheus:v\d+\.\d+\.\d+$/m);
  expect(service("alertmanager")).toMatch(/image: prom\/alertmanager:v\d+\.\d+\.\d+$/m);
  expect(file).not.toMatch(/:latest\b/);
  expect(read("compose.yaml")).toMatch(/^ {4}build: \.$/m);
  const names = [...file.matchAll(/^ {2}([a-z][a-z-]*):$/gm)].map((found) => found[1]);
  expect(names).toEqual(["lab-service", "prometheus", "alertmanager"]);
});

// intents/work-item-117.md, check 2
test("the lab service stays down after a stop and holds no source of requests", () => {
  const text = service("lab-service");
  expect(text).toContain('restart: "no"');
  expect(text).not.toContain("healthcheck");
  // The lab service is the only part with no source of requests next to it: no load tool, no profile, no command.
  const file = read("lab/compose.yaml");
  for (const word of ["curl", "wget", "k6", "locust", "profiles:", "command:"]) {
    expect(file.replace(/^\s*#.*$/gm, "")).not.toContain(word);
  }
  expect(service("prometheus")).toMatch(/lab-service:\s+condition: service_healthy/);
  expect(service("lab-service")).not.toContain("depends_on");
});

// intents/work-item-117.md, check 3
test("the lab file uses the installation and does not copy it", () => {
  const file = read("lab/compose.yaml");
  expect(file).toMatch(/path: \.\.\/compose\.yaml\n\s+project_directory: \.\.$/m);
  for (const text of ["postgres:", "oneknock:\n    build", "POSTGRES_PASSWORD:", "pg_isready", "oneknock-data", "postgres-data"]) {
    expect(file.replace(/^\s*#.*$/gm, "").split("services:")[1]).not.toContain(text);
  }
  expect(file).not.toMatch(/^ {2}postgres:$/m);
  expect(file).not.toMatch(/^ {2}oneknock:$/m);
});

// intents/work-item-117.md, check 4
test("prometheus reads the measurements of the lab service", () => {
  const file = read("lab/prometheus.yml");
  expect(file).toContain("metrics_path: /metrics");
  expect(file).toContain('targets: ["lab-service:8000"]');
  expect(file).toContain('targets: ["alertmanager:9093"]');
  expect(service("prometheus")).toContain("./prometheus.yml:/etc/prometheus/prometheus.yml");
});

// intents/work-item-117.md, check 5
test("alertmanager sends each alert to oneknock and to the agent", () => {
  const file = read("lab/alertmanager.yml");
  const urls = [...file.matchAll(/^ +- (?:url|url_file): (\S+)$/gm)].map((found) => found[1]);
  expect(urls).toEqual(["http://oneknock:8080/events/alertmanager", "/tmp/agent-url"]);
  expect(file).toMatch(/type: Bearer\n\s+credentials_file: \/tmp\/oneknock-token/);
  const text = service("alertmanager");
  // The token and the address of the agent are settings that the start command writes into the two files.
  expect(text).toContain("LAB_ALERT_TOKEN: ${LAB_ALERT_TOKEN:?");
  expect(text).toContain("LAB_AGENT_URL: ${LAB_AGENT_URL:?");
  expect(text).toContain('"$$LAB_ALERT_TOKEN" > /tmp/oneknock-token');
  expect(text).toContain('"$$LAB_AGENT_URL" > /tmp/agent-url');
  // The files hold no real token and no real address.
  const example = read("lab/example.env");
  expect(example).toMatch(/^LAB_ALERT_TOKEN=change-me/m);
  expect(example).toMatch(/^LAB_AGENT_URL=http:\/\/host\.docker\.internal:\d+\//m);
  expect(example).toMatch(/^#.*\nLAB_AGENT_URL=/m);
  for (const name of ["lab/compose.yaml", "lab/alertmanager.yml", "lab/prometheus.yml"]) {
    expect(read(name)).not.toMatch(/(?:Bearer|token)[:= ]+[A-Za-z0-9]{16,}/);
  }
  // Only the file form of the credentials is allowed in the Alertmanager file.
  expect(read("lab/alertmanager.yml")).not.toMatch(/^\s*credentials:/m);
  // Each variable of the lab file is in the example, with a comment on the line before it.
  for (const found of read("lab/compose.yaml").matchAll(/\$\{(LAB_\w+)/g)) {
    expect(example).toMatch(new RegExp(`^#.*\\n${found[1]}=`, "m"));
  }
});

// intents/work-item-117.md, check 6
test("the lab uses the recording channel and no phone", () => {
  const example = read("lab/example.env");
  expect(example).toMatch(/^ONEKNOCK_RECORD_FILE=\/data\/messages\.jsonl$/m);
  for (const name of ["lab/example.env", "lab/compose.yaml"]) {
    const text = read(name).replace(/^\s*#.*$/gm, "");
    expect(text).not.toMatch(/NTFY|BARK|PHONE/i);
  }
});

// intents/work-item-118.md, check 5
test("prometheus of the lab loads the default alert rules", () => {
  expect(read("lab/prometheus.yml")).toMatch(/^rule_files:\n\s+- \/etc\/prometheus\/alert-rules\.yml$/m);
  expect(service("prometheus")).toContain("- ../on-call/alert-rules.yml:/etc/prometheus/alert-rules.yml:ro");
  const check = read("lab/check.ts");
  expect(check).toContain("/api/v1/rules");
  expect(check).toContain("oneknock-defaults");
  expect(read("on-call/alert-rules.yml")).toContain("- name: oneknock-defaults");
});
