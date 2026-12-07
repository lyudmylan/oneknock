// The start of oneknock as one process: `node src/main.ts`.

import type { AddressInfo } from "node:net";

import type { Channel } from "./core/channel.ts";
import { BarkChannel } from "./channel/bark.ts";
import { NtfyChannel } from "./channel/ntfy.ts";
import { RecordingChannel } from "./channel/recording.ts";
import { RetryChannel } from "./channel/retry.ts";
import { readConfiguration, type Configuration } from "./configuration.ts";
import { MemoryCostSum } from "./cost/memory.ts";
import { PostgresCostSum } from "./cost/postgres.ts";
import type { CostSum } from "./core/cost.ts";
import type { JudgementRecord, Recording } from "./core/judgement-record.ts";
import { PostgresJudgementRecord } from "./store/judgement-record.ts";
import type { RejectionRecord } from "./core/rejection-record.ts";
import { PostgresRejectionRecord } from "./store/rejection-record.ts";
import { judgeTimeLimit } from "./core/time-limit.ts";
import { createEndpoint } from "./http/endpoint.ts";
import type { JudgementReader } from "./mcp/server.ts";
import { readBarkSettings, readClaudeKey, readJevKey, readNtfySettings, readSettings, type Settings } from "./settings.ts";
import type { EventStore } from "./core/event-store.ts";
import { PostgresTokenStore, type TokenStore } from "./store/token-store.ts";
import { MemoryEventStore } from "./store/memory.ts";
import { PostgresEventStore, PostgresSessionStore, type Pool } from "./store/postgres.ts";
import { MemorySessionStore, type SessionStore } from "./store/session.ts";
import { connectPostgresWithWait } from "./store/wait.ts";
import { startTimeLimitChecks, waitForChecks } from "./time-limit-checks.ts";

let settings: Settings;
let configuration: Configuration;
let inner: Channel;
try {
  settings = readSettings(process.env);
  configuration = readConfiguration(settings.configFile);
  if (configuration.modelKind === "jev") {
    // The API key is a setting of the process, never of the file; a wrong key ends the process here.
    readJevKey(process.env);
  }
  if (configuration.modelKind === "claude") {
    // The API key is a setting of the process, never of the file; a wrong key ends the process here.
    readClaudeKey(process.env);
  }
  if (configuration.channel.kind === "bark") {
    // The device key and the key of the encryption are settings of the process, never of the file.
    inner = new BarkChannel({ server: configuration.channel.server, ...readBarkSettings(process.env) });
  } else if (configuration.channel.kind === "ntfy") {
    // The topic and the token are settings of the process, never of the file.
    inner = new NtfyChannel({ server: configuration.channel.server, ...readNtfySettings(process.env) });
  } else {
    inner = new RecordingChannel(settings.recordFile);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

// With the address of a database the stores live in PostgreSQL; a database that stays unreachable for the limit of the wait ends the process here.
let store: EventStore = new MemoryEventStore();
let sessions: SessionStore = new MemorySessionStore();
let pool: Pool | undefined;
// With no database nothing is recorded, and the sum of the cost lives in memory.
let record: JudgementRecord | undefined;
let reader: JudgementReader | undefined;
let rejections: RejectionRecord | undefined;
let tokenStore: TokenStore | undefined;
let costs: CostSum = new MemoryCostSum();
if (settings.databaseUrl !== undefined) {
  try {
    pool = await connectPostgresWithWait(settings.databaseUrl, settings.databaseWaitMs);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  store = new PostgresEventStore(pool);
  sessions = new PostgresSessionStore(pool);
  const postgresRecord = new PostgresJudgementRecord(pool);
  record = postgresRecord;
  reader = postgresRecord;
  rejections = new PostgresRejectionRecord(pool);
  tokenStore = new PostgresTokenStore(pool);
  // The sum of the day comes from the rows of the record, so it survives a restart.
  costs = new PostgresCostSum(pool);
}
// Each try gives one line to the error output when it fails, and, with a database, one row of the record.
const channel = new RetryChannel(inner, {
  tries: configuration.channelTries,
  waitMs: configuration.channelWaitMs,
  timeLimitMs: configuration.channelTimeLimitMs,
  writeError: (line) => console.error(line),
  ...(rejections === undefined ? {} : { record: rejections }),
});
const server = createEndpoint({
  rules: configuration.rules,
  channel,
  store,
  sessions,
  formats: configuration.formats,
  ...(configuration.model === undefined
    ? {}
    : {
        model: {
          ...configuration.model,
          knowledge: configuration.knowledge,
          costLimitPerDay: configuration.costLimitPerDay,
        },
      }),
  costs,
  ...(record === undefined ? {} : { record }),
  ...(reader === undefined ? {} : { reader }),
  ...(rejections === undefined ? {} : { rejections }),
  tokens: settings.tokens,
  ...(tokenStore === undefined ? {} : { tokenStore }),
});

// The time limits are in the store, so a check each second holds no state of its own.
const stopChecks = startTimeLimitChecks(
  1000,
  (time) =>
    judgeTimeLimit(
      time,
      configuration.timeLimitSeconds,
      channel,
      store,
      record === undefined ? undefined : ({ record, rules: configuration.rules } satisfies Recording),
    ),
  (line) => console.error(line),
);

server.listen(settings.port, settings.host, () => {
  const { address, port } = server.address() as AddressInfo;
  const host = address.includes(":") ? `[${address}]` : address;
  console.log(`oneknock listens on http://${host}:${port}`);
});

// A check that never ends does not keep the process alive: the wait has a limit, which the settings give.
let stopping = false;

function stop(): void {
  if (stopping) {
    return;
  }
  stopping = true;
  // The limit starts at the call of `stop`.
  const waited = waitForChecks(stopChecks(), settings.stopWaitMs);
  server.close(() => {
    void waited.then(() => pool?.end().catch(() => {})).then(() => process.exit(0));
  });
  server.closeAllConnections();
}

process.on("SIGTERM", stop);
process.on("SIGINT", stop);
