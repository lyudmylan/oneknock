// The tries of a channel: a wrapper that sends a message again when the channel fails, as many times as the
// team sets, and that gives up on a write that passes its time limit. The core sees one message and one answer.

import type { Channel, ChannelAnswer, Message } from "../core/channel.ts";
import type { RejectionRecord } from "../core/rejection-record.ts";

/** The settings of the tries, which come from the configuration of the team. */
export interface RetryOptions {
  /** The number of tries for one message; one means no second try. */
  tries: number;
  /** The wait between two tries, in milliseconds. */
  waitMs: number;
  /** The time limit of one write, in milliseconds. */
  timeLimitMs: number;
  /** Takes one line for each failed try. */
  writeError: (line: string) => void;
  /** The wait between two tries; the tests replace it. */
  sleep?: (ms: number) => Promise<void>;
  /** The record that gets one row for each try. Without it nothing is recorded. */
  record?: Pick<RejectionRecord, "pushTry">;
  /** Gives the time of a try. Without it the wrapper reads the clock. */
  now?: () => Date;
}

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** One write with a time limit: "accepted", "failed", or the error that is the reason of the failure. */
async function tryOnce(channel: Channel, message: Message, timeLimitMs: number): Promise<ChannelAnswer | Error> {
  let timer: NodeJS.Timeout | undefined;
  // Each try has its own signal, so the abort of one try never reaches the next one.
  const controller = new AbortController();
  const limit = new Promise<Error>((resolve) => {
    timer = setTimeout(() => {
      const error = new Error(`the write passed its time limit of ${timeLimitMs} ms`);
      // The signal tells the channel to stop the write, so a dropped write that lands late adds no second copy.
      controller.abort(error);
      resolve(error);
    }, timeLimitMs);
  });
  // A write that is still open at the limit is dropped; its late answer, or its late error, is ignored.
  const write = (async (): Promise<ChannelAnswer | Error> => {
    try {
      return await channel.send(message, controller.signal);
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  })();
  try {
    return await Promise.race([write, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** A channel that holds the tries, the wait and the time limit around another channel. */
export class RetryChannel implements Channel {
  private readonly inner: Channel;
  private readonly options: RetryOptions;

  constructor(inner: Channel, options: RetryOptions) {
    this.inner = inner;
    this.options = options;
  }

  /** Tries the write up to the number of tries. After an "accepted" it makes no more tries. */
  async send(message: Message): Promise<ChannelAnswer> {
    const { tries, waitMs, timeLimitMs, writeError } = this.options;
    const sleep = this.options.sleep ?? realSleep;
    const { record } = this.options;
    for (let attempt = 1; attempt <= tries; attempt += 1) {
      const answer = await tryOnce(this.inner, message, timeLimitMs);
      if (record !== undefined) {
        // A throw would make the core unmark a message that was sent, so a failed write gives a line instead.
        try {
          await record.pushTry({
            at: this.options.now === undefined ? new Date() : this.options.now(),
            message: {
              level: message.level,
              identity: message.identity,
              startTime: message.startTime,
              text: message.text ?? null,
              steps: message.steps === undefined ? null : structuredClone(message.steps),
            },
            attempt,
            answer: answer === "accepted" ? "accepted" : "failed",
          });
        } catch {
          writeError(`channel try ${attempt} of ${tries} for event ${message.identity} (${message.startTime}) was not recorded`);
        }
      }
      if (answer === "accepted") {
        return "accepted";
      }
      const reason = answer === "failed" ? "the channel answered failed" : answer.message;
      // No text of the result goes into the line.
      writeError(
        `channel try ${attempt} of ${tries} failed for event ${message.identity} (${message.startTime}): ${reason}`,
      );
      if (attempt < tries) {
        await sleep(waitMs);
      }
    }
    return "failed";
  }
}
