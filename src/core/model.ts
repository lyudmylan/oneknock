// The interface of a model. A model judges a result that no rule decides. The kinds of model live outside
// the core; the core calls this interface and holds no term of one kind.

/** What a model reads: the event, named by its identity and start time, and the text of the result. */
export interface ModelInput {
  identity: string;
  startTime: string;
  text: string;
}

/**
 * What a model gives back: a confidence number from 0 to 1 that a person is needed, its full output, and the
 * cost of the call; or a failure with its reason.
 */
export type ModelOutput = { confidence: number; output: string; cost: number } | { failure: string };

/** A model. A call may also throw or take too long; the core treats both as a failure. */
export interface Model {
  judge(input: ModelInput): Promise<ModelOutput>;
}

/** The model of a team with its threshold and the time limit of one call, which are valid for this model only. */
export interface ModelSetting {
  model: Model;
  /** The instruction for the model; a kind that calls a real model sends it with the input. */
  instruction: string;
  /** A number at this value or above gives a knock; a number below it gives a quiet message. */
  threshold: number;
  /** A call that takes longer than this number of milliseconds is a failure. */
  timeLimitMs: number;
}
