// The kinds of model. The configuration names a kind, and this module builds the model.

import type { Model } from "../core/model.ts";
import { storedModel } from "./stored.ts";

/** The kinds that exist. */
export const MODEL_KINDS: readonly string[] = ["stored"];

/** Builds the model of a kind from its options, which the configuration has checked. */
export function buildModel(kind: string, options: Record<string, unknown>): Model {
  if (kind === "stored") {
    return storedModel(options["file"] as string);
  }
  throw new Error(`no model of the kind ${kind}`);
}
