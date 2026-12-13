// A real PostgreSQL for the tests. It starts a server from the binaries on the machine (`initdb` and `pg_ctl`,
// in a temporary folder, on a free port), or a container with Docker when the binaries are not there. When it
// can start none, it fails with the reason: a test never skips for want of a database.

import { execFile, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

import pg from "pg";

const run = promisify(execFile);

export interface TestPostgres {
  /** The address of a new, empty database on the server. */
  newDatabase(): Promise<string>;
  /** Stops the server and removes its folder or its container. */
  stop(): Promise<void>;
}

function findBinaries(): string | undefined {
  const candidates = (process.env["PATH"] ?? "").split(delimiter).filter((folder) => folder !== "");
  const roots = ["/usr/lib/postgresql", "/usr/local/pgsql", "/opt/homebrew/opt/postgresql@16"];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    candidates.push(join(root, "bin"));
    for (const version of readdirSync(root).sort().reverse()) candidates.push(join(root, version, "bin"));
  }
  return candidates.find((folder) => existsSync(join(folder, "initdb")) && existsSync(join(folder, "pg_ctl")));
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

function withDatabases(baseUrl: string, stop: () => Promise<void>): TestPostgres {
  let count = 0;
  return {
    async newDatabase(): Promise<string> {
      const name = `test_${process.pid}_${count++}`;
      const admin = new pg.Client({ connectionString: baseUrl });
      await admin.connect();
      try {
        await admin.query(`CREATE DATABASE ${name}`);
      } finally {
        await admin.end();
      }
      const url = new URL(baseUrl);
      url.pathname = `/${name}`;
      return url.toString();
    },
    stop,
  };
}

async function startWithBinaries(bin: string): Promise<TestPostgres> {
  const folder = await mkdtemp(join(tmpdir(), "oneknock-pg-"));
  const data = join(folder, "data");
  const port = await freePort();
  try {
    await run(join(bin, "initdb"), ["-D", data, "-U", "oneknock", "-A", "trust", "-E", "UTF8"]);
    await run(join(bin, "pg_ctl"), [
      "-D", data, "-w", "-l", join(folder, "log"),
      "-o", `-p ${port} -c unix_socket_directories= -c listen_addresses=127.0.0.1 -c fsync=off -c max_connections=200`,
      "start",
    ]);
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
  return withDatabases(`postgres://oneknock@127.0.0.1:${port}/postgres`, async () => {
    try {
      await run(join(bin, "pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
}

/**
 * Starts PostgreSQL in a container with Docker. The image makes a volume without a name for its data, so each
 * removal of the container, at `stop()` and after a failed start (also a failed `docker run`, which can leave a
 * container), names the container of this run and takes its volume with it (`--volumes`). Nothing else is removed.
 */
export async function startWithDocker(): Promise<TestPostgres> {
  const name = `oneknock-test-${process.pid}-${Date.now()}`;
  const password = Math.random().toString(36).slice(2);
  const remove = async (): Promise<void> => {
    await run("docker", ["rm", "-f", "--volumes", name]).catch(() => {});
  };
  try {
    await run("docker", [
      "run", "-d", "--rm", "--name", name, "-e", `POSTGRES_PASSWORD=${password}`, "-p", "127.0.0.1::5432",
      "postgres:16", "-c", "fsync=off", "-c", "max_connections=200",
    ]);
    const port = /:(\d+)\s*$/m.exec((await run("docker", ["port", name, "5432/tcp"])).stdout)?.[1];
    if (port === undefined) throw new Error("no port for the container");
    const url = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
    for (let tries = 0; ; tries++) {
      const client = new pg.Client({ connectionString: url });
      try {
        await client.connect();
        await client.end();
        break;
      } catch (error) {
        await client.end().catch(() => {});
        if (tries >= 60) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    return withDatabases(url, remove);
  } catch (error) {
    await remove();
    throw error;
  }
}

/** Starts a PostgreSQL for the tests, or throws an error that says why none could start. */
export async function startTestPostgres(): Promise<TestPostgres> {
  const bin = findBinaries();
  const reasons: string[] = [];
  if (bin !== undefined) {
    try {
      return await startWithBinaries(bin);
    } catch (error) {
      reasons.push(`binaries in ${bin}: ${error instanceof Error ? error.message : String(error)}`);
    }
  } else {
    reasons.push("no initdb and pg_ctl on the machine");
  }
  if (spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0) {
    try {
      return await startWithDocker();
    } catch (error) {
      reasons.push(`docker: ${error instanceof Error ? error.message : String(error)}`);
    }
  } else {
    reasons.push("no Docker that answers");
  }
  throw new Error(`the tests of the store need a real PostgreSQL and none could start: ${reasons.join("; ")}`);
}
