// The settings of the process, read from the environment.

export interface Settings {
  recordFile: string;
  port: number;
  host: string;
  /** The path of the configuration file of the team; without it the configuration holds the values of today. */
  configFile: string | undefined;
  /** The limit of the wait for a running check at the stop, in milliseconds. */
  stopWaitMs: number;
  /** The limit of the wait for the database at the start, in milliseconds; 0 gives one try only. */
  databaseWaitMs: number;
  /** The address of the PostgreSQL database; without it the stores live in memory. It may hold a password: never write it out. */
  databaseUrl: string | undefined;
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
  const configFile = env["ONEKNOCK_CONFIG_FILE"];
  const waitText = env["ONEKNOCK_STOP_WAIT_MS"];
  let stopWaitMs = 5000;
  if (waitText !== undefined && waitText !== "") {
    stopWaitMs = /^[0-9]+$/.test(waitText) ? Number(waitText) : Number.NaN;
    if (!Number.isSafeInteger(stopWaitMs)) {
      throw new Error(`ONEKNOCK_STOP_WAIT_MS is not a whole number of milliseconds: ${waitText}`);
    }
  }
  const databaseWaitText = env["ONEKNOCK_DATABASE_WAIT_MS"];
  let databaseWaitMs = 30000;
  if (databaseWaitText !== undefined && databaseWaitText !== "") {
    databaseWaitMs = /^[0-9]+$/.test(databaseWaitText) ? Number(databaseWaitText) : Number.NaN;
    if (!Number.isSafeInteger(databaseWaitMs)) {
      throw new Error(`ONEKNOCK_DATABASE_WAIT_MS is not a whole number of milliseconds: ${databaseWaitText}`);
    }
  }
  const host = env["ONEKNOCK_HOST"];
  const tokens = readTokens(env["ONEKNOCK_TOKENS"]);
  const databaseUrl = env["ONEKNOCK_DATABASE_URL"];
  return {
    recordFile,
    port,
    host: host === undefined || host === "" ? "127.0.0.1" : host,
    configFile: configFile === undefined || configFile === "" ? undefined : configFile,
    stopWaitMs,
    databaseWaitMs,
    databaseUrl: databaseUrl === undefined || databaseUrl === "" ? undefined : databaseUrl,
    tokens,
  };
}

/** The settings of the Bark channel; they never stand in the configuration file. */
export interface BarkSettings {
  deviceKey: string;
  /** The key of the encryption: text of 16 bytes. */
  key: string;
}

/** Reads the settings of the Bark channel. An error names the variable and never holds its value. */
export function readBarkSettings(env: Record<string, string | undefined>): BarkSettings {
  const deviceKey = env["ONEKNOCK_BARK_DEVICE_KEY"];
  if (deviceKey === undefined || deviceKey.trim() === "") {
    throw new Error("ONEKNOCK_BARK_DEVICE_KEY is not set: it holds the device key of the phone in the app Bark");
  }
  if (/\s/.test(deviceKey)) {
    throw new Error("ONEKNOCK_BARK_DEVICE_KEY has a space inside");
  }
  const key = env["ONEKNOCK_BARK_KEY"];
  if (key === undefined || key === "") {
    throw new Error("ONEKNOCK_BARK_KEY is not set: it holds the key of the encryption, 16 bytes, as set in the app Bark");
  }
  if (Buffer.byteLength(key, "utf8") !== 16) {
    throw new Error("ONEKNOCK_BARK_KEY is not 16 bytes long");
  }
  return { deviceKey, key };
}

/** The settings of the ntfy channel; they never stand in the configuration file. */
export interface NtfySettings {
  topic: string;
  /** The access token; absent when the server needs none. */
  token: string | undefined;
}

/** Reads the settings of the ntfy channel. An error names the variable and never holds its value. */
export function readNtfySettings(env: Record<string, string | undefined>): NtfySettings {
  const topic = env["ONEKNOCK_NTFY_TOPIC"];
  if (topic === undefined || topic === "") {
    throw new Error("ONEKNOCK_NTFY_TOPIC is not set: it holds the topic of the phone in the app ntfy");
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) {
    throw new Error("ONEKNOCK_NTFY_TOPIC is not a topic: it holds 1 to 64 letters, digits, underscores or hyphens");
  }
  const token = env["ONEKNOCK_NTFY_TOKEN"];
  if (token === undefined || token === "") {
    return { topic, token: undefined };
  }
  if (!/^[\x21-\x7e]+$/.test(token)) {
    throw new Error("ONEKNOCK_NTFY_TOKEN has a space or a character that a token does not allow");
  }
  return { topic, token };
}

/** Reads the API key of Jev. An error names the variable and never holds its value. */
export function readJevKey(env: Record<string, string | undefined>): string {
  const key = env["ONEKNOCK_JEV_API_KEY"];
  if (key === undefined || key === "") {
    throw new Error("ONEKNOCK_JEV_API_KEY is not set: it holds the API key of the service of Jev");
  }
  if (/[\s\x00-\x1f\x7f]/.test(key)) {
    throw new Error("ONEKNOCK_JEV_API_KEY has a space or a control character inside");
  }
  return key;
}

/** Reads the API key of the Claude API. An error names the variable and never holds its value. */
export function readClaudeKey(env: Record<string, string | undefined>): string {
  const key = env["ONEKNOCK_CLAUDE_API_KEY"];
  if (key === undefined || key === "") {
    throw new Error("ONEKNOCK_CLAUDE_API_KEY is not set: it holds the API key of the Claude API");
  }
  if (/[\s\x00-\x1f\x7f]/.test(key)) {
    throw new Error("ONEKNOCK_CLAUDE_API_KEY has a space or a control character inside");
  }
  return key;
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
