// The step of the agent: one tool call with its output. The core stores it for the knock of the result.
// It judges nothing, sends nothing and starts nothing.

import type { EventStore } from "./event-store.ts";

/** A step: its event by the identity and the start time, the text of the tool call, and its output. */
export interface Step {
  identity: string;
  startTime: string;
  call: string;
  output: string;
}

/** Stores the step for its event and gives back whether the store knows the event. */
export async function recordStep(step: Step, store: EventStore): Promise<boolean> {
  return store.addStep(step.identity, step.startTime, { call: step.call, output: step.output });
}
