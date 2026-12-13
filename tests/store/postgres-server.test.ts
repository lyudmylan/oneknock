// The PostgreSQL of the tests with Docker removes its container with its volume: intents/work-item-169.md,
// checks 1, 2 and 5. A fake `docker` writes the calls; a server from the binaries plays the container.
import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";

import { containerName, installFakeDocker, type FakeDockerMode } from "../fake-docker.ts";
import { startTestPostgres, startWithDocker, type TestPostgres } from "./postgres-server.ts";

let server: TestPostgres;
let port: number;
// The calls of the fake `docker` in each test of this file, for check 5.
const allRuns: string[][][] = [];

beforeAll(async () => {
  // The real server starts before the fake `docker` is in PATH.
  server = await startTestPostgres();
  const url = new URL(await server.newDatabase());
  port = Number(url.port);
  // The code under test connects as `postgres`, the user of the image; the server trusts each password.
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  try {
    await admin.query("CREATE ROLE postgres SUPERUSER LOGIN");
  } finally {
    await admin.end();
  }
});

afterAll(async () => {
  await server.stop();
});

async function withFakeDocker(mode: FakeDockerMode, body: () => Promise<void>): Promise<string[][]> {
  const docker = await installFakeDocker(mode, port);
  try {
    await body();
    const calls = await docker.calls();
    allRuns.push(calls);
    return calls;
  } finally {
    await docker.remove();
  }
}

test("the container of the tests is removed with its volume when the tests stop it", async () => {
  const calls = await withFakeDocker("start", async () => {
    // The start returns once the server answers on the port that the fake gives.
    const started = await startWithDocker();
    await started.stop();
  });
  const name = containerName(calls);
  expect(name).toMatch(/^oneknock-test-/);
  expect(calls.filter((call) => call[0] === "rm")).toEqual([["rm", "-f", "--volumes", name]]);
});

test("the container of the tests is removed with its volume when the start of PostgreSQL fails", async () => {
  for (const [mode, message] of [
    ["no-port", /no public port/],
    ["run-fails", /the port cannot be published/],
  ] as const) {
    const calls = await withFakeDocker(mode, async () => {
      await expect(startWithDocker()).rejects.toThrow(message);
    });
    const name = containerName(calls);
    expect(name).toMatch(/^oneknock-test-/);
    expect(calls.filter((call) => call[0] === "rm")).toEqual([["rm", "-f", "--volumes", name]]);
    // The removal is the last call.
    expect(calls.at(-1)).toEqual(["rm", "-f", "--volumes", name]);
  }
});

test("the tests remove only the container that they started", () => {
  // The runs of the two tests above: a stop and two failed starts.
  expect(allRuns).toHaveLength(3);
  for (const calls of allRuns) {
    const name = containerName(calls);
    for (const call of calls) {
      expect(["volume", "system", "container", "image", "network"]).not.toContain(call[0]);
      if (call[0] === "rm") {
        expect(call.filter((argument) => !argument.startsWith("-"))).toEqual(["rm", name]);
        expect(call.some((argument) => argument.startsWith("--filter"))).toBe(false);
      }
    }
  }
});
