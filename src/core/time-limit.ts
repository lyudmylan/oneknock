// The judgement at the time limit: an open event with no knock gets one knock.

import { sendOrThrow, type Channel, type Message } from "./channel.ts";
import type { EventStore, StepRecord } from "./event-store.ts";
import type { Recording } from "./judgement-record.ts";

/** The rule of a knock at the time limit. */
export const TIME_LIMIT_RULE = "the time limit passed with no result";

/** The messages of one check: those that the channel took, and those that it refused. */
export interface TimeLimitResult {
  sent: Message[];
  failed: Message[];
}

/**
 * Gives one knock to each event that waits and whose time limit passed at the given time. The core holds
 * no clock: the caller gives the time. An event is taken when its age equals the time limit. The store
 * marks the event before the send, so two checks give one knock. When the channel fails for an event,
 * the core unmarks it, so the next check sends the knock, and goes on with the next event. The knock holds
 * the steps of its event, read from the store after the mark, in the order of their arrival; an event with
 * no step gets a knock with no value `steps`. A failed read of the steps is handled as a failed send.
 */
export async function judgeTimeLimit(
  now: Date,
  timeLimitSeconds: number,
  channel: Channel,
  store: EventStore,
  recording?: Recording,
): Promise<TimeLimitResult> {
  const result: TimeLimitResult = { sent: [], failed: [] };
  const waiting = await store.waitingSince(new Date(now.getTime() - timeLimitSeconds * 1000));
  for (const { identity, startTime } of waiting) {
    if (!(await store.markKnocked(identity, startTime))) {
      continue;
    }
    const message: Message = { level: "knock", identity, startTime, rule: TIME_LIMIT_RULE };
    let steps: StepRecord[] = [];
    let sent = false;
    try {
      // The steps come after the mark, as they came. An event with no step gets no value `steps`.
      steps = await store.steps(identity, startTime);
      if (steps.length > 0) {
        message.steps = steps;
      }
      await sendOrThrow(channel, message);
      sent = true;
    } catch {
      await store.unmarkKnocked(identity, startTime);
      result.failed.push(message);
    }
    // One row for each knock, also one whose send failed: it holds the action that was asked. A failed write
    // reaches the caller, and the event stays marked as knocked when the message was sent.
    await recording?.record.write({
      moment: "time limit",
      at: now,
      identity,
      startTime,
      event: null,
      resultText: null,
      inconclusive: null,
      steps,
      knowledge: [],
      rules: recording.rules.map((item) => structuredClone(item)),
      model: null,
      instruction: null,
      threshold: null,
      timeLimitSeconds,
      rule: TIME_LIMIT_RULE,
      confidence: null,
      modelOutput: null,
      modelName: null,
      cost: null,
      action: "knock",
    });
    if (sent) {
      result.sent.push(message);
    }
  }
  return result;
}
