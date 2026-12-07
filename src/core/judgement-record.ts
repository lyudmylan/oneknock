// The record of the judgements: one row for each judgement, with its inputs and its outcome. The record lives
// behind an interface; the implementations sit outside the core. The core holds no clock and no use case: the
// rules, the model, the instruction and the threshold are values that the caller gives.

import type { Event } from "./event.ts";
import type { StepRecord } from "./event-store.ts";
import type { KnowledgeFile } from "./model.ts";
import type { Rule } from "./rule.ts";

/** The moment of a judgement: the arrival of the event, the result, or the time limit. */
export type Moment = "event" | "result" | "time limit";

/** What a row says of the action: a knock, a quiet message, or none when no message was asked for. */
export type RecordedAction = "knock" | "quiet message" | "none";

/** The model that was in force, by its kind and its options. It never holds a key or a password. */
export interface ModelDescription {
  kind: string;
  options: Record<string, unknown>;
}

/** One judgement: what oneknock knew, what it decided and why, and what the model call cost. */
export interface JudgementRow {
  moment: Moment;
  /** The time of the judgement. */
  at: Date;
  identity: string;
  startTime: string;
  /** The values of the event, for the judgement at its arrival; null at the other moments. */
  event: Event | null;
  /** The text of the result, and whether the agent marked it as inconclusive; null at the other moments. */
  resultText: string | null;
  inconclusive: boolean | null;
  /** The steps of the event as the judgement read them. */
  steps: StepRecord[];
  /** The knowledge as the model got it, in the order the model got it; empty when no model was called. */
  knowledge: KnowledgeFile[];
  /** The rules in force. */
  rules: Rule[];
  /** The model in force, when the caller names it; null otherwise. */
  model: ModelDescription | null;
  instruction: string | null;
  threshold: number | null;
  /** The time limit in force, in seconds, for the judgement at the time limit; null otherwise. */
  timeLimitSeconds: number | null;
  /** The rule that decided, or the reason that no message was asked for. */
  rule: string;
  /** The number of the model; null when no model gave one. */
  confidence: number | null;
  /** The full output of the model; null when no model gave one. */
  modelOutput: string | null;
  /** The exact model that answered, as the call reports it; null when no call reported one. */
  modelName: string | null;
  /** The cost of the call in US dollars; null when no call reported a cost. */
  cost: number | null;
  action: RecordedAction;
}

/** The record of the judgements. */
export interface JudgementRecord {
  /** Stores one row. A failure reaches the caller; the core does not catch it. */
  write(row: JudgementRow): Promise<void>;
}

/** The record with the values that a judgement needs besides its own: the rules in force. */
export interface Recording {
  record: JudgementRecord;
  rules: readonly Rule[];
}
