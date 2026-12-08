// The HTTP endpoint: it accepts an event, checks it, and passes it to the core. It sits outside the core.

import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import type { Channel } from "../core/channel.ts";
import type { Event } from "../core/event.ts";
import type { EventStore } from "../core/event-store.ts";
import { judgeEvent } from "../core/judge.ts";
import { recordStep, type Step } from "../core/step.ts";
import { judgeResult, type Result } from "../core/result.ts";
import type { CostSum } from "../core/cost.ts";
import type { JudgementRecord, Recording } from "../core/judgement-record.ts";
import type { RejectionRecord } from "../core/rejection-record.ts";
import type { ModelSetting } from "../core/model.ts";
import type { Rule } from "../core/rule.ts";
import type { EventFormat } from "../format/event-format.ts";
import type { SessionStore } from "../store/session.ts";
import { handleMcp, MCP_PATH, type JudgementReader } from "../mcp/server.ts";
import { FIRST_TEAM } from "../store/postgres.ts";
import type { TokenStore } from "../store/token-store.ts";
import { ClaudeCodeHooks } from "./claude-code.ts";

/** The largest body that the endpoint reads, in bytes. */
export const MAX_BODY_BYTES = 1024 * 1024;

/** What the endpoint needs: the rules, the channel and the store of events for the judgement. */
export interface EndpointOptions {
  rules: readonly Rule[];
  channel: Channel;
  store: EventStore;
  /** The store of the sessions of the agents on Claude Code. Without it the sessions live in memory. */
  sessions?: SessionStore;
  /** The tokens that oneknock knows. A call with no one of them is rejected with 401. */
  tokens: readonly string[];
  /** The tokens that the MCP tool made, stored as hashes. A call with one of them is valid as a call with a token of `tokens`. Without it only `tokens` are valid. */
  tokenStore?: TokenStore;
  /** The model that judges a result that no rule decides. Without it such a result gets a knock. */
  model?: ModelSetting;
  /** Gives the time of the call as a Date. Without it the endpoint reads the clock. */
  now?: () => Date;
  /** The sum of the cost of the model calls per day. Without it no limit of the cost holds. */
  costs?: CostSum;
  /** The record of the judgements. Without it nothing is recorded. */
  record?: JudgementRecord;
  /** The read of the record for the MCP tool that reads a judgement. Without it the tool says that no judgement is stored. */
  reader?: JudgementReader;
  /** The record of rejected calls, calls that name an unknown event, late results and tries. Without it none is recorded. */
  rejections?: RejectionRecord;
  /** The event formats by name: `POST /events/<name>` reads its body with the format of this name. */
  formats?: Record<string, EventFormat>;
  /** Takes one line for a refused call or a faulty item. Without it the endpoint writes to the error output. */
  writeError?: (line: string) => void;
}

type Checked = { event: Event } | { error: string };

/** Checks a parsed body at run time and returns the four values of an event, and no other value. */
export function checkEvent(body: unknown): Checked {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return {
      error: "the body must be a JSON object with the values state, identity, startTime and urgent",
    };
  }
  const values = body as Record<string, unknown>;
  for (const name of ["state", "identity", "startTime", "urgent"]) {
    if (!Object.hasOwn(values, name) || values[name] === undefined) {
      return { error: `the value ${name} is missing` };
    }
  }
  const { state, identity, startTime, urgent } = values;
  if (state !== "open" && state !== "closed") {
    return { error: 'the value state must be "open" or "closed"' };
  }
  if (typeof identity !== "string" || identity === "") {
    return { error: "the value identity must be text that is not empty" };
  }
  if (typeof startTime !== "string" || startTime === "") {
    return { error: "the value startTime must be text that is not empty" };
  }
  if (typeof urgent !== "boolean") {
    return { error: "the value urgent must be true or false" };
  }
  return { event: { state, identity, startTime, urgent } };
}

type CheckedResult = { result: Result } | { error: string };

