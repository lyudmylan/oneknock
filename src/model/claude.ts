// The model of the kind `claude`: it calls the Claude API through the official package and gets one number from
// 0 to 1, the confidence that a person is needed. This is the only file that imports the package.

import Anthropic from "@anthropic-ai/sdk";

import type { Model, ModelInput, ModelOutput } from "../core/model.ts";

/** The most tokens of one answer; the answer is one number, so the value is small. */
export const MAX_TOKENS = 200;

/** The public address of the API. It is set on purpose, so the environment of the process does not move it. */
export const DEFAULT_BASE_URL = "https://api.anthropic.com";

/** The options of the kind, after the configuration has checked them. */
export interface ClaudeOptions {
  /** The exact name of the model, for example `claude-haiku-5-5`. */
  model: string;
  /** The price in US dollars for one million input tokens. */
  inputPricePerMillion: number;
  /** The price in US dollars for one million output tokens. */
  outputPricePerMillion: number;
  /** The instruction of the setting; it is the system prompt. */
  instruction: string;
  /** The time limit of one call, in milliseconds; it is also the time limit of the client. */
  timeLimitMs: number;
  /** Gives the API key when a call starts. It throws an error that holds no value when the key is wrong. */
  apiKey: () => string;
  /**
   * `"disabled"` turns thinking off: the request holds `thinking` of the type `disabled`. With no value the
   * request holds no field `thinking`, and the model keeps its own default.
   */
  thinking?: "disabled" | undefined;
  /** The address of the API. Only the tests set it. */
  baseURL?: string | undefined;
}

/** The schema of the structured output: one number. */
export const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    confidence: {
      type: "number",
      description: "The confidence that a person is needed, from 0 (no person) to 1 (a person is needed).",
    },
  },
  required: ["confidence"],
  additionalProperties: false,
} as const;

/** The message of the user: the event, the text of the result, and the knowledge. */
export function userMessage(input: ModelInput): string {
  const parts = [`Event: ${input.identity}`, `Start time: ${input.startTime}`, `Result:\n${input.text}`, "Knowledge:"];
  if (input.knowledge.length === 0) {
    parts.push("(none)");
  }
  for (const file of input.knowledge) {
    parts.push(`--- ${file.path}\n${file.text}`);
  }
  return parts.join("\n\n");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/** The cost of the answer from its `usage`, or undefined when it reports no usable `usage`. */
function costOf(message: unknown, options: ClaudeOptions): number | undefined {
  if (!isObject(message) || !isObject(message["usage"])) {
    return undefined;
  }
  const usage = message["usage"];
  const input = usage["input_tokens"];
  const output = usage["output_tokens"];
  if (typeof input !== "number" || !Number.isFinite(input) || input < 0) {
    return undefined;
  }
  if (typeof output !== "number" || !Number.isFinite(output) || output < 0) {
    return undefined;
  }
  // The request has no cache control, so the two counts of the cache should be zero; when they are not, they
  // count as input tokens at the input price.
  const inputTokens = input + count(usage["cache_creation_input_tokens"]) + count(usage["cache_read_input_tokens"]);
  return (inputTokens * options.inputPricePerMillion + output * options.outputPricePerMillion) / 1_000_000;
}

/** The number of the answer, or undefined when the answer holds none from 0 to 1. */
function numberOf(message: unknown): number | undefined {
  const content = isObject(message) ? message["content"] : undefined;
  if (!Array.isArray(content)) {
    return undefined;
  }
  const block: unknown = content.find((item) => isObject(item) && item["type"] === "text");
  const text = isObject(block) ? block["text"] : undefined;
  if (typeof text !== "string") {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const number = isObject(parsed) ? parsed["confidence"] : undefined;
  if (typeof number !== "number" || !Number.isFinite(number) || number < 0 || number > 1) {
    return undefined;
  }
  return number;
}

/** A short token of the answer of the API, or undefined. The text of an error is never copied. */
function token(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(value) ? value : undefined;
}

/** The reason of a failure of the call. It holds the class or the status and the type, and no key. */
function reasonOf(error: unknown): string {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return "the call passed its time limit";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "the call to the Claude API failed (connection error)";
  }
  if (error instanceof Anthropic.APIError) {
    const type = token(error.type);
    const name = token(error.constructor.name) ?? "APIError";
    return `the Claude API answered status ${String(error.status)} (${name}${type === undefined ? "" : `, ${type}`})`;
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "the call passed its time limit";
  }
  return `the call to the Claude API failed (${token(error instanceof Error ? error.name : undefined) ?? "error"})`;
}

/** Builds the model. It makes one request for one judgement and never tries again. */
export function claudeModel(options: ClaudeOptions): Model {
  return {
    async judge(input: ModelInput): Promise<ModelOutput> {
      let message: Anthropic.Message;
      try {
        const client = new Anthropic({
          apiKey: options.apiKey(),
          baseURL: options.baseURL ?? DEFAULT_BASE_URL,
          timeout: options.timeLimitMs,
          maxRetries: 0,
        });
        message = await client.messages.create({
          model: options.model,
          max_tokens: MAX_TOKENS,
          system: options.instruction,
          messages: [{ role: "user", content: userMessage(input) }],
          output_config: { format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
          ...(options.thinking === "disabled" ? { thinking: { type: "disabled" as const } } : {}),
        });
      } catch (error) {
        return { failure: reasonOf(error) };
      }
      const cost = costOf(message, options);
      const answered: unknown = isObject(message) ? message["model"] : undefined;
      const withCost = {
        ...(cost === undefined ? {} : { cost }),
        ...(typeof answered === "string" && answered !== "" ? { model: answered } : {}),
      };
      // The stop reason comes before the content.
      const stop: unknown = isObject(message) ? message["stop_reason"] : undefined;
      if (stop !== "end_turn") {
        const named = token(stop) ?? "none";
        const meaning = named === "refusal" ? " (the model declined)" : named === "max_tokens" ? " (the answer is cut)" : "";
        return { failure: `the stop reason of the answer is ${named}${meaning}`, ...withCost };
      }
      const confidence = numberOf(message);
      if (confidence === undefined) {
        return { failure: "the answer of the Claude API holds no number from 0 to 1", ...withCost };
      }
      // ModelOutput requires a cost for a number; with no usable usage the cost is 0 (see the architecture row).
      return { confidence, output: JSON.stringify(message), cost: cost ?? 0, ...withCost };
    },
  };
}
