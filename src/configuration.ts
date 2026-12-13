// The configuration of a team: its rules, its time limit and its event formats, read from one JSON file.
// The core reads no file; it gets the result of this module as data.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { KnowledgeSource, ModelSetting } from "./core/model.ts";
import type { Action, EventValue, Rule } from "./core/rule.ts";
import { DEFAULT_BARK_SERVER } from "./channel/bark.ts";
import { DEFAULT_NTFY_SERVER } from "./channel/ntfy.ts";
import { alertmanagerFormat } from "./format/alertmanager.ts";
import type { EventFormat } from "./format/event-format.ts";
import { folderKnowledge } from "./knowledge/folder.ts";
import { buildModel, MODEL_KINDS } from "./model/index.ts";
import { readClaudeKey, readJevKey } from "./settings.ts";

/** What the process needs from the file, as data. */
export interface Configuration {
  rules: Rule[];
  timeLimitSeconds: number;
  /** The formats by name. */
  formats: Record<string, EventFormat>;
  /** The model with its threshold and its time limit; absent when the file holds none. */
  model?: ModelSetting;
  /** The kind of the model; absent when the file holds none. */
  modelKind?: string;
  /** The source of the knowledge of the team; absent when the file holds none. */
  knowledge?: KnowledgeSource;
  /** The limit of the cost of the model calls per day, in US dollars; absent when the file holds none. */
  costLimitPerDay?: number;
  /** The number of tries for one message; one means no second try. */
  channelTries: number;
  /** The wait between two tries of a message, in milliseconds. */
  channelWaitMs: number;
  /** The time limit of one write of the channel, in milliseconds. */
  channelTimeLimitMs: number;
  /** The channel that sends the messages; the recording channel when the file names none. */
  channel: ChannelSetting;
}

/** The channel of the file: the recording channel, or Bark or ntfy with the address of its server. */
export type ChannelSetting = { kind: "recording" } | { kind: "bark"; server: string } | { kind: "ntfy"; server: string };

/** The default file of the on-call use case, by a path from the location of this module. */
export const DEFAULT_CONFIGURATION_FILE = fileURLToPath(new URL("../on-call/configuration.json", import.meta.url));

/**
 * The default configuration: the content of the default file, read and checked with the check of the file
 * of a team. Each call gives a new copy, so a change of one copy does not change the default.
 */
export function defaultConfiguration(): Configuration {
  return checkConfiguration(readJson(DEFAULT_CONFIGURATION_FILE), undefined);
}

const CHANNEL_FIELDS = ["channelTries", "channelWaitMs", "channelTimeLimitMs"];

const EVENT_VALUES: Record<EventValue, true> = { state: true, identity: true, startTime: true, urgent: true };
const ACTIONS: Record<Action, true> = { knock: true, "quiet message": true };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fault(field: string, problem: string): Error {
  return new Error(`the configuration file is wrong: ${field} ${problem}`);
}

/** Refuses a key that is not in the list, so a typo does not pass in silence. */
function onlyKeys(object: Record<string, unknown>, allowed: string[], field: string): void {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) {
      throw fault(field === "" ? key : `${field}.${key}`, "is not a known field");
    }
  }
}

function readText(value: unknown, field: string): string {
  if (typeof value !== "string" || value === "") {
    throw fault(field, "must be text that is not empty");
  }
  return value;
}

function readWhole(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw fault(field, `must be a whole number from ${min} to ${max}`);
  }
  return value;
}

function readRule(item: unknown, field: string): Rule {
  if (!isObject(item)) {
    throw fault(field, "must be an object");
  }
  onlyKeys(item, ["name", "when", "action"], field);
  const name = readText(item["name"], `${field}.name`);
  const when = item["when"];
  if (!isObject(when)) {
    throw fault(`${field}.when`, "must be an object");
  }
  onlyKeys(when, ["value", "equals"], `${field}.when`);
  const value = when["value"];
  if (typeof value !== "string" || !Object.hasOwn(EVENT_VALUES, value)) {
    throw fault(`${field}.when.value`, "must name a value of an event");
  }
  const equals = when["equals"];
  if (typeof equals !== "string" && typeof equals !== "boolean") {
    throw fault(`${field}.when.equals`, "must be text or true or false");
  }
  if (typeof equals !== (value === "urgent" ? "boolean" : "string")) {
    throw fault(`${field}.when.equals`, value === "urgent" ? "must be true or false for urgent" : "must be text for this value");
  }
  const action = item["action"];
  if (typeof action !== "string" || !Object.hasOwn(ACTIONS, action)) {
    throw fault(`${field}.action`, 'must be "knock" or "quiet message"');
  }
  return { name, when: { value: value as EventValue, equals }, action: action as Action };
}