/** Checks a parsed body at run time and returns the four values of a result, and no other value. */
export function checkResult(body: unknown): CheckedResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return {
      error: "the body must be a JSON object with the values identity, startTime, inconclusive and text",
    };
  }
  const values = body as Record<string, unknown>;
  for (const name of ["identity", "startTime", "inconclusive", "text"]) {
    if (!Object.hasOwn(values, name) || values[name] === undefined) {
      return { error: `the value ${name} is missing` };
    }
  }
  const { identity, startTime, inconclusive, text } = values;
  if (typeof identity !== "string" || identity === "") {
    return { error: "the value identity must be text that is not empty" };
  }
  if (typeof startTime !== "string" || startTime === "") {
    return { error: "the value startTime must be text that is not empty" };
  }
  if (typeof inconclusive !== "boolean") {
    return { error: "the value inconclusive must be true or false" };
  }
  if (typeof text !== "string" || text === "") {
    return { error: "the value text must be text that is not empty" };
  }
  return { result: { identity, startTime, inconclusive, text } };
}

type CheckedStep = { step: Step } | { error: string };

/** Checks a parsed body at run time and returns the four values of a step, and no other value. */
export function checkStep(body: unknown): CheckedStep {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return {
      error: "the body must be a JSON object with the values identity, startTime, call and output",
    };
  }
  const values = body as Record<string, unknown>;
  for (const name of ["identity", "startTime", "call", "output"]) {
    if (!Object.hasOwn(values, name) || values[name] === undefined) {
      return { error: `the value ${name} is missing` };
    }
  }
  const { identity, startTime, call, output } = values;
  if (typeof identity !== "string" || identity === "") {
    return { error: "the value identity must be text that is not empty" };
  }
  if (typeof startTime !== "string" || startTime === "") {
    return { error: "the value startTime must be text that is not empty" };
  }
  if (typeof call !== "string" || call === "") {
    return { error: "the value call must be text that is not empty" };
  }
  if (typeof output !== "string") {
    return { error: "the value output must be text" };
  }
  return { step: { identity, startTime, call, output } };
}

function answer(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(text),
    ...headers,
  });
  res.end(text);
}

