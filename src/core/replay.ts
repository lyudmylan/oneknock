// The replay of a saved judgement: the rules and the threshold of today are applied to the saved row. The
// replay calls no model and sends no message: it takes values and returns a value. The core holds no clock and
// no use case; the caller gives the row and the configuration of today.

import { CLOSED_EVENT_RULE, KNOWN_EVENT_RULE, NO_RULE_RULE } from "./judge.ts";
import type { JudgementRow, ModelDescription, RecordedAction } from "./judgement-record.ts";
import { matches, type Rule } from "./rule.ts";
import {
  CLOSED_BEFORE_RESULT_RULE,
  COST_LIMIT_RULE_START,
  INCONCLUSIVE_RULE,
  KNOCKED_BEFORE_RESULT_RULE,
  MODEL_FAILURE_RULE_START,
  NO_MODEL_RULE,
  SECOND_RESULT_RULE,
  UNKNOWN_EVENT_RULE,
  modelKnockRule,
  modelQuietRule,
} from "./result.ts";

/** The model of today, as values: its kind and options, its instruction and its threshold. It holds no model to call. */
export interface ModelToday {
  description: ModelDescription | null;
  instruction: string;
  threshold: number;
}

/** The configuration of today that a replay needs: the rules, and the model when the configuration holds one. */
export interface ReplayToday {
  rules: readonly Rule[];
  model: ModelToday | null;
}

/** An action with the rule that gave it. */
export interface Decision {
  action: RecordedAction;
  rule: string;
}

/**
 * The result of a replay. `kept`: the action of now is the action of then. `changed`: it differs. `needs a new
 * call`: the saved output belongs to another model or another instruction, so there is no action of now.
 */
export type ReplayOutcome =
  | { verdict: "kept" | "changed"; then: Decision; now: Decision }
  | { verdict: "needs a new call"; then: Decision; reason: string };

// Two values are equal when their JSON structures are equal, whatever the order of the keys.
function same(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) {
    return a === b;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    return false;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && same(left[key], right[key]))
  );
}

/** Tells why the saved output does not belong to the model of today, or undefined when it does. */
function modelChange(row: JudgementRow, today: ModelToday | null): string | undefined {
  if (today === null) {
    return "the configuration of today holds no model, and the judgement of then used one";
  }
  if (row.model === null || today.description === null) {
    return "the row or the configuration does not name the model, so the saved output cannot be tied to it";
  }
  if (!same(row.model, today.description)) {
    return "the model of today is not the model of then";
  }
  if (row.instruction !== today.instruction) {
    return "the instruction of today is not the instruction of then";
  }
  return undefined;
}

/**
 * Replays one row. A decision that the rules alone gave is applied again with the rules of today. A decision
 * that the state of the event, the mark of the agent or the cost limit gave stands. A decision of the model is
 * applied again to the saved number with the threshold of today, and only when the model and the instruction
 * of today are those of the row; otherwise the judgement needs a new call and gets no action of now.
 */
export function replay(row: JudgementRow, today: ReplayToday): ReplayOutcome {
  const then: Decision = { action: row.action, rule: row.rule };
  const decide = (now: Decision): ReplayOutcome => ({
    verdict: now.action === then.action ? "kept" : "changed",
    then,
    now,
  });
  const keep = (): ReplayOutcome => decide({ ...then });
  const needsCall = (reason: string): ReplayOutcome => ({ verdict: "needs a new call", then, reason });
  if (row.moment === "event") {
    const event = row.event;
    if (event === null || event.state === "closed" || row.rule === CLOSED_EVENT_RULE || row.rule === KNOWN_EVENT_RULE) {
      // Whether the event is closed or known is a state, not a rule.
      return keep();
    }
    const rule = today.rules.find((candidate) => matches(candidate, event));
    return rule === undefined
      ? decide({ action: "none", rule: NO_RULE_RULE })
      : decide({ action: rule.action, rule: rule.name });
  }
  if (row.moment === "time limit") {
    // The knock at the time limit holds no rule and no model: it stands.
    return keep();
  }
  if (
    row.rule === UNKNOWN_EVENT_RULE ||
    row.rule === SECOND_RESULT_RULE ||
    row.rule === CLOSED_BEFORE_RESULT_RULE ||
    row.rule === KNOCKED_BEFORE_RESULT_RULE ||
    row.rule === INCONCLUSIVE_RULE ||
    row.rule.startsWith(COST_LIMIT_RULE_START)
  ) {
    return keep();
  }
  if (row.rule === NO_MODEL_RULE) {
    // No model called at then. With a model today the result would go to it, which needs a call.
    return today.model === null
      ? keep()
      : needsCall("the configuration of today holds a model, and the judgement of then had none");
  }
  // The rest of the rows of a result went through the model.
  const reason = modelChange(row, today.model);
  if (reason !== undefined || today.model === null) {
    return needsCall(reason ?? "the configuration of today holds no model");
  }
  if (row.confidence === null) {
    // The model gave no judgement at then; its failure is the saved output.
    return row.rule.startsWith(MODEL_FAILURE_RULE_START) ? keep() : needsCall("the row holds no number of the model");
  }
  return decide(
    row.confidence >= today.model.threshold
      ? { action: "knock", rule: modelKnockRule(row.confidence, today.model.threshold) }
      : { action: "quiet message", rule: modelQuietRule(row.confidence, today.model.threshold) },
  );
}

/** The counts at the end of a replay. */
export interface ReplayCounts {
  kept: number;
  changed: number;
  needsNewCall: number;
}

/** Counts the outcomes. */
export function countOutcomes(outcomes: readonly ReplayOutcome[]): ReplayCounts {
  const counts: ReplayCounts = { kept: 0, changed: 0, needsNewCall: 0 };
  for (const outcome of outcomes) {
    if (outcome.verdict === "kept") counts.kept += 1;
    else if (outcome.verdict === "changed") counts.changed += 1;
    else counts.needsNewCall += 1;
  }
  return counts;
}
