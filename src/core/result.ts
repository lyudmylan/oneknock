// The judgement at the result: the agent of the team sends its result for an event, and the result ends
// the wait for the time limit.

import type { Channel, Message } from "./channel.ts";
import type { EventStore, StateBeforeResult } from "./event-store.ts";

/** The rule of a quiet message for a result that comes after the event closed. */
export const CLOSED_BEFORE_RESULT_RULE = "the event closed before the result";
/** The rule of a quiet message for a result that comes after a knock. */
export const KNOCKED_BEFORE_RESULT_RULE = "the event got its knock before the result";
/** The rule of a knock for a result that the agent marks as inconclusive. */
export const INCONCLUSIVE_RULE = "the result is marked as inconclusive";
/** The rule of a knock for a result that no rule decides, until the judgement of the model exists. */
export const NO_MODEL_RULE = "no model judges the result yet";

/** A result: its event, whether the agent marks it as inconclusive, and its text. */
export interface Result {
  identity: string;
  startTime: string;
  inconclusive: boolean;
  text: string;
}

/** The judgement of one result: the state before the call, and the message, if one was sent. */
export interface ResultJudgement {
  state: StateBeforeResult;
  message: Message | undefined;
}

/**
 * Judges a result. The store marks the event as having its result first, so two calls give one message.
 * An unknown event and a second result start nothing. An event that closed or got its knock gets a quiet
 * message. A waiting event gets a knock. When the channel fails, the core unmarks the result and passes
 * the failure on, so the same result is judged again at its next call.
 */
export async function judgeResult(
  result: Result,
  channel: Channel,
  store: EventStore,
): Promise<ResultJudgement> {
  const { identity, startTime, text } = result;
  const state = await store.markResult(identity, startTime);
  if (state === "unknown" || state === "has result") {
    return { state, message: undefined };
  }
  let level: Message["level"];
  let rule: string;
  if (state === "closed") {
    level = "quiet message";
    rule = CLOSED_BEFORE_RESULT_RULE;
  } else if (state === "knocked") {
    level = "quiet message";
    rule = KNOCKED_BEFORE_RESULT_RULE;
  } else {
    level = "knock";
    rule = result.inconclusive ? INCONCLUSIVE_RULE : NO_MODEL_RULE;
  }
  const message: Message = { level, identity, startTime, rule, text };
  try {
    if (level === "knock") {
      // An event with no step gets no value `steps`, as at the time limit.
      const steps = await store.steps(identity, startTime);
      if (steps.length > 0) {
        message.steps = steps;
      }
    }
    await channel.send(message);
  } catch (error) {
    await store.unmarkResult(identity, startTime);
    throw error;
  }
  return { state, message };
}
