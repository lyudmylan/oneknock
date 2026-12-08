// The recording channel: it sends no push and writes each message as one line of JSON to a file.

import { constants } from "node:fs";
import { open, readFile } from "node:fs/promises";

import type { Channel, ChannelAnswer, Message } from "../core/channel.ts";

/** A channel that appends each message to a file, in the order of arrival. */
export class RecordingChannel implements Channel {
  private readonly path: string;

  constructor(path: string) {
    this.path = path;
  }

  /**
   * Appends the message to the file as one line of JSON, and answers "accepted" after the append. When the
   * signal is aborted before the write, it writes no line and throws the reason of the abort.
   */
  async send(message: Message, signal?: AbortSignal): Promise<ChannelAnswer> {
    signal?.throwIfAborted();
    // The open does not block: a named pipe with no reader fails at once with an error and holds no thread of
    // the process, so the process can end at its stop. A regular file opens as it did with `appendFile`.
    const file = await open(this.path, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NONBLOCK, 0o666);
    try {
      // The open can wait; a write whose caller stopped waiting meanwhile must not add a second line.
      signal?.throwIfAborted();
      await file.writeFile(`${JSON.stringify(message)}\n`, "utf8");
    } finally {
      await file.close();
    }
    return "accepted";
  }
}

/** Reads the messages of a recording file in the order of the lines. Returns an empty list when the file does not exist. */
export async function readMessages(path: string): Promise<Message[]> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
  // The record is evidence: a line that is not valid JSON is an error, never dropped.
  const messages: Message[] = [];
  text.split("\n").forEach((line, index) => {
    if (line === "") {
      return;
    }
    try {
      messages.push(JSON.parse(line) as Message);
    } catch {
      throw new Error(`${path}: line ${index + 1} is not valid JSON`);
    }
  });
  return messages;
}
