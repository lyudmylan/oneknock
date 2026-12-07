// The interface of a model. A model judges a result that no rule decides. The kinds of model live outside
// the core; the core calls this interface and holds no term of one kind.

import type { ModelDescription } from "./judgement-record.ts";

/** One file of the knowledge of the team: its path relative to the folder, and its text as it is. */
export interface KnowledgeFile {
  path: string;
  text: string;
}

/**
 * A source of the knowledge of the team. It reads again at each call, so a change reaches the next judgement.
 * It throws an error when the knowledge cannot be given whole; the core treats that as a failure of the model.
 */
export interface KnowledgeSource {
  read(): Promise<KnowledgeFile[]>;
}

/** What a model reads: the event, named by its identity and start time, the text of the result, and the knowledge. */
export interface ModelInput {
  identity: string;
  startTime: string;
  text: string;
  /** Each file of the knowledge, sorted by path; empty when the configuration holds no knowledge. */
  knowledge: KnowledgeFile[];
}

/**
 * What a model gives back: a confidence number from 0 to 1 that a person is needed, its full output, and the
 * cost of the call; or a failure with its reason and, when the call still cost something, its cost. A call
 * may also report the exact model that answered, which the record keeps.
 */
export type ModelOutput =
  | { confidence: number; output: string; cost: number; model?: string }
  | { failure: string; cost?: number; model?: string };

/** A model. A call may also throw or take too long; the core treats both as a failure. */
export interface Model {
  judge(input: ModelInput): Promise<ModelOutput>;
}

/** The model of a team with its threshold and the time limit of one call, which are valid for this model only. */
export interface ModelSetting {
  model: Model;
  /** The kind and the options of the model, for the record. It holds no key and no password. */
  description?: ModelDescription | undefined;
  /** The instruction for the model; a kind that calls a real model sends it with the input. */
  instruction: string;
  /** A number at this value or above gives a knock; a number below it gives a quiet message. */
  threshold: number;
  /** A call that takes longer than this number of milliseconds is a failure. */
  timeLimitMs: number;
  /** The knowledge that goes to the model at each call. Without it the model gets an empty list. */
  knowledge?: KnowledgeSource | undefined;
  /** The limit of the cost of the model calls per day, in US dollars. Without it there is no limit. */
  costLimitPerDay?: number | undefined;
}
