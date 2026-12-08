// The Bark channel: a push to an iPhone through the app Bark. The content of each push is encrypted with a
// key that only the phone holds, so the server of Bark sees no text of the result and no step.

import { createCipheriv, randomInt } from "node:crypto";

import type { Channel, ChannelAnswer, Message } from "../core/channel.ts";

/** The public server of Bark. */
export const DEFAULT_BARK_SERVER = "https://api.day.app";

/**
 * The largest size of the plain content of one push, in bytes of its JSON. The documents of Bark give no
 * limit. Base64 grows the content by a third, so the encrypted push stays under the 4096 bytes that the
 * phone system allows for a push.
 */
export const MAX_PLAIN_BYTES = 2500;

export interface BarkOptions {
  /** The address of the Bark server, without the path. */
  server: string;
  /** The device key of the phone. It stays in plain text in the push, as the server needs it. */
  deviceKey: string;
  /** The key of the encryption: text of 16 bytes, which is also set in the app. */
  key: string;
}

/** The two levels of the Bark protocol; the one line of this file that holds the word of a level. */
const LEVELS = { knock: "critical", quiet: "passive" } as const;

/** The fields of a push before the encryption. */
interface Plain {
  title: string;
  body: string;
  level: (typeof LEVELS)[keyof typeof LEVELS];
  group: string;
  call?: string;
}

const IV_CHARACTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function newIv(): string {
  let iv = "";
  for (let index = 0; index < 16; index += 1) {
    iv += IV_CHARACTERS[randomInt(IV_CHARACTERS.length)];
  }
  return iv;
}

function size(plain: Plain): number {
  return Buffer.byteLength(JSON.stringify(plain), "utf8");
}

/** The longest prefix of the text that makes `fits` true; it never splits a pair of surrogates. */
function longestPrefix(text: string, fits: (prefix: string) => boolean): string {
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(text.slice(0, middle))) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  let prefix = text.slice(0, low);
  const last = prefix.charCodeAt(prefix.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) {
    prefix = prefix.slice(0, -1);
  }
  return prefix;
}

function formatStep(step: { call: string; output: string }, index: number): string {
  return `step ${index + 1}: ${step.call}\n${step.output}`;
}

const join = (parts: string[]): string => parts.filter((part) => part !== "").join("\n\n");

/** Builds the plain content of the push, and cuts the evidence when it is over the limit. */
export function buildPlain(message: Message): Plain {
  const knock = message.level === "knock";
  const head = `event ${message.identity} (${message.startTime}), rule: ${message.rule}`;
  const text = message.text ?? "";
  const stepTexts = (message.steps ?? []).map(formatStep);
  const plain = (title: string, body: string): Plain => ({
    title,
    body,
    level: knock ? LEVELS.knock : LEVELS.quiet,
    group: "oneknock",
    ...(knock ? { call: "1" } : {}),
  });
  const title = knock ? "oneknock: a knock" : "oneknock: a quiet message";
  const whole = plain(title, join([head, text, ...stepTexts]));
  if (size(whole) <= MAX_PLAIN_BYTES) {
    return whole;
  }
  const cutTitle = `${title} (cut)`;
  // The steps go first: as many whole steps as fit, in the order of arrival.
  for (let kept = stepTexts.length - 1; kept >= 0; kept -= 1) {
    const note = `[cut: ${stepTexts.length - kept} of ${stepTexts.length} steps left out]`;
    const candidate = plain(cutTitle, join([head, text, ...stepTexts.slice(0, kept), note]));
    if (size(candidate) <= MAX_PLAIN_BYTES) {
      return candidate;
    }
  }
  // Then the text of the result.
  const textNote = stepTexts.length > 0 ? "[cut: the text is cut and the steps are left out]" : "[cut: the text is cut]";
  const withText = (prefix: string): Plain => plain(cutTitle, join([head, prefix === "" ? "" : `${prefix}…`, textNote]));
  const cutText = longestPrefix(text, (prefix) => size(withText(prefix)) <= MAX_PLAIN_BYTES);
  if (size(withText(cutText)) <= MAX_PLAIN_BYTES) {
    return withText(cutText);
  }
  // The last resort: the head itself is over the limit.
  const all = join([head, text, ...stepTexts]);
  const note = "\n\n[cut]";
  const prefix = longestPrefix(all, (value) => size(plain(cutTitle, `${value}…${note}`)) <= MAX_PLAIN_BYTES);
  return plain(cutTitle, `${prefix}…${note}`);
}

/** Encrypts with AES-128-CBC (PKCS7), the way the documents of Bark describe, and returns Base64. */
export function encrypt(plainText: string, key: string, iv: string): string {
  const cipher = createCipheriv("aes-128-cbc", Buffer.from(key, "utf8"), Buffer.from(iv, "utf8"));
  return Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]).toString("base64");
}

/** A channel that sends each message as an encrypted push to the Bark server. */
export class BarkChannel implements Channel {
  private readonly options: BarkOptions;

  constructor(options: BarkOptions) {
    this.options = options;
  }

  /** "accepted" for a status 2xx; "failed" for each other status, for a network error and for an aborted signal. */
  async send(message: Message, signal?: AbortSignal): Promise<ChannelAnswer> {
    const iv = newIv();
    const ciphertext = encrypt(JSON.stringify(buildPlain(message)), this.options.key, iv);
    const url = `${this.options.server.replace(/\/+$/, "")}/push`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        // An aborted signal ends the request, so a push that passed its time limit is not delivered late.
        ...(signal === undefined ? {} : { signal }),
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({ device_key: this.options.deviceKey, ciphertext, iv }),
      });
    } catch {
      return "failed";
    }
    // The body of the answer is not read; the status is the answer.
    await response.body?.cancel().catch(() => undefined);
    return response.status >= 200 && response.status < 300 ? "accepted" : "failed";
  }
}
