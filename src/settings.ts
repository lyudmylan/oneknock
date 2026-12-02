// The settings of the process, read from the environment.

export interface Settings {
  recordFile: string;
  port: number;
  host: string;
  timeLimitSeconds: number;
  /** The limit of the wait for a running check at the stop, in milliseconds. */
  stopWaitMs: number;
  /** The tokens that oneknock knows. Each one belongs to the first team. */
  tokens: string[];
}

/** Reads the settings from the given environment. Throws an error that names the variable when one is wrong. */
export function readSettings(env: Record<string, string | undefined>): Settings {
  const recordFile = env["ONEKNOCK_RECORD_FILE"];
  if (recordFile === undefined || recordFile === "") {
    throw new Error(
      "ONEKNOCK_RECORD_FILE is not set: it holds the path of the file of the recording channel",
    );
  }
  const portText = env["ONEKNOCK_PORT"];
  let port = 8080;
  if (portText !== undefined && portText !== "") {
    port = /^[0-9]+$/.test(portText) ? Number(portText) : Number.NaN;
    if (!Number.isInteger(port) || port > 65535) {
      throw new Error(`ONEKNOCK_PORT is not a port: ${portText}`);
    }
  }
  const limitText = env["ONEKNOCK_TIME_LIMIT_SECONDS"];
  let timeLimitSeconds = 600;
  if (limitText !== undefined && limitText !== "") {
    timeLimitSeconds = /^[0-9]+$/.test(limitText) ? Number(limitText) : Number.NaN;
    if (!Number.isInteger(timeLimitSeconds) || timeLimitSeconds < 1 || timeLimitSeconds > 86400) {
      throw new Error(
        `ONEKNOCK_TIME_LIMIT_SECONDS is not a number of seconds from 1 to 86400: ${limitText}`,
      );
    }
  }
  const waitText = env["ONEKNOCK_STOP_WAIT_MS"];
  let stopWaitMs = 5000;
  if (waitText !== undefined && waitText !== "") {
    stopWaitMs = /^[0-9]+$/.test(waitText) ? Number(waitText) : Number.NaN;
    if (!Number.isSafeInteger(stopWaitMs)) {
      throw new Error(`ONEKNOCK_STOP_WAIT_MS is not a whole number of milliseconds: ${waitText}`);
    }
  }
  const host = env["ONEKNOCK_HOST"];
  const tokens = readTokens(env["ONEKNOCK_TOKENS"]);
  return {
    recordFile,
    port,
    host: host === undefined || host === "" ? "127.0.0.1" : host,
    timeLimitSeconds,
    stopWaitMs,
    tokens,
  };
}

const MIN_TOKEN_LENGTH = 16;

/** Reads the list of tokens. An error names the variable and never holds a token. */
function readTokens(text: string | undefined): string[] {
  const tokens = (text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  if (tokens.length === 0) {
    throw new Error("ONEKNOCK_TOKENS is not set: it holds the tokens that oneknock knows, separated by commas");
  }
  if (tokens.some((token) => token.length < MIN_TOKEN_LENGTH || /\s/.test(token))) {
    throw new Error(
      `ONEKNOCK_TOKENS holds a token that is shorter than ${MIN_TOKEN_LENGTH} characters or has a space inside`,
    );
  }
  return tokens;
}
