// The kinds of model. The configuration names a kind, and this module builds the model.

import type { Model } from "../core/model.ts";
import { claudeModel } from "./claude.ts";
import { jevModel } from "./jev.ts";
import { storedModel } from "./stored.ts";

/** The kinds that exist. */
export const MODEL_KINDS: readonly string[] = ["stored", "jev", "claude"];

/** What the setting adds to the options of a kind. */
export interface ModelContext {
  instruction: string;
  timeLimitMs: number;
  /** Gives the API key of a kind that needs one, when a call starts. */
  apiKey: () => string;
}

/** Builds the model of a kind from its options, which the configuration has checked. */
export function buildModel(kind: string, options: Record<string, unknown>, context: ModelContext): Model {
  if (kind === "stored") {
    return storedModel(options["file"] as string);
  }
  if (kind === "jev") {
    return jevModel({
      model: options["model"] as string,
      url: options["url"] as string,
      inputPricePerMillion: options["inputPricePerMillion"] as number,
      instruction: context.instruction,
      timeLimitMs: context.timeLimitMs,
      apiKey: context.apiKey,
    });
  }
  if (kind === "claude") {
    return claudeModel({
      model: options["model"] as string,
      inputPricePerMillion: options["inputPricePerMillion"] as number,
      outputPricePerMillion: options["outputPricePerMillion"] as number,
      ...(options["thinking"] === "disabled" ? { thinking: "disabled" as const } : {}),
      instruction: context.instruction,
      timeLimitMs: context.timeLimitMs,
      apiKey: context.apiKey,
    });
  }
  throw new Error(`no model of the kind ${kind}`);
}
