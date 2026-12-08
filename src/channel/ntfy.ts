// The ntfy channel: a push to an Android phone through the app ntfy. ntfy does not encrypt the content, so
// the server and the network see each push. A push holds a short text with no evidence: the event, the
// level and the reason of the judgement, and never the text of a result or a step.

import type { Channel, ChannelAnswer, Message } from "../core/channel.ts";

/** The public server of ntfy. */
export const DEFAULT_NTFY_SERVER = "https://ntfy.sh";

/** The priorities of the ntfy protocol: 5 is the highest (sound, vibration, pop-over); 2 makes no sound. */
export const PRIORITY = { knock: 5, quiet: 2 } as const;

export interface NtfyOptions {
  /** The address of the ntfy server, without the path. */
  server: string;
  /** The topic of the phone. On the public server its name works as a password. */
  topic: string;
  /** The access token; absent when the server needs none. */
  token?: string | undefined;
}

/** The short text of a push: the event, the level and the reason. It never holds `text` or `steps`. */
export function buildPush(message: Message, topic: string): { topic: string; title: string; message: string; priority: number } {
  const knock = message.level === "knock";
  const level = knock ? "a knock" : "a quiet message";
  return {
    topic,
    title: `oneknock: ${level}`,
    message: `event ${message.identity} (${message.startTime}), level: ${level}, rule: ${message.rule}`,
    priority: knock ? PRIORITY.knock : PRIORITY.quiet,
  };
}

/** A channel that sends each message as a short push to the ntfy server. */
export class NtfyChannel implements Channel {
  private readonly options: NtfyOptions;

  constructor(options: NtfyOptions) {
    this.options = options;
  }

  /** "accepted" for a status 2xx; "failed" for each other status, for a network error and for an aborted signal. */
  async send(message: Message, signal?: AbortSignal): Promise<ChannelAnswer> {
    const headers: Record<string, string> = { "content-type": "application/json; charset=utf-8" };
    if (this.options.token !== undefined && this.options.token !== "") {
      headers["authorization"] = `Bearer ${this.options.token}`;
    }
    let response: Response;
    try {
      response = await fetch(`${this.options.server.replace(/\/+$/, "")}/`, {
        method: "POST",
        // An aborted signal ends the request, so a push that passed its time limit is not delivered late.
        ...(signal === undefined ? {} : { signal }),
        // A redirect is not followed: it would turn the POST into a GET and could answer 200 with no push.
        redirect: "manual",
        headers,
        body: JSON.stringify(buildPush(message, this.options.topic)),
      });
    } catch {
      return "failed";
    }
    // The body of the answer is not read; the status is the answer.
    await response.body?.cancel().catch(() => undefined);
    return response.status >= 200 && response.status < 300 ? "accepted" : "failed";
  }
}
