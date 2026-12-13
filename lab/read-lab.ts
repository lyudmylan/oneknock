// The reader of the lab: `node lab/read-lab.ts <base> <path>`. It is the one command that a run of the agent of the
// lab may use (see `lab/agent.ts`). It sends one GET to `<base><path>` and prints the status and the start of the
// body. It writes no file and sends no other method. The base must be `http://127.0.0.1:<port>`; the allowed tools of
// the run fix the base to the lab service and to Prometheus.

import { resolve } from "node:path";

/** The most characters of a body that the reader prints. */
export const BODY_LIMIT = 20_000;
const TIME_LIMIT_MS = 10_000;

/** Checks the arguments: gives the address to read, or the reason of a refusal. */
export function readAddress(args: string[]): { url: string } | { reason: string } {
  if (args.length !== 2) {
    return { reason: "usage: node lab/read-lab.ts http://127.0.0.1:<port> /<path>" };
  }
  const [base = "", path = ""] = args;
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base)) {
    return { reason: "the base must be http://127.0.0.1:<port>" };
  }
  if (!path.startsWith("/") || path.startsWith("//") || /\s/.test(path)) {
    return { reason: "the path must start with one / and hold no space" };
  }
  return { url: `${base}${path}` };
}

/** Reads the address once; gives the exit code. */
export async function read(args: string[], print: (line: string) => void): Promise<number> {
  const address = readAddress(args);
  if ("reason" in address) {
    print(`refused: ${address.reason}`);
    return 2;
  }
  try {
    const answer = await fetch(address.url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(TIME_LIMIT_MS) });
    const body = await answer.text();
    print(`status: ${answer.status}`);
    print(body.length > BODY_LIMIT ? `${body.slice(0, BODY_LIMIT)}\n[the body is cut at ${BODY_LIMIT} characters]` : body);
    return 0;
  } catch (error) {
    print(`no answer: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === import.meta.filename) {
  process.exitCode = await read(process.argv.slice(2), (line) => console.log(line));
}