function readFormat(item: unknown, field: string): EventFormat {
  if (!isObject(item)) {
    throw fault(field, "must be an object");
  }
  onlyKeys(item, ["kind", "options"], field);
  if (item["kind"] !== "alertmanager") {
    throw fault(`${field}.kind`, 'must be "alertmanager"');
  }
  const options = item["options"];
  if (!isObject(options)) {
    throw fault(`${field}.options`, "must be an object");
  }
  onlyKeys(options, ["urgentLabel", "urgentValue"], `${field}.options`);
  return alertmanagerFormat({
    urgentLabel: readText(options["urgentLabel"], `${field}.options.urgentLabel`),
    urgentValue: readText(options["urgentValue"], `${field}.options.urgentValue`),
  });
}

/** Checks an address of a service: http or https, with no query, no fragment and no credentials. */
function readAddress(value: unknown, field: string): string {
  const text = readText(value, field);
  let address: URL;
  try {
    address = new URL(text);
  } catch {
    throw fault(field, "must be an address that starts with http:// or https://");
  }
  if (address.protocol !== "http:" && address.protocol !== "https:") {
    throw fault(field, "must be an address that starts with http:// or https://");
  }
  if (address.search !== "" || address.hash !== "" || address.username !== "" || address.password !== "") {
    throw fault(field, "must hold no query, no fragment and no credentials");
  }
  return text;
}

function readChannel(item: unknown, field: string): ChannelSetting {
  if (!isObject(item)) {
    throw fault(field, "must be an object");
  }
  const kind = item["kind"];
  if (kind === "recording") {
    onlyKeys(item, ["kind"], field);
    return { kind };
  }
  if (kind !== "bark" && kind !== "ntfy") {
    throw fault(`${field}.kind`, 'must be "recording", "bark" or "ntfy"');
  }
  onlyKeys(item, ["kind", "server"], field);
  const fallback = kind === "bark" ? DEFAULT_BARK_SERVER : DEFAULT_NTFY_SERVER;
  const server = Object.hasOwn(item, "server") ? readAddress(item["server"], `${field}.server`) : fallback;
  return { kind, server };
}

