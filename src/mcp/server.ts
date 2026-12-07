// The MCP server: two tools for a coding agent of a team. It sits outside the core, behind the endpoint, which
// checks the token before it calls this file. Each call gets its own server and its own stateless transport.

import { randomBytes, randomUUID } from "node:crypto";

import { fromJsonSchema, McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";

import type { Channel } from "../core/channel.ts";
import type { Event } from "../core/event.ts";
import type { EventStore } from "../core/event-store.ts";
import { judgeEvent } from "../core/judge.ts";
import type { Recording } from "../core/judgement-record.ts";
import type { Rule } from "../core/rule.ts";
import { FIRST_TEAM } from "../store/postgres.ts";
import type { StoredRow } from "../store/judgement-record.ts";
import { hashToken, SENDERS, type Sender, type TokenStore } from "../store/token-store.ts";

/** The read of the stored judgements of one event: the rows of one team, in the order of their writing. */
export interface JudgementReader {
  /** The team whose rows this reader gives. */
  readonly team: string;
  rowsOfEvent(identity: string, startTime: string): Promise<StoredRow[]>;
}

/** What the tools need. */
export interface McpOptions {
  rules: readonly Rule[];
  channel: Channel;
  store: EventStore;
  /** The record that the judgement of a test event is written to. Without it nothing is recorded. */
  recording?: Recording;
  /** The read of the record. Without it the tool answers that no judgement is stored. */
  reader?: JudgementReader;
  /** The team of the token of the call. Without it the first team. */
  team?: string;
  /** The store of tokens. Without it the tool that makes a token answers that it needs a database. */
  tokens?: TokenStore;
  now?: () => Date;
}

/** The address of the MCP server on the endpoint. */
export const MCP_PATH = "/mcp";

/** The word that each identity of a test event starts with, so the message says that it is a test. */
export const TEST_PREFIX = "test-";

const MAX_IDENTITY_LENGTH = 100;

const sendSchema = fromJsonSchema<{ identity?: string }>({
  type: "object",
  properties: {
    identity: {
      type: "string",
      minLength: 1,
      maxLength: MAX_IDENTITY_LENGTH,
      description: "A name for this test. Optional. oneknock puts the word test before it. Without it oneknock makes a new name.",
    },
  },
  additionalProperties: false,
});

const readSchema = fromJsonSchema<{ identity: string; startTime: string }>({
  type: "object",
  properties: {
    identity: { type: "string", minLength: 1, description: "The identity of the event." },
    startTime: { type: "string", minLength: 1, description: "The start time of the event, as it was sent with the event." },
  },
  required: ["identity", "startTime"],
  additionalProperties: false,
});

const tokenSchema = fromJsonSchema<{ sender: Sender }>({
  type: "object",
  properties: {
    sender: {
      type: "string",
      enum: [...SENDERS],
      description: "The sender of the team that gets the token: detector (the system that sends the events) or agent (the agent that sends the results).",
    },
  },
  required: ["sender"],
  additionalProperties: false,
});

function text(value: unknown): { content: Array<{ type: "text"; text: string }> } {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

/** Builds the test event: it is urgent and open, and its start time is the time of the call. */
export function buildTestEvent(identity: string | undefined, at: Date): Event {
  return {
    state: "open",
    identity: `${TEST_PREFIX}${identity ?? randomUUID()}`,
    startTime: at.toISOString(),
    urgent: true,
  };
}

function build(options: McpOptions): McpServer {
  const server = new McpServer({ name: "oneknock", version: "0.0.0" });
  server.registerTool(
    "send_test_event",
    {
      title: "Send a test event",
      description:
        "Sends one urgent test event to oneknock, the way a real event goes, so the person sees that the channel works. " +
        "The identity in the message starts with test-, and a channel that prints the identity shows it. Each call sends a new event. Answers with the level of the message " +
        "(null when no rule asked for one) and the identity that it used.",
      inputSchema: sendSchema,
    },
    async ({ identity }) => {
      const event = buildTestEvent(identity, (options.now ?? (() => new Date()))());
      const arrivedAt = new Date(event.startTime);
      try {
        const message = await judgeEvent(event, options.rules, options.channel, options.store, arrivedAt, options.recording);
        return text({ level: message?.level ?? null, identity: event.identity, startTime: event.startTime });
      } catch {
        return { ...text({ error: "the test event failed" }), isError: true };
      }
    },
  );
  server.registerTool(
    "read_judgement",
    {
      title: "Read the judgements of an event",
      description:
        "Gives the stored judgements of one event of your team, in the order of their time. Each one holds the moment " +
        "(event, result or time limit), the time, the rule that decided, the action (knock, quiet message or none), and " +
        "the number and the cost of the model when the judgement has them. An event with no judgement gives an empty list.",
      inputSchema: readSchema,
    },
    async ({ identity, startTime }) => {
      if (options.reader === undefined) {
        return text({ stored: false, message: "no judgement is stored: this oneknock has no database", judgements: [] });
      }
      // A token of another team reads no row of the team of the reader.
      if (options.reader.team !== (options.team ?? FIRST_TEAM)) {
        return text({ stored: true, judgements: [] });
      }
      const rows = await options.reader.rowsOfEvent(identity, startTime);
      const judgements = [...rows]
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .map((row) => ({
          moment: row.moment,
          at: row.at.toISOString(),
          rule: row.rule,
          action: row.action,
          ...(row.confidence === null ? {} : { confidence: row.confidence }),
          ...(row.cost === null ? {} : { cost: row.cost }),
        }));
      return text({ stored: true, judgements });
    },
  );
  server.registerTool(
    "create_token",
    {
      title: "Make a token for a sender",
      description:
        "Makes a new token for one sender of your team, the detector or the agent, and gives it in this answer one time: " +
        "oneknock stores its hash only, so a later call cannot read it again. Each valid token of the team can make a token for the team. " +
        "The tool needs the database of oneknock.",
      inputSchema: tokenSchema,
    },
    async ({ sender }) => {
      if (options.tokens === undefined) {
        return { ...text({ error: "create_token needs a database: this oneknock has no database" }), isError: true };
      }
      const team = options.team ?? FIRST_TEAM;
      const token = randomBytes(32).toString("base64url");
      try {
        await options.tokens.forTeam(team).add(hashToken(token), sender, (options.now ?? (() => new Date()))());
      } catch {
        return { ...text({ error: "the token was not made" }), isError: true };
      }
      return text({ token, team, sender });
    },
  );
  return server;
}

/** Serves one call of the protocol. The caller has checked the token. */
export async function handleMcp(request: Request, options: McpOptions): Promise<Response> {
  const server = build(options);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
