// The model of the kind `stored`: it reads its outputs from a file and makes no call over the network.
// The file is a JSON object from an identity to `{ "confidence": number, "output": text, "cost": number }`.

import { readFileSync } from "node:fs";

import type { Model, ModelInput, ModelOutput } from "../core/model.ts";

/** Reads the file once. Throws an error with no content of the file when it cannot be read or is no JSON object. */
export function storedModel(file: string): Model {
  let entries: unknown;
  try {
    entries = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error("the file of the stored model cannot be read or is no JSON");
  }
  if (typeof entries !== "object" || entries === null || Array.isArray(entries)) {
    throw new Error("the file of the stored model must hold one JSON object");
  }
  const table = entries as Record<string, unknown>;
  return {
    async judge(input: ModelInput): Promise<ModelOutput> {
      if (!Object.hasOwn(table, input.identity)) {
        return { failure: "the stored model holds no output for this event" };
      }
      const entry = table[input.identity];
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        return { failure: "the stored output is not an object" };
      }
      const { confidence, output, cost } = entry as Record<string, unknown>;
      if (typeof confidence !== "number" || !Number.isFinite(confidence)) {
        return { failure: "the stored output holds no number" };
      }
      if (confidence < 0 || confidence > 1) {
        return { failure: "the stored number is not from 0 to 1" };
      }
      return {
        confidence,
        output: typeof output === "string" ? output : JSON.stringify(entry),
        cost: typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : 0,
      };
    },
  };
}