/** Reads the body. Returns undefined when it is larger than the limit; the rest is read and dropped. */
function readBody(req: IncomingMessage, onTooLarge: () => void): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (chunk: Buffer) => {
      if (tooLarge) {
        return;
      }
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        onTooLarge();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(tooLarge ? undefined : Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function digest(text: string): Buffer {
  return createHash("sha256").update(text).digest();
}

/** The team of the valid token of a call, or the reason why the call has none. */
async function checkToken(
  req: IncomingMessage,
  known: readonly Buffer[],
  stored: TokenStore | undefined,
): Promise<{ team: string } | { problem: "no token" | "unknown token" }> {
  const header = req.headers.authorization;
  const found = header === undefined ? null : /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(header);
  if (found?.[1] === undefined) {
    return { problem: "no token" };
  }
  // Hashes have equal length, so the comparison takes the same time for each place of a difference.
  // Each token of the setting is compared, and the loop does not stop at the first match.
  const sent = digest(found[1]);
  let team: string | undefined;
  for (const hash of known) {
    if (timingSafeEqual(sent, hash)) {
      team = FIRST_TEAM;
    }
  }
  // A stored token is found by a lookup on its hash, not by a comparison in constant time: the key is the SHA-256 of the sent token,
  // so a difference of time tells nothing about a stored token. The lookup runs only when no token of the setting matched.
  const row = stored === undefined || team !== undefined ? undefined : await stored.find(sent.toString("hex"));
  if (row !== undefined) {
    team = row.team;
  }
  return team === undefined ? { problem: "unknown token" } : { team };
}

/** Creates the server of the endpoint. The caller starts it with listen. */
export function createEndpoint(options: EndpointOptions): Server {
  const known = options.tokens.map(digest);
  const hooks = new ClaudeCodeHooks(options.sessions);
  return createServer((req, res) => {
    handle(req, res, options, known, hooks).catch(() => {
      if (!res.headersSent) {
        answer(res, 500, { error: "the request failed" });
      } else {
        res.destroy();
      }
    });
  });
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  options: EndpointOptions,
  known: readonly Buffer[],
  hooks: ClaudeCodeHooks,
): Promise<void> {
  const path = (req.url ?? "").split("?")[0] as string;
  // Each rejected call gives one row: the method, the path and the reason; never a token and never the body.
  const reject = async (reason: string): Promise<void> => {
    if (options.rejections === undefined) {
      return;
    }
    try {
      await options.rejections.rejectedCall({
        at: options.now === undefined ? new Date() : options.now(),
        method: req.method ?? "",
        path: path.slice(0, 200),
        reason,
      });
    } catch {
      // The call stays rejected, with its answer and its line.
      const writeError = options.writeError ?? ((line: string) => console.error(line));
      writeError("a rejected call was not recorded");
    }
  };
  const access = await checkToken(req, known, options.tokenStore);
  if ("problem" in access) {
    const { problem } = access;
    req.resume();
    const writeError = options.writeError ?? ((line: string) => console.error(line));
    writeError(`${req.method ?? ""} ${path.slice(0, 200)}: ${problem}`);
    await reject(problem);
    answer(res, 401, { error: "a valid token is needed" }, { "www-authenticate": "Bearer" });
    return;
  }
  if (path === MCP_PATH) {
    await handleMcpCall(req, res, options, access.team);
    return;
  }
  let format: EventFormat | undefined;
  const isResults = path === "/results";
  const isSteps = path === "/steps";
  const isHook = path === "/claude-code";
  if (path !== "/events" && !isResults && !isSteps && !isHook) {
    const name = path.startsWith("/events/") ? path.slice("/events/".length) : undefined;
    const formats = options.formats;
    if (name === undefined || formats === undefined || !Object.hasOwn(formats, name)) {
      req.resume();
      await reject("no such address");
      answer(res, 404, { error: "no such address" });
      return;
    }
    format = formats[name];
  }
  if (req.method !== "POST") {
    req.resume();
    await reject("the method must be POST");
    answer(res, 405, { error: "the method must be POST" }, { allow: "POST" });
    return;
  }
  let sent = false;
  const text = await readBody(req, () => {
    sent = true;
    answer(res, 413, { error: "the body is larger than 1 MB" });
  });
  if (sent || text === undefined) {
    if (sent) {
      await reject("the body is larger than 1 MB");
    }
    return;
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    await reject("the body is not JSON");
    answer(res, 400, { error: "the body is not JSON" });
    return;
  }
  if (isHook) {
    const writeError = options.writeError ?? ((line: string) => console.error(line));
    const outcome = await hooks.handle(body, { channel: options.channel, store: options.store, model: options.model, costs: options.costs, now: options.now, record: options.record, rules: options.rules, rejections: options.rejections, writeError });
    if (outcome === "accepted") {
      // Status 200 with no body: Claude Code reads a JSON object in such an answer as the output of the hook.
      res.writeHead(200, { "content-length": 0 });
      res.end();
    } else if (outcome === "failed") {
      answer(res, 500, { error: "the hook call failed" });
    } else {
      writeError(`${path}: ${outcome.bad}`);
      await reject(outcome.bad);
      answer(res, 400, { error: outcome.bad });
    }
    return;
  }
  if (isSteps) {
    await handleStep(res, options, path, body, reject);
    return;
  }
  if (isResults) {
    await handleResult(res, options, path, body, reject);
    return;
  }
  if (format !== undefined) {
    await handleFormat(res, options, path, format, body, reject);
    return;
  }
  const checked = checkEvent(body);
  if ("error" in checked) {
    await reject(checked.error);
    answer(res, 400, { error: checked.error });
    return;
  }
  try {
    const arrivedAt = options.now === undefined ? new Date() : options.now();
    const message = await judgeEvent(
      checked.event,
      options.rules,
      options.channel,
      options.store,
      arrivedAt,
      recordingOf(options),
    );
    answer(res, 200, { message: message?.level ?? null });
  } catch {
    answer(res, 500, { error: "the channel failed" });
  }
}

/** A call to the MCP server: the token is checked already. The call becomes a `Request`, and the `Response` goes back. */
async function handleMcpCall(req: IncomingMessage, res: ServerResponse, options: EndpointOptions, team: string): Promise<void> {
  let body: string | undefined;
  if (req.method === "POST") {
    let sent = false;
    body = await readBody(req, () => {
      sent = true;
      answer(res, 413, { error: "the body is larger than 1 MB" });
    });
    if (sent || body === undefined) {
      return;
    }
  } else {
    req.resume();
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
  }
  const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? MCP_PATH}`, {
    method: req.method ?? "GET",
    headers,
    ...(body === undefined ? {} : { body }),
  });
  const response = await handleMcp(request, {
    rules: options.rules,
    channel: options.channel,
    store: options.store,
    team,
    ...(options.tokenStore === undefined ? {} : { tokens: options.tokenStore }),
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.reader === undefined ? {} : { reader: options.reader }),
    ...(recordingOf(options) === undefined ? {} : { recording: recordingOf(options) as Recording }),
  });
  const out: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    out[name] = value;
  });
  delete out["content-length"];
  const payload = Buffer.from(await response.arrayBuffer());
  res.writeHead(response.status, { ...out, "content-length": payload.length });
  res.end(payload);
}

/** The record with the rules in force, or undefined when the endpoint has no record. */
function recordingOf(options: EndpointOptions): Recording | undefined {
  return options.record === undefined ? undefined : { record: options.record, rules: options.rules };
}

/** A call with a step: the core stores it, and an unknown event gives one line to `writeError`. */
async function handleStep(
  res: ServerResponse,
  options: EndpointOptions,
  path: string,
  body: unknown,
  reject: (reason: string) => Promise<void>,
): Promise<void> {
  const checked = checkStep(body);
  if ("error" in checked) {
    await reject(checked.error);
    answer(res, 400, { error: checked.error });
    return;
  }
  try {
    const known = await recordStep(checked.step, options.store);
    if (!known) {
      const writeError = options.writeError ?? ((line: string) => console.error(line));
      writeError(
        `${path}: no event is known for the identity ${JSON.stringify(checked.step.identity)} and the start time ${JSON.stringify(checked.step.startTime)}`,
      );
      await options.rejections?.unknownEventCall({
        at: options.now === undefined ? new Date() : options.now(),
        identity: checked.step.identity,
        startTime: checked.step.startTime,
        kind: "step",
      });
    }
    answer(res, 200, { known });
  } catch {
    answer(res, 500, { error: "the step failed" });
  }
}

/** A call with a result: the core judges it, and an unknown event gives one line to `writeError`. */
async function handleResult(
  res: ServerResponse,
  options: EndpointOptions,
  path: string,
  body: unknown,
  reject: (reason: string) => Promise<void>,
): Promise<void> {
  const checked = checkResult(body);
  if ("error" in checked) {
    await reject(checked.error);
    answer(res, 400, { error: checked.error });
    return;
  }
  try {
    const now = options.now === undefined ? new Date() : options.now();
    const recording = recordingOf(options);
    const { state, message } = await judgeResult(
      checked.result,
      options.channel,
      options.store,
      options.model,
      options.costs === undefined ? undefined : { sum: options.costs, now },
      recording === undefined ? undefined : { ...recording, now },
      options.rejections === undefined ? undefined : { record: options.rejections, now },
    );
    if (state === "unknown") {
      const writeError = options.writeError ?? ((line: string) => console.error(line));
      writeError(
        `${path}: no event is known for the identity ${JSON.stringify(checked.result.identity)} and the start time ${JSON.stringify(checked.result.startTime)}`,
      );
      await options.rejections?.unknownEventCall({
        at: now,
        identity: checked.result.identity,
        startTime: checked.result.startTime,
        kind: "result",
      });
    }
    answer(res, 200, { message: message?.level ?? null });
  } catch {
    answer(res, 500, { error: "the channel failed" });
  }
}

/** A call in an event format: each event goes to the core in order, with one time of arrival for the call. */
async function handleFormat(
  res: ServerResponse,
  options: EndpointOptions,
  path: string,
  format: EventFormat,
  body: unknown,
  reject: (reason: string) => Promise<void>,
): Promise<void> {
  const writeError = options.writeError ?? ((line: string) => console.error(line));
  const read = format.read(body);
  if ("reason" in read) {
    writeError(`${path}: ${read.reason}`);
    await reject(read.reason);
    answer(res, 400, { error: read.reason });
    return;
  }
  for (const item of read.faulty) {
    writeError(`${path}: item ${item.position}: ${item.reason}`);
  }
  const arrivedAt = options.now === undefined ? new Date() : options.now();
  const messages: Array<string | null> = [];
  let failed = false;
  for (const event of read.events) {
    try {
      const message = await judgeEvent(event, options.rules, options.channel, options.store, arrivedAt, recordingOf(options));
      messages.push(message?.level ?? null);
    } catch {
      failed = true;
    }
  }
  if (failed) {
    answer(res, 500, { error: "the channel failed" });
    return;
  }
  answer(res, 200, { messages, faulty: read.faulty });
}
