// The judgement at the result: the agent of the team sends its result for an event, and the result ends
// the wait for the time limit.

import { sendOrThrow, type Channel, type Message } from "./channel.ts";
import { dayOf, type CostSum } from "./cost.ts";
import type { EventStore, StateBeforeResult, StepRecord } from "./event-store.ts";
import type { JudgementRow, Recording } from "./judgement-record.ts";
import type { KnowledgeFile, ModelOutput, ModelSetting } from "./model.ts";
import type { LateRecording } from "./rejection-record.ts";

/** The rule of a quiet message for a result that comes after the event closed. */
export const CLOSED_BEFORE_RESULT_RULE = "the event closed before the result";
/** The rule of a quiet message for a result that comes after a knock. */
export const KNOCKED_BEFORE_RESULT_RULE = "the event got its knock before the result";
/** The rule of a knock for a result that the agent marks as inconclusive. */
export const INCONCLUSIVE_RULE = "the result is marked as inconclusive";
/** The rule of a knock for a result that no rule decides, when the configuration holds no model. */
export const NO_MODEL_RULE = "no model judges the result yet";
/** The start of the rule of a message that a number of the model and the threshold decided. */
export const MODEL_RULE_START = "the model confidence";
/** The rule of a knock at or above the threshold of the model. */
export const modelKnockRule = (confidence: number, threshold: number): string =>
  `${MODEL_RULE_START} ${confidence} is at or above the threshold ${threshold}`;
/** The rule of a quiet message below the threshold of the model. */
export const modelQuietRule = (confidence: number, threshold: number): string =>
  `${MODEL_RULE_START} ${confidence} is below the threshold ${threshold}`;
/**
 * The number of the model of a rule that `modelKnockRule` or `modelQuietRule` made, or undefined for another rule.
 * It reads the first word after the start as the number and the last word as the threshold, and gives the number
 * only when one of the two functions makes the same rule from them, so it holds no copy of their texts.
 */
export const modelNumberOf = (rule: string): number | undefined => {
  if (!rule.startsWith(`${MODEL_RULE_START} `)) {
    return undefined;
  }
  const words = rule.slice(MODEL_RULE_START.length + 1).split(" ");
  const confidence = Number(words[0]);
  const threshold = Number(words[words.length - 1]);
  if (words[0] === "" || Number.isNaN(confidence) || Number.isNaN(threshold)) {
    return undefined;
  }
  return rule === modelKnockRule(confidence, threshold) || rule === modelQuietRule(confidence, threshold) ? confidence : undefined;
};
/** The start of the rule of a knock when the cost limit of the day is reached. */
export const COST_LIMIT_RULE_START = "the limit of the cost of the day is reached";
/** The rule of a knock when the sum of the cost of the day is at the limit or above it. */
export const costLimitRule = (sum: number, limit: number): string =>
  `${COST_LIMIT_RULE_START}: the sum ${sum} is at or above the limit ${limit} US dollars`;
/** The start of the rule of a knock when the model gives no judgement. */
export const MODEL_FAILURE_RULE_START = "the model gave no judgement";
/** The rule of a knock when the model gives no judgement. */
export const modelFailureRule = (reason: string): string => `${MODEL_FAILURE_RULE_START}: ${reason}`;

/** The reason of a judgement with no message: the event of the result is not known. */
export const UNKNOWN_EVENT_RULE = "no event is known for the result";
/** The reason of a judgement with no message: the event has its result already. */
export const SECOND_RESULT_RULE = "the event has its result already, so a second result starts nothing";

/** A result: its event, whether the agent marks it as inconclusive, and its text. */
export interface Result {
  identity: string;
  startTime: string;
  inconclusive: boolean;
  text: string;
}

/** The record of the judgements with the time of the judgement, which the core does not read from a clock. */
export interface ResultRecording extends Recording {
  now: Date;
}

/** The sum of the cost of the day, and the time of the judgement, from which the core takes the day. */
export interface CostContext {
  sum: CostSum;
  now: Date;
}

/** The judgement of one result: the state before the call, and the message, if one was sent. */
export interface ResultJudgement {
  state: StateBeforeResult;
  message: Message | undefined;
}

