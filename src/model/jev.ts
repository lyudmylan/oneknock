// The model of the kind `jev`: it asks the service of Jev one question of the type `noul`. The answer holds one
// number from 0 to 1, the probability that a person is needed, and that number is the confidence number.

import type { Model, ModelInput, ModelOutput } from "../core/model.ts";

/** The name of the one question of a request. */
export const QUESTION_NAME = "needs_person";

/** The options of the kind, after the configuration has checked them. */
export interface JevOptions {
  /** The exact name of the model, for example `jev-1.14.0`. */
  model: string;
  /** The address of the service. */
  url: string;
  /** The price in US dollars for one million input tokens. */
  inputPricePerMillion: number;
  /** The instruction of the setting. */
  instruction: string;
  /** The time limit of one call, in milliseconds. */
  timeLimitMs: number;
  /** Gives the API key when a call starts. It throws an error that holds no value when the key is wrong. */
  apiKey: () => string;
}

const DETAIL_LIMIT = 200;

/** The body of one request: the model, the state and one question. */
export function buildRequest(options: Pick<JevOptions, "model" | "instruction">, input: ModelInput): unknown {
  return {
    model: options.model,
    state: {
      identity: input.identity,
      startTime: input.startTime,
      result: input.text,
      knowledge: input.knowledge.map((file) => ({ path: file.path, text: file.text })),
    },
    questions: {
      [QUESTION_NAME]: {
        type: "noul",
        instructions: options.instruction,
        criteria: {
          true: "a person is needed to act on the result",
          false: "no person is needed",
        },
      },
    },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The cost of the answer, or undefined when it reports no usable `usage`. */
function costOf(body: unknown, price: number): number | undefined {
  if (!isObject(body) || !isObject(body["usage"])) {
    return undefined;
  }
  const tokens = body["usage"]["input_tokens"];
  if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens < 0) {
    return undefined;
  }
  return (tokens * price) / 1_000_000;
}

/** The text of `detail`, cut short, with the key removed. */
function detailOf(body: unknown, key: string): string {
  if (!isObject(body) || body["detail"] === undefined) {
    return "";
  }
  const raw = typeof body["detail"] === "string" ? body["detail"] : JSON.stringify(body["detail"]);
  const clean = key === "" ? raw : raw.split(key).join("[removed]");
  return `: ${clean.length > DETAIL_LIMIT ? `${clean.slice(0, DETAIL_LIMIT)}...` : clean}`;
}

function causeOf(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return "time";
  }
  if (error instanceof Error && isObject(error.cause) && typeof error.cause["code"] === "string") {
    return /^[A-Z0-9_]{1,40}$/.test(error.cause["code"]) ? error.cause["code"] : "network";
  }
  return "network";
}

/** Builds the model. It makes one request for one judgement and never tries again. */
export function jevModel(options: JevOptions): Model {
  return {
    async judge(input: ModelInput): Promise<ModelOutput> {
      try {
        const key = options.apiKey();
        const response = await fetch(options.url, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(buildRequest(options, input)),
          signal: AbortSignal.timeout(options.timeLimitMs),
        });
        const text = await response.text();
        const body = parse(text);
        const cost = costOf(body, options.inputPricePerMillion);
        const answered = isObject(body) ? body["model"] : undefined;
        const withCost = {
          ...(cost === undefined ? {} : { cost }),
          ...(typeof answered === "string" && answered !== "" ? { model: answered } : {}),
        };
        if (response.status < 200 || response.status > 299) {
          const detail = response.status === 400 || response.status === 422 ? detailOf(body, key) : "";
          return { failure: `Jev answered status ${response.status}${detail}`, ...withCost };
        }
        const answers = isObject(body) ? body["answers"] : undefined;
        const answer = isObject(answers) ? answers[QUESTION_NAME] : undefined;
        const number = isObject(answer) ? answer["noul"] : undefined;
        if (typeof number !== "number" || !Number.isFinite(number) || number < 0 || number > 1) {
          return { failure: "the answer of Jev holds no probability", ...withCost };
        }
        return { confidence: number, output: text, cost: cost ?? 0, ...withCost };
      } catch (error) {
        const cause = causeOf(error);
        if (cause === "time") {
          return { failure: "the call passed its time limit" };
        }
        // The message of an error can hold the address or the key, so only a short code goes in the reason.
        return { failure: `the call to Jev failed (${cause})` };
      }
    },
  };
}
