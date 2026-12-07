// The judgement at the moment the event arrives.

import { sendOrThrow, type Channel, type Message } from "./channel.ts";
import type { Event } from "./event.ts";
import type { EventStore } from "./event-store.ts";
import type { JudgementRow, Recording } from "./judgement-record.ts";
import { matches, type Rule } from "./rule.ts";

/** The reason of a judgement with no message: the event closed. */
export const CLOSED_EVENT_RULE = "the event is closed, so it is kept as closed and gets no message";
/** The reason of a judgement with no message: the store knows the event. */
export const KNOWN_EVENT_RULE = "the event is already known: a repeat of an open event, or an event that was closed";
/** The reason of a judgement with no message: no rule matches. */
export const NO_RULE_RULE = "no rule matches the event";

/**
 * Judges an event with the given rules. A closed event is kept as closed and gets no message. An open
 * event that the store knows is a repeat, or was closed, and starts nothing. For a new open event the
 * core stores it first, then the first rule that matches decides, and the core sends one message to the
 * channel. When the channel fails, the core forgets the event and passes the failure on, so a repeat is
 * judged again. Returns the message, or undefined when nothing was sent. With a recording, each judgement gives one row, also one that sends no message,
 * written after the send; a failed channel keeps its row.
 */
export async function judgeEvent(
  event: Event,
  rules: readonly Rule[],
  channel: Channel,
  store: EventStore,
  arrivedAt: Date,
  recording?: Recording,
): Promise<Message | undefined> {
  // One row for each judgement; the failure of its write reaches the caller.
  const write = async (rule: string, action: JudgementRow["action"]): Promise<void> => {
    await recording?.record.write({
      moment: "event",
      at: arrivedAt,
      identity: event.identity,
      startTime: event.startTime,
      event: { ...event },
      resultText: null,
      inconclusive: null,
      steps: [],
      knowledge: [],
      rules: rules.map((item) => structuredClone(item)),
      model: null,
      instruction: null,
      threshold: null,
      timeLimitSeconds: null,
      rule,
      confidence: null,
      modelOutput: null,
      modelName: null,
      cost: null,
      action,
    });
  };
  if (event.state === "closed") {
    await store.close(event.identity, event.startTime);
    await write(CLOSED_EVENT_RULE, "none");
    return undefined;
  }
  if (!(await store.open(event.identity, event.startTime, arrivedAt))) {
    await write(KNOWN_EVENT_RULE, "none");
    return undefined;
  }
  const rule = rules.find((candidate) => matches(candidate, event));
  if (rule === undefined) {
    await write(NO_RULE_RULE, "none");
    return undefined;
  }
  const message: Message = {
    level: rule.action,
    identity: event.identity,
    startTime: event.startTime,
    rule: rule.name,
  };
  if (rule.action === "knock") {
    // Marked before the send, so the time limit gives no second knock. A quiet message leaves the event waiting.
    await store.markKnocked(event.identity, event.startTime);
  }
  try {
    await sendOrThrow(channel, message);
  } catch (error) {
    await store.forget(event.identity, event.startTime);
    // The row stays: it holds the action that was asked.
    // A failure of this write must not hide the failure that came first.
    await write(rule.name, rule.action).catch(() => undefined);
    throw error;
  }
  await write(rule.name, rule.action);
  return message;
}
