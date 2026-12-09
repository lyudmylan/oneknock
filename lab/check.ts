// The check of the lab: `node lab/check.ts`. It starts the five parts of the lab with the lab configuration and no
// agent (the address of the agent points to nothing), with a placeholder model key and no real one, reads that
// each part is ready, reads that Alertmanager reaches oneknock, and removes everything, also after a failure. It
// needs Docker, and it calls no model.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const project = `oneknock-lab-check-${randomBytes(4).toString("hex")}`;
const token = `check-${randomBytes(16).toString("hex")}`;
const password = randomBytes(16).toString("hex");
const folder = mkdtempSync(join(tmpdir(), "oneknock-lab-check-"));
const envFile = join(folder, "env");

function compose(args: string[], allowFailure = false): string {
  const result = spawnSync(
    "docker",
    [
      "compose",
      "--project-name",
      project,
      "--env-file",
      envFile,
      "--file",
      join(root, "lab", "compose.yaml"),
      ...args,
    ],
    { cwd: root, encoding: "utf8", env: { ...process.env, ONEKNOCK_ENV_FILE: envFile } },
  );
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`docker compose ${args.join(" ")} failed: ${result.stderr || result.error?.message || ""}`);
  }
  return result.stdout;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs the test until it gives a value that is not `undefined`; after the limit it throws the reason. */
async function until<T>(reason: string, test: () => Promise<T | undefined>, limitMs = 90_000): Promise<T> {
  const limit = Date.now() + limitMs;
  for (;;) {
    try {
      const value = await test();
      if (value !== undefined) {
        return value;
      }
    } catch {
      // Not reachable yet: the part is still starting.
    }
    if (Date.now() > limit) {
      throw new Error(`not ready in time: ${reason}`);
    }
    await pause(500);
  }
}

async function status(url: string): Promise<number> {
  return (await fetch(url)).status;
}

/** The health that Docker reports for each service of the project. */
function healths(): Record<string, string> {
  const text = compose(["ps", "--all", "--format", "json"]);
  const found: Record<string, string> = {};
  type Row = { Service: string; Health?: string; State: string };
  // Newer Compose releases print one object for each line, older ones print one array.
  const rows: Row[] = text.trim().startsWith("[")
    ? (JSON.parse(text) as Row[])
    : text
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line) as Row);
  for (const row of rows) {
    found[row.Service] = row.Health && row.Health !== "" ? row.Health : row.State;
  }
  return found;
}

/** The number of messages in the record file of the recording channel, which lives in the volume of oneknock. */
function messages(): number {
  const text = compose(["exec", "-T", "oneknock", "cat", "/data/messages.jsonl"], true);
  return text.split("\n").filter((line) => line.trim() !== "").length;
}

async function main(): Promise<void> {
  const ports = { oneknock: await freePort(), service: await freePort(), prometheus: await freePort(), alertmanager: await freePort() };
  writeFileSync(
    envFile,
    [
      `ONEKNOCK_ENV_FILE=${envFile}`,
      `ONEKNOCK_TOKENS=${token}`,
      `LAB_ALERT_TOKEN=${token}`,
      // No agent runs: the address points to nothing, and Alertmanager must still reach oneknock.
      "LAB_AGENT_URL=http://127.0.0.1:9/alerts",
      "ONEKNOCK_RECORD_FILE=/data/messages.jsonl",
      // The lab configuration, with its Claude model. The key is a placeholder and no real key: oneknock checks only
      // that a key is set at its start, and the check sends an alert and no result, so no model is called.
      "ONEKNOCK_CONFIG_FILE=/etc/oneknock/configuration.json",
      "ONEKNOCK_CLAUDE_API_KEY=placeholder-of-the-lab-check-no-real-key",
      `ONEKNOCK_PORT=${ports.oneknock}`,
      `LAB_SERVICE_PORT=${ports.service}`,
      `LAB_PROMETHEUS_PORT=${ports.prometheus}`,
      `LAB_ALERTMANAGER_PORT=${ports.alertmanager}`,
      "POSTGRES_USER=oneknock",
      "POSTGRES_DB=oneknock",
      `POSTGRES_PASSWORD=${password}`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
  compose(["up", "-d", "--build", "--wait"]);

  // Each part is ready.
  const services = Object.keys(healths());
  for (const name of ["oneknock", "postgres", "lab-service", "prometheus", "alertmanager"]) {
    if (!services.includes(name)) {
      throw new Error(`the lab has no part ${name}`);
    }
  }
  await until("postgres is healthy", async () => (healths()["postgres"] === "healthy" ? true : undefined));
  await until("the lab service is healthy", async () => (healths()["lab-service"] === "healthy" ? true : undefined));
  await until("GET /health of the lab service gives 200", async () =>
    (await status(`http://127.0.0.1:${ports.service}/health`)) === 200 ? true : undefined,
  );
  // oneknock has no ready address: a call with no token that gets the answer 401 shows that it listens.
  await until("oneknock answers", async () =>
    (await status(`http://127.0.0.1:${ports.oneknock}/events`)) === 401 ? true : undefined,
  );
  await until("Prometheus is ready", async () =>
    (await status(`http://127.0.0.1:${ports.prometheus}/-/ready`)) === 200 ? true : undefined,
  );
  await until("Alertmanager is ready", async () =>
    (await status(`http://127.0.0.1:${ports.alertmanager}/-/ready`)) === 200 ? true : undefined,
  );
  await until("Prometheus has the lab service as an active target", async () => {
    const answer = await fetch(`http://127.0.0.1:${ports.prometheus}/api/v1/targets`);
    const body = (await answer.json()) as { data: { activeTargets: { scrapeUrl: string; health: string }[] } };
    return body.data.activeTargets.some((target) => target.scrapeUrl === "http://lab-service:8000/metrics")
      ? true
      : undefined;
  });

  // Prometheus has loaded the default alert rules: the rules API lists the group of the file.
  await until("Prometheus has loaded the group oneknock-defaults", async () => {
    const answer = await fetch(`http://127.0.0.1:${ports.prometheus}/api/v1/rules`);
    const body = (await answer.json()) as { data: { groups: { name: string; rules: unknown[] }[] } };
    return body.data.groups.some((group) => group.name === "oneknock-defaults" && group.rules.length === 4)
      ? true
      : undefined;
  });

  // Alertmanager reaches oneknock: an urgent alert sent to Alertmanager gives one message in the record of oneknock.
  const alert = [
    {
      labels: { alertname: `LabCheck${randomBytes(4).toString("hex")}`, severity: "critical" },
      annotations: { summary: "the check of the lab" },
    },
  ];
  const sent = await fetch(`http://127.0.0.1:${ports.alertmanager}/api/v2/alerts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(alert),
  });
  if (sent.status !== 200) {
    throw new Error(`Alertmanager did not accept the alert: the answer was ${sent.status}`);
  }
  await until("Alertmanager reaches oneknock: the record holds no message", async () =>
    messages() >= 1 ? true : undefined,
  );
  console.log("the five parts of the lab start with the lab configuration and no agent, each is ready, and Alertmanager reaches oneknock");
}

let code = 0;
try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  code = 1;
} finally {
  try {
    compose(["down", "-v", "--remove-orphans"], true);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
process.exit(code);