function readModel(item: unknown, field: string): { setting: ModelSetting; kind: string } {
  if (!isObject(item)) {
    throw fault(field, "must be an object");
  }
  onlyKeys(item, ["kind", "options", "instruction", "threshold", "timeLimitMs"], field);
  const kind = item["kind"];
  if (typeof kind !== "string" || !MODEL_KINDS.includes(kind)) {
    throw fault(`${field}.kind`, `must be one of: ${MODEL_KINDS.join(", ")}`);
  }
  const options = item["options"];
  if (!isObject(options)) {
    throw fault(`${field}.options`, "must be an object");
  }
  if (kind === "jev") {
    onlyKeys(options, ["model", "url", "inputPricePerMillion"], `${field}.options`);
    readText(options["model"], `${field}.options.model`);
    readAddress(options["url"], `${field}.options.url`);
    const price = options["inputPricePerMillion"];
    if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
      throw fault(`${field}.options.inputPricePerMillion`, "must be a number of US dollars of at least 0");
    }
  } else if (kind === "claude") {
    onlyKeys(options, ["model", "inputPricePerMillion", "outputPricePerMillion", "thinking"], `${field}.options`);
    readText(options["model"], `${field}.options.model`);
    for (const name of ["inputPricePerMillion", "outputPricePerMillion"]) {
      const price = options[name];
      if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
        throw fault(`${field}.options.${name}`, "must be a number of US dollars of at least 0");
      }
    }
    // Optional: the only value turns thinking off. With no key the request holds no field `thinking`.
    if (Object.hasOwn(options, "thinking") && options["thinking"] !== "disabled") {
      throw fault(`${field}.options.thinking`, 'must be "disabled" when it is present');
    }
  } else {
    onlyKeys(options, ["file"], `${field}.options`);
    readText(options["file"], `${field}.options.file`);
  }
  const instruction = readText(item["instruction"], `${field}.instruction`);
  const threshold = item["threshold"];
  if (typeof threshold !== "number" || !Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw fault(`${field}.threshold`, "must be a number from 0 to 1");
  }
  const limit = item["timeLimitMs"];
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 600000) {
    throw fault(`${field}.timeLimitMs`, "must be a whole number from 1 to 600000");
  }
  let model;
  try {
    // The key is read when a call starts; `src/main.ts` checks it at the start of the process.
    model = buildModel(kind, options, {
      instruction,
      timeLimitMs: limit,
      apiKey: () => (kind === "claude" ? readClaudeKey(process.env) : readJevKey(process.env)),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "error";
    throw kind === "jev" || kind === "claude"
      ? fault(`${field}.options`, `cannot build the model (${detail})`)
      : fault(`${field}.options.file`, `names a file that the model cannot use (${detail})`);
  }
  return { setting: { model, description: { kind, options: { ...options } }, instruction, threshold, timeLimitMs: limit }, kind };
}

function readKnowledge(item: unknown, field: string): KnowledgeSource {
  if (!isObject(item)) {
    throw fault(field, "must be an object");
  }
  onlyKeys(item, ["folder", "limitBytes"], field);
  const folder = readText(item["folder"], `${field}.folder`);
  const limit = item["limitBytes"];
  if (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 1) {
    throw fault(`${field}.limitBytes`, "must be a whole number of bytes that is at least 1");
  }
  return folderKnowledge(folder, limit);
}

/**
 * Checks the parsed file. A field that the file leaves out keeps the value of the base, which is the default
 * file. The default file itself is checked with no base, and then it must hold each field.
 */
export function checkConfiguration(data: unknown, base: Configuration | undefined): Configuration {
  if (!isObject(data)) {
    throw fault("the file", "must hold one JSON object");
  }
  onlyKeys(data, ["rules", "timeLimitSeconds", "formats", "model", "knowledge", "costLimitPerDay", "channel", ...CHANNEL_FIELDS], "");
  if (base === undefined) {
    for (const field of ["rules", "timeLimitSeconds", "formats", ...CHANNEL_FIELDS]) {
      if (!Object.hasOwn(data, field)) {
        throw fault(field, "is missing from the default file");
      }
    }
  }
  const result: Configuration = base ?? {
    rules: [],
    timeLimitSeconds: 0,
    formats: {},
    channelTries: 1,
    channelWaitMs: 0,
    channelTimeLimitMs: 1,
    channel: { kind: "recording" },
  };
  if (Object.hasOwn(data, "channel")) {
    result.channel = readChannel(data["channel"], "channel");
  }
  if (Object.hasOwn(data, "rules")) {
    const rules = data["rules"];
    if (!Array.isArray(rules)) {
      throw fault("rules", "must be a list");
    }
    result.rules = (rules as unknown[]).map((item, index) => readRule(item, `rules[${index}]`));
  }
  if (Object.hasOwn(data, "timeLimitSeconds")) {
    const seconds = data["timeLimitSeconds"];
    if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 1 || seconds > 86400) {
      throw fault("timeLimitSeconds", "must be a whole number from 1 to 86400");
    }
    result.timeLimitSeconds = seconds;
  }
  if (Object.hasOwn(data, "formats")) {
    const formats = data["formats"];
    if (!isObject(formats)) {
      throw fault("formats", "must be an object");
    }
    const map: Record<string, EventFormat> = {};
    for (const [name, item] of Object.entries(formats)) {
      if (name === "__proto__") {
        throw fault("formats", "holds a name that is not allowed");
      }
      map[name] = readFormat(item, `formats.${name}`);
    }
    result.formats = map;
  }
  if (Object.hasOwn(data, "model")) {
    const { setting, kind } = readModel(data["model"], "model");
    result.model = setting;
    result.modelKind = kind;
  }
  if (Object.hasOwn(data, "knowledge")) {
    result.knowledge = readKnowledge(data["knowledge"], "knowledge");
  }
  if (Object.hasOwn(data, "costLimitPerDay")) {
    const limit = data["costLimitPerDay"];
    if (typeof limit !== "number" || !Number.isFinite(limit) || limit <= 0) {
      throw fault("costLimitPerDay", "must be a number of US dollars above 0");
    }
    result.costLimitPerDay = limit;
  }
  if (Object.hasOwn(data, "channelTries")) {
    result.channelTries = readWhole(data["channelTries"], "channelTries", 1, 100);
  }
  if (Object.hasOwn(data, "channelWaitMs")) {
    result.channelWaitMs = readWhole(data["channelWaitMs"], "channelWaitMs", 0, 3600000);
  }
  if (Object.hasOwn(data, "channelTimeLimitMs")) {
    result.channelTimeLimitMs = readWhole(data["channelTimeLimitMs"], "channelTimeLimitMs", 1, 3600000);
  }
  return result;
}

/** Checks the parsed file of a team. A field that it leaves out keeps the value of the default file. */
export function parseConfiguration(data: unknown): Configuration {
  return checkConfiguration(data, defaultConfiguration());
}

function readJson(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error("ONEKNOCK_CONFIG_FILE names a file that cannot be read");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("the configuration file is wrong: it is no JSON");
  }
}

/**
 * Reads the configuration. With no path it gives a copy of the default file. Throws an error that names the
 * fault and holds no content of the file beyond the name of a field.
 */
export function readConfiguration(path: string | undefined): Configuration {
  if (path === undefined) {
    return defaultConfiguration();
  }
  return parseConfiguration(readJson(path));
}