/** Calls the model under its time limit. An error, a late call and an output with no number are failures. */
async function callModel(result: Result, setting: ModelSetting, taken: KnowledgeFile[]): Promise<ModelOutput> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<ModelOutput>((resolve) => {
    timer = setTimeout(() => resolve({ failure: "the call passed its time limit" }), setting.timeLimitMs);
  });
  try {
    const call = (async (): Promise<ModelOutput> => {
      try {
        let knowledge: KnowledgeFile[] = [];
        if (setting.knowledge !== undefined) {
          try {
            knowledge = await setting.knowledge.read();
          } catch (error) {
            return { failure: `the knowledge was not read: ${error instanceof Error ? error.message : String(error)}` };
          }
        }
        taken.push(...knowledge);
        return await setting.model.judge({
          identity: result.identity,
          startTime: result.startTime,
          text: result.text,
          knowledge,
        });
      } catch (error) {
        return { failure: `the call failed: ${error instanceof Error ? error.message : String(error)}` };
      }
    })();
    const output = await Promise.race([call, late]);
    if ("failure" in output) {
      return output;
    }
    const number: unknown = output.confidence;
    if (typeof number !== "number" || !Number.isFinite(number) || number < 0 || number > 1) {
      return { failure: "the output holds no number from 0 to 1", cost: output.cost };
    }
    return output;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Judges a result. The store marks the event as having its result first, so two calls give one message.
 * An unknown event and a second result start nothing. An event that closed or got its knock gets a quiet
 * message. A waiting event gets a knock when the result is marked as inconclusive or the configuration holds no
 * model. Otherwise the model judges it: a number at the threshold or above gives a knock, a number below gives
 * a quiet message, and a failure of the model gives a knock. When the model has a limit of the cost per day and
 * the sum of the day is at the limit or above it, the model is not called and the result gets a knock. The cost of
 * each call, also of a failed one that reports a cost, goes into the sum. When the channel fails, the core unmarks the result and passes
 * the failure on, so the same result is judged again at its next call. A result for a closed or a knocked event
 * is late: after its message was sent, it gives one more row to the record of the late results.
 */
export async function judgeResult(
  result: Result,
  channel: Channel,
  store: EventStore,
  model?: ModelSetting,
  costs?: CostContext,
  recording?: ResultRecording,
  late?: LateRecording,
): Promise<ResultJudgement> {
  const { identity, startTime, text } = result;
  // One row for each judgement; the failure of its write reaches the caller.
  const taken: KnowledgeFile[] = [];
  let steps: StepRecord[] = [];
  let used: ModelOutput | undefined;
  const write = async (rule: string, action: JudgementRow["action"]): Promise<void> => {
    if (recording === undefined) {
      return;
    }
    const cost: unknown = used?.cost;
    const answered: unknown = used?.model;
    await recording.record.write({
      moment: "result",
      at: recording.now,
      identity,
      startTime,
      event: null,
      resultText: text,
      inconclusive: result.inconclusive,
      steps,
      knowledge: taken.map((file) => ({ path: file.path, text: file.text })),
      rules: recording.rules.map((item) => structuredClone(item)),
      model: model?.description === undefined ? null : structuredClone(model.description),
      instruction: model?.instruction ?? null,
      threshold: model?.threshold ?? null,
      timeLimitSeconds: null,
      rule,
      confidence: used !== undefined && "confidence" in used ? used.confidence : null,
      modelOutput: used !== undefined && "output" in used ? used.output : null,
      modelName: typeof answered === "string" ? answered : null,
      cost: typeof cost === "number" && Number.isFinite(cost) ? cost : null,
      action,
    });
  };
  const state = await store.markResult(identity, startTime);
  if (state === "unknown" || state === "has result") {
    await write(state === "unknown" ? UNKNOWN_EVENT_RULE : SECOND_RESULT_RULE, "none");
    return { state, message: undefined };
  }
  let message: Message | undefined;
  let level: Message["level"] | undefined;
  let rule: string | undefined;
  try {
    if (state === "closed") {
      level = "quiet message";
      rule = CLOSED_BEFORE_RESULT_RULE;
    } else if (state === "knocked") {
      level = "quiet message";
      rule = KNOCKED_BEFORE_RESULT_RULE;
    } else {
      level = "knock";
      if (result.inconclusive) {
        rule = INCONCLUSIVE_RULE;
      } else if (model === undefined) {
        rule = NO_MODEL_RULE;
      } else {
        const day = costs === undefined ? undefined : dayOf(costs.now);
        const limit = model.costLimitPerDay;
        const sum = costs !== undefined && day !== undefined && limit !== undefined ? await costs.sum.total(day) : 0;
        if (limit !== undefined && sum >= limit) {
          rule = costLimitRule(sum, limit);
        } else {
          const output = await callModel(result, model, taken);
          used = output;
          const cost: unknown = output.cost;
          if (costs !== undefined && day !== undefined && typeof cost === "number" && Number.isFinite(cost) && cost > 0) {
            await costs.sum.add(day, cost);
          }
          if ("failure" in output) {
            rule = modelFailureRule(output.failure);
          } else if (output.confidence >= model.threshold) {
            rule = modelKnockRule(output.confidence, model.threshold);
          } else {
            level = "quiet message";
            rule = modelQuietRule(output.confidence, model.threshold);
          }
        }
      }
    }
    const asked: Message = { level, identity, startTime, rule, text };
    if (level === "knock" || recording !== undefined) {
      steps = await store.steps(identity, startTime);
    }
    if (level === "knock" && steps.length > 0) {
      // An event with no step gets no value `steps`, as at the time limit.
      asked.steps = steps;
    }
    message = asked;
    await sendOrThrow(channel, asked);
  } catch (error) {
    await store.unmarkResult(identity, startTime);
    if (level !== undefined && rule !== undefined) {
      // The row stays: it holds the action that was asked, and the cost of a call already paid.
      // A failure of this write must not hide the failure that came first.
      await write(rule, level).catch(() => undefined);
    }
    throw error;
  }
  await write(message.rule, message.level);
  if (late !== undefined && (state === "closed" || state === "knocked")) {
    // The message is sent: a failure of this write reaches the caller, and nothing is unmarked.
    await late.record.lateResult({ at: late.now, identity, startTime, text, reason: message.rule });
  }
  return { state, message };
}
