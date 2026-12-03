// The interface through which the core keeps the state of the events it saw. The stores live outside the core.

/** An event that waits: open, with no knock and no result. */
export interface WaitingEvent {
  identity: string;
  startTime: string;
}

/** What the store keeps of a step: the tool call of the agent and its output. */
export interface StepRecord {
  call: string;
  output: string;
}

/** The state of an event at the moment its result arrives. */
export type StateBeforeResult = "unknown" | "has result" | "closed" | "knocked" | "waiting";

/**
 * The store of events. An event is named by its identity and its start time. Each operation is
 * asynchronous, because the record store comes later behind the same interface.
 */
export interface EventStore {
  /**
   * Stores the event as open, with the time of its arrival, when the store does not know it, and returns
   * true. Otherwise changes nothing, also not the time of the arrival, and returns false.
   */
  open(identity: string, startTime: string, arrivedAt: Date): Promise<boolean>;
  /** Stores the event as closed, also when the store did not know it. */
  close(identity: string, startTime: string): Promise<void>;
  /** Removes the event, so the store does not know it any more. */
  forget(identity: string, startTime: string): Promise<void>;
  /** For an event that waits (open, no knock, no result), stores that it got a knock and returns true. For each other event changes nothing and returns false. */
  markKnocked(identity: string, startTime: string): Promise<boolean>;
  /** An open event that is marked as knocked waits again. */
  unmarkKnocked(identity: string, startTime: string): Promise<void>;
  /**
   * Gives the state that the event had before the call, the first of these that holds: `unknown` for an
   * event that the store does not know, `has result`, `closed`, `knocked`, `waiting`. For `closed`,
   * `knocked` and `waiting` it stores that the event has its result. For `unknown` and `has result` it
   * changes nothing.
   */
  markResult(identity: string, startTime: string): Promise<StateBeforeResult>;
  /** The event has no result again. */
  unmarkResult(identity: string, startTime: string): Promise<void>;
  /** Appends the step after the steps of the event and returns true, whatever its state is. For an unknown event changes nothing and returns false. */
  addStep(identity: string, startTime: string, step: StepRecord): Promise<boolean>;
  /** The steps of the event in the order of their arrival, or an empty list. */
  steps(identity: string, startTime: string): Promise<StepRecord[]>;
  /** The events with the state open, with or without a knock or a result, in the order of their storing. */
  openEvents(): Promise<WaitingEvent[]>;
  /** The events that wait and that arrived at the given time or before it, in the order of their arrival. */
  waitingSince(time: Date): Promise<WaitingEvent[]>;
}
