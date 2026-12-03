// The address of the hooks of Claude Code. It sits outside the core. The match of a session with an event
// is kept in memory, until the record store exists.

import type { Channel } from "../core/channel.ts";
import type { EventStore } from "../core/event-store.ts";
import { judgeResult } from "../core/result.ts";
import { recordStep } from "../core/step.ts";
import { readHook } from "../format/claude-code.ts";

interface Match {
  identity: string;
  startTime: string;
}

/** What the handler needs from the endpoint. */
export interface ClaudeCodeContext {
  channel: Channel;
  store: EventStore;
  writeError: (line: string) => void;
}

/** The outcome of a call: `bad` is a refused call with its reason, `failed` is a failed send. */
export type HookOutcome = "accepted" | "failed" | { bad: string };

/** Reads the hook calls and keeps the sessions of the runs. */
export class ClaudeCodeHooks {
  private readonly sessions = new Map<string, Match>();

  async handle(body: unknown, context: ClaudeCodeContext): Promise<HookOutcome> {
    const hook = readHook(body);
    if ("reason" in hook) {
      return { bad: hook.reason };
    }
    const { store, channel, writeError } = context;
    try {
      if (hook.kind === "prompt") {
        this.sessions.delete(hook.sessionId);
        const found = await this.find(hook.prompt, store);
        if (found === undefined) {
          writeError("/claude-code: the prompt holds no identity of an open event");
        } else {
          this.sessions.set(hook.sessionId, found);
        }
        return "accepted";
      }
      const match = this.sessions.get(hook.sessionId);
      if (match === undefined) {
        writeError("/claude-code: the call comes from a session with no event");
        return "accepted";
      }
      if (hook.kind === "tool") {
        await recordStep({ ...match, call: hook.call, output: hook.output }, store);
        return "accepted";
      }
      if (hook.text === "") {
        writeError("/claude-code: the stop holds no text, so no result is sent");
        return "accepted";
      }
      await judgeResult({ ...match, inconclusive: false, text: hook.text }, channel, store);
      return "accepted";
    } catch {
      return "failed";
    }
  }

  /** The open event whose identity the prompt holds. The longest identity wins, then the last stored. */
  private async find(prompt: string, store: EventStore): Promise<Match | undefined> {
    let best: Match | undefined;
    for (const event of await store.openEvents()) {
      if (event.identity === "" || !holdsWhole(prompt, event.identity)) {
        continue;
      }
      if (best === undefined || event.identity.length >= best.identity.length) {
        best = { identity: event.identity, startTime: event.startTime };
      }
    }
    return best;
  }
}

const identifierCharacter = /[\p{L}\p{N}_-]/u;

/** True when the text holds the identity with no identifier character on either side of it. */
function holdsWhole(text: string, identity: string): boolean {
  for (let at = text.indexOf(identity); at !== -1; at = text.indexOf(identity, at + 1)) {
    const before = text[at - 1];
    const after = text[at + identity.length];
    if (
      (before === undefined || !identifierCharacter.test(before)) &&
      (after === undefined || !identifierCharacter.test(after))
    ) {
      return true;
    }
  }
  return false;
}
