// The interface through which the core sends a message. The channels live outside the core.

import type { StepRecord } from "./event-store.ts";
import type { Action } from "./rule.ts";

/** The level of a message: a knock or a quiet message. */
export type Level = Action;

/** A message: its level, the identity and start time of its event, and the name of the rule that decided. */
export interface Message {
  level: Level;
  identity: string;
  startTime: string;
  rule: string;
  /** The text of the result, for a message that comes from a result. */
  text?: string;
  /** The steps of the event in the order of their arrival; only a knock whose event has a step holds them, from a result or at the time limit. */
  steps?: StepRecord[];
}

/** The answer of a channel: it took the message, or it did not. */
export type ChannelAnswer = "accepted" | "failed";

/**
 * A channel takes a message from the core and delivers it. It answers "accepted" or "failed". The core
 * counts a write that throws as "failed", so a channel need not catch its own errors. The optional `signal`
 * is aborted when the caller no longer waits for the write; a channel that can stop its write stops it then,
 * and a channel that ignores the signal keeps working.
 */
export interface Channel {
  send(message: Message, signal?: AbortSignal): Promise<ChannelAnswer>;
}

/** Sends a message and throws when the answer is "failed", so the core has one path for a failure. */
export async function sendOrThrow(channel: Channel, message: Message): Promise<void> {
  if ((await channel.send(message)) === "failed") {
    throw new Error("the channel answered failed");
  }
}
