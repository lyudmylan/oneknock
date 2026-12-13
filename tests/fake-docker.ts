// A fake `docker` for the tests of the removal of a container with its volume (intents/work-item-169.md). It is
// a small program in a temporary folder, put first in `PATH`, that writes each call with its arguments to a file
// and answers as the test asks: a container that starts, a `docker port` that fails, or a `docker run` that fails.

import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

/** How the fake answers: `start` starts a container, `no-port` fails `docker port`, `run-fails` fails `docker run`. */
export type FakeDockerMode = "start" | "no-port" | "run-fails";

export interface FakeDocker {
  /** The calls so far, each as its list of arguments. */
  calls(): Promise<string[][]>;
  /** Takes the fake out of `PATH` and removes its folder. */
  remove(): Promise<void>;
}

// Each argument on its own line, and an empty line after each call. The names and options of the code under test
// hold no line break.
const script = `#!/bin/sh
for argument in "$@"; do printf '%s\\n' "$argument" >> "$FAKE_DOCKER_LOG"; done
printf '\\n' >> "$FAKE_DOCKER_LOG"
case "$1" in
  run)
    if [ "$FAKE_DOCKER_MODE" = "run-fails" ]; then
      echo "Error response from daemon: the port cannot be published" >&2
      exit 125
    fi
    echo "0123456789abcdef"
    ;;
  port)
    if [ "$FAKE_DOCKER_MODE" = "no-port" ]; then
      echo "Error: no public port '5432/tcp' published" >&2
      exit 1
    fi
    echo "127.0.0.1:$FAKE_DOCKER_PORT"
    ;;
esac
exit 0
`;

/**
 * Puts a fake `docker` first in `PATH`. With the mode `start`, `docker port` gives `port`, the port of a real
 * PostgreSQL that the test started, so the code under test finds a server that answers.
 */
export async function installFakeDocker(mode: FakeDockerMode, port = 0): Promise<FakeDocker> {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-fake-docker-"));
  const log = join(folder, "calls");
  await writeFile(log, "");
  await writeFile(join(folder, "docker"), script);
  await chmod(join(folder, "docker"), 0o755);
  const saved = {
    PATH: process.env["PATH"],
    FAKE_DOCKER_LOG: process.env["FAKE_DOCKER_LOG"],
    FAKE_DOCKER_MODE: process.env["FAKE_DOCKER_MODE"],
    FAKE_DOCKER_PORT: process.env["FAKE_DOCKER_PORT"],
  };
  process.env["PATH"] = `${folder}${delimiter}${saved.PATH ?? ""}`;
  process.env["FAKE_DOCKER_LOG"] = log;
  process.env["FAKE_DOCKER_MODE"] = mode;
  process.env["FAKE_DOCKER_PORT"] = String(port);
  return {
    async calls(): Promise<string[][]> {
      const text = await readFile(log, "utf8");
      return text
        .split("\n\n")
        .filter((call) => call !== "")
        .map((call) => call.split("\n").filter((argument) => argument !== ""));
    },
    async remove(): Promise<void> {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await rm(folder, { recursive: true, force: true });
    },
  };
}

/** The name of the container in the call `docker run`, after `--name`. */
export function containerName(calls: string[][]): string | undefined {
  const runCall = calls.find((call) => call[0] === "run");
  if (runCall === undefined) return undefined;
  return runCall[runCall.indexOf("--name") + 1];
}
