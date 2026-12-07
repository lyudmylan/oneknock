// The record of what did not lead to a normal judgement: a rejected call, a call that names an unknown event, a
// late result, and a try of a push. The record lives behind an interface; the implementations sit outside the
// core. A row never holds a token and never holds the body of a rejected call.

import type { Level } from "./channel.ts";
import type { StepRecord } from "./event-store.ts";

/** A rejected call: it has no team, because the sender is not known. */
export interface RejectedCallRow {
  at: Date;
  method: string;
  path: string;
  /** The reason, as the line of the error output holds it. */
  reason: string;
}

/** The kind of a call of an agent that names an event. */
export type AgentCallKind = "step" | "result";

/** A call of an agent that names an event that oneknock does not know. */
export interface UnknownEventCallRow {
  at: Date;
  identity: string;
  startTime: string;
  kind: AgentCallKind;
}

/** A result that arrived after the knock of the time limit or after the close of its event. */
export interface LateResultRow {
  at: Date;
  identity: string;
  startTime: string;
  text: string;
  /** Why it was late. */
  reason: string;
}

/** The message of a try, as the channel got it. */
export interface TriedMessage {
  level: Level;
  identity: string;
  startTime: string;
  /** The text of the result; null for a message with no text. */
  text: string | null;
  /** The steps of the message; null for a message with none. */
  steps: StepRecord[] | null;
}

/** One try of a push: the message, the number of the try, the answer of the channel and the time. */
export interface PushTryRow {
  at: Date;
  message: TriedMessage;
  /** The number of the try, from 1. */
  attempt: number;
  answer: "accepted" | "failed";
}

/** The record of the rows that hold what did not lead to a normal judgement. A failed write reaches the caller. */
export interface RejectionRecord {
  rejectedCall(row: RejectedCallRow): Promise<void>;
  unknownEventCall(row: UnknownEventCallRow): Promise<void>;
  lateResult(row: LateResultRow): Promise<void>;
  pushTry(row: PushTryRow): Promise<void>;
}

/** What the judgement of a result needs to record a late result: the record and the time of the judgement. */
export interface LateRecording {
  record: Pick<RejectionRecord, "lateResult">;
  now: Date;
}
