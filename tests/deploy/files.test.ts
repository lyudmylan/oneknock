// The files of the installation: the image, the compose file and the example of the env file.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (name: string): string => readFileSync(join(root, name), "utf8");

// intents/work-item-112.md, check 1
test("the image names its version of Node and installs no package for development", () => {
  const file = read("Dockerfile");
  const from = /^FROM node:(\d+)\.(\d+)\.(\d+)(-[a-z0-9]+)?$/m.exec(file);
  expect(from).not.toBeNull();
  expect(Number(from?.[1])).toBeGreaterThanOrEqual(24);
  expect(file).toContain("COPY package.json pnpm-lock.yaml");
  expect(file).toContain("pnpm install --frozen-lockfile --prod");
  expect(file).toMatch(/CMD \["node", "src\/main\.ts"\]/);
  const ignored = read(".dockerignore").split("\n");
  for (const name of ["node_modules", ".git", ".env"]) {
    expect(ignored).toContain(name);
  }
});

// intents/work-item-112.md, check 2
test("the compose file holds oneknock and PostgreSQL with their versions and a volume", () => {
  const file = read("compose.yaml");
  expect(file).toMatch(/^ {2}oneknock:$/m);
  expect(file).toMatch(/^ {2}postgres:$/m);
  expect(file).toMatch(/^ {4}build: \.$/m);
  const image = /^ {4}image: (\S+)$/m.exec(file)?.[1];
  expect(image).toMatch(/^postgres:\d+/);
  expect(file).not.toContain(":latest");
  expect(file).toMatch(/^ {2}postgres-data:$/m);
  expect(file).toContain("postgres-data:/var/lib/postgresql/data");
  expect(file).toMatch(/healthcheck:[\s\S]*pg_isready/);
  expect(file).toMatch(/depends_on:\s+postgres:\s+condition: service_healthy/);
  expect(file).toMatch(/^ {4}env_file: /m);
  // The port of PostgreSQL is not published, and the port of oneknock stays on the loopback address.
  expect(file).not.toContain("5432:");
  expect(file).toContain('"127.0.0.1:${ONEKNOCK_PORT:-8080}:8080"');
  expect(file).toContain("ONEKNOCK_HOST: 0.0.0.0");
  expect(file).toContain("oneknock-data:/data");
});

// intents/work-item-112.md, check 3
test("the example of the env file holds every setting and no secret", () => {
  const file = read(".env.example");
  const compose = read("compose.yaml");
  const names = ["ONEKNOCK_TOKENS", "ONEKNOCK_RECORD_FILE", "ONEKNOCK_PORT", "POSTGRES_USER", "POSTGRES_DB", "POSTGRES_PASSWORD"];
  for (const name of names) {
    expect(file).toMatch(new RegExp(`^${name}=`, "m"));
    // Each setting has a comment on the line before it.
    expect(file).toMatch(new RegExp(`^#.*\\n${name}=`, "m"));
  }
  // Each variable that the compose file reads is in the example.
  for (const found of compose.matchAll(/\$\{(POSTGRES_\w+|ONEKNOCK_\w+)/g)) {
    const name = found[1] as string;
    if (name === "ONEKNOCK_ENV_FILE") {
      continue;
    }
    expect(file).toMatch(new RegExp(`^${name}=`, "m"));
  }
  expect(file).toMatch(/^ONEKNOCK_TOKENS=.*change-me/m);
  expect(file).toMatch(/^POSTGRES_PASSWORD=change-me/m);
  expect(read(".gitignore").split("\n")).toContain(".env");
});

// intents/work-item-112.md, check 9
test("the README and the documents describe the installation", () => {
  const readme = read("README.md");
  expect(readme).toContain("## Install with Docker Compose");
  for (const text of ["docker compose up -d", "postgres-data", "oneknock-data"]) {
    expect(readme).toContain(text);
  }
  const architecture = read("docs/architecture.md");
  for (const text of ["Dockerfile", "compose.yaml", ".env.example", "deploy/check.ts"]) {
    expect(architecture).toContain(text);
  }
  expect(read("docs/product.md")).toContain("Docker Compose");
});
