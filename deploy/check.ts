// The check of the installation: `node deploy/check.ts`. It starts oneknock and PostgreSQL with the compose file,
// sends one event with a token, reads that it was accepted, shows that the open event survives a stop and a start,
// and removes everything, also after a failure. It needs Docker.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const project = `oneknock-check-${randomBytes(4).toString("hex")}`;
const token = `check-${randomBytes(16).toString("hex")}`;
const password = randomBytes(16).toString("hex");
const folder = mkdtempSync(join(tmpdir(), "oneknock-check-"));
const envFile = join(folder, "env");

function compose(args: string[], allowFailure = false): string {
  const result = spawnSync(
    "docker",
    ["compose", "--project-name", project, "--env-file", envFile, "--file", join(root, "compose.yaml"), ...args],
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

async function send(port: number, body: unknown): Promise<number> {
  const response = await fetch(`http://127.0.0.1:${port}/events`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return response.status;
}

/** Sends the event until oneknock answers: `--wait` ends when the container runs, not when the port listens. */
async function sendWhenReady(port: number, body: unknown): Promise<number> {
  const limit = Date.now() + 60_000;
  for (;;) {
    try {
      return await send(port, body);
    } catch (error) {
      if (Date.now() > limit) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

/** The number of messages in the record file of the recording channel, which lives in the volume of oneknock. */
function messages(): number {
  const text = compose(["exec", "-T", "oneknock", "cat", "/data/messages.jsonl"], true);
  return text.split("\n").filter((line) => line.trim() !== "").length;
}

async function main(): Promise<void> {
  const port = await freePort();
  writeFileSync(
    envFile,
    [
      `ONEKNOCK_TOKENS=${token}`,
      "ONEKNOCK_RECORD_FILE=/data/messages.jsonl",
      `ONEKNOCK_PORT=${port}`,
      "POSTGRES_USER=oneknock",
      "POSTGRES_DB=oneknock",
      `POSTGRES_PASSWORD=${password}`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
  const event = { state: "open", identity: "check-event-1", startTime: "2026-11-20T08:00:00Z", urgent: true };
  compose(["up", "-d", "--build", "--wait"]);
  const first = await sendWhenReady(port, event);
  if (first !== 200) {
    throw new Error(`the event was not accepted: the answer was ${first}`);
  }
  if (messages() !== 1) {
    throw new Error("the event gave no message");
  }
  compose(["stop"]);
  compose(["start"]);
  compose(["up", "-d", "--wait"]);
  const second = await sendWhenReady(port, event);
  if (second !== 200) {
    throw new Error(`the repeat of the event was not accepted: the answer was ${second}`);
  }
  if (messages() !== 1) {
    throw new Error("the open event did not survive the stop and the start: the repeat gave a second message");
  }
  console.log("oneknock installs, accepts an event, and keeps its open event over a stop and a start");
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
