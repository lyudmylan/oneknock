// The address of the hooks of Claude Code. It sits outside the core. The match of a session with an event
// is kept in a store of sessions.

import type { Channel } from "../core/channel.ts";
import type { EventStore } from "../core/event-store.ts";
import type { CostSum } from "../core/cost.ts";
import type { JudgementRecord } from "../core/judgement-record.ts";
import type { RejectionRecord } from "../core/rejection-record.ts";
import type { ModelSetting } from "../core/model.ts";
import type { Rule } from "../core/rule.ts";
import { judgeResult } from "../core/result.ts";
import { recordStep } from "../core/step.ts";
import { readHook } from "../format/claude-code.ts";
import { MemorySessionStore, type SessionMatch as Match, type SessionStore } from "../store/session.ts";

/** What the handler needs from the endpoint. */
export interface ClaudeCodeContext {
  channel: Channel;
  store: EventStore;
  model?: ModelSetting | undefined;
  costs?: CostSum | undefined;
  now?: (() => Date) | undefined;
  /** The record of the judgements, and the rules in force that its rows hold. */
  record?: JudgementRecord | undefined;
  rules?: readonly Rule[] | undefined;
  /** The record of the calls that name an unknown event and of late results. */
  rejections?: RejectionRecord | undefined;
  writeError: (line: string) => void;
}

/** The outcome of a call: `bad` is a refused call with its reason, `failed` is a failed send. */
export type HookOutcome = "accepted" | "failed" | { bad: string };

/** Reads the hook calls and keeps the sessions of the runs. */
export class ClaudeCodeHooks {
  private readonly sessions: SessionStore;

  constructor(sessions: SessionStore = new MemorySessionStore()) {
    this.sessions = sessions;
  }

  async handle(body: unknown, context: ClaudeCodeContext): Promise<HookOutcome> {
    const hook = readHook(body);
    if ("reason" in hook) {
      return { bad: hook.reason };
    }
    const { store, channel, model, costs, now, record, rules, rejections, writeError } = context;
    try {
      if (hook.kind === "prompt") {
        await this.sessions.unbind(hook.sessionId);
        const found = await this.find(hook.prompt, store);
        if (found === "many") {
          writeError("/claude-code: the prompt holds the identities of two or more open events, so it matches none");
        } else if (found === undefined) {
          writeError("/claude-code: the prompt holds no identity of an open event");
        } else {
          await this.sessions.bind(hook.sessionId, found);
        }
        return "accepted";
      }
      const match = await this.sessions.find(hook.sessionId);
      if (match === undefined) {
        writeError("/claude-code: the call comes from a session with no event");
        return "accepted";
      }
      if (hook.kind === "tool") {
        const known = await recordStep({ ...match, call: hook.call, output: hook.output }, store);
        if (!known) {
          await rejections?.unknownEventCall({
            at: now === undefined ? new Date() : now(),
            identity: match.identity,
            startTime: match.startTime,
            kind: "step",
          });
        }
        return "accepted";
      }
      if (hook.text === "") {
        writeError("/claude-code: the stop holds no text, so no result is sent");
        return "accepted";
      }
      const time = now === undefined ? new Date() : now();
      const judged = await judgeResult(
        { ...match, inconclusive: false, text: hook.text },
        channel,
        store,
        model,
        costs === undefined ? undefined : { sum: costs, now: time },
        record === undefined ? undefined : { record, rules: rules ?? [], now: time },
        rejections === undefined ? undefined : { record: rejections, now: time },
      );
      if (judged.state === "unknown") {
        await rejections?.unknownEventCall({ at: time, identity: match.identity, startTime: match.startTime, kind: "result" });
      }
      return "accepted";
    } catch {
      return "failed";
    }
  }

  /** The open event whose identity the prompt holds; "many" when the prompt holds two or more. */
  private async find(prompt: string, store: EventStore): Promise<Match | "many" | undefined> {
    // One identity with two start times is one event named twice: the last stored wins.
    const found = new Map<string, Match>();
    for (const event of await store.openEvents()) {
      if (event.identity !== "" && holdsWhole(prompt, event.identity)) {
        found.set(event.identity, { identity: event.identity, startTime: event.startTime });
      }
    }
    if (found.size > 1) return "many";
    return [...found.values()][0];
  }
}

// A letter or a digit of any script, `_` or `-`.
const identifierCharacter = /[\p{L}\p{N}_-]/u;

/** True when the text holds the identity with no identifier character on either side of it. */
function holdsWhole(text: string, identity: string): boolean {
  for (let at = text.indexOf(identity); at !== -1; at = text.indexOf(identity, at + 1)) {
    // By code point: a letter outside the basic plane is one character, not two halves.
    const before = Array.from(text.slice(0, at)).at(-1);
    const end = at + identity.length;
    const after = end < text.length ? String.fromCodePoint(text.codePointAt(end) ?? 0) : undefined;
    if (
      (before === undefined || !identifierCharacter.test(before)) &&
      (after === undefined || !identifierCharacter.test(after))
    ) {
      return true;
    }
  }
  return false;
}
