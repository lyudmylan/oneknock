# Intent: the MCP server gives a coding agent a test event and a judgement

Work item: #113. Approval: a person merges the change request that adds this file.

## Goal

A coding agent of the team calls two tools of oneknock through its MCP server: it sends a test event, and it reads a judgement.

## In scope

- An MCP server in the process of oneknock, at one address of the HTTP endpoint (`/mcp`), in `src/mcp/server.ts`, with the
  package `@modelcontextprotocol/server` 2.4.0, which the package file already names. This work item changes no package
  file. The server uses `McpServer`, `registerTool` and a transport of the package with `handleRequest(req: Request)`. The adapter
  for the HTTP server of Node is not in the repository, so `src/http/endpoint.ts` changes an `IncomingMessage` into a `Request` and a
  `Response` back into the answer of Node itself, in a small function outside the core.
- Each call to the address has a token, as each other call to oneknock has: the same check of the header `Authorization: Bearer`,
  the same tokens, the same answer 401 with `www-authenticate`, the same line to `writeError` and the same row of a rejected call
  (the method, the path and the reason; never a token). The check runs before the MCP server reads the body.
- The tool `send_test_event`: it takes the input that its schema names (an identity of the test, optional; without it the tool makes one that
  holds the word "test") and sends one event the normal way of an event: it goes through `judgeEvent` with the rules, the channel,
  the store and the record of the endpoint. The event is urgent and its start time is the time of the call, so it is never a repeat of
  an earlier test, and the person sees one message on the channel. The message says that it is a test: its identity begins with `test-`. The message comes from
  the code that builds the test event; it is not a rule of a use case in the core, and the core gets no change that names the test.
  The tool answers with the level of the message and the identity that it used.
- The tool `read_judgement`: input is the identity and the start time of one event. It gives the stored judgements of this
  event, in the order of their time, with the moment, the time, the rule that decided, the action, and the number and the cost when the
  row has them. It reads the rows of the team of the token only. Today the first version has one team, so the read names that team in the store
  (as the other reads of the record do), and the interface of the read is the one that `JudgementRecord` already has (`rowsOfEvent`)
  or a method of the same kind on the interface; the core imports nothing of the SDK. With no record (no database) the tool answers
  that no judgement is stored, with no error. An event that has no row gives an empty list.
- Each tool has a description and a schema for its input (a JSON schema through `fromJsonSchema` of the package, because `zod` is not a direct dependency and this work item changes no package file), so an agent calls it with no other document. A call with a faulty
  input gets the error of the protocol for a tool, and no message is sent.
- `src/main.ts` passes what the server needs to the endpoint; the server is built in the process of oneknock, with no new setting.
- The tests call the tools through the protocol (a client of the package `@modelcontextprotocol/client` is not in the repository, so the tests send
  the JSON-RPC calls with `fetch` to the address of a started endpoint, with the headers that the transport needs).
- The product test: no new scenario. The runner `product-test/run.ts` sends each call with the header `authorization` only, with no `content-type`
  and no `accept`, and reads the status and not the body; the transport of the MCP server needs the two headers, so the runner cannot send a call of
  the protocol. A change of the runner is out of this work item. The tests of the process show the tool instead. The scenario
  `product-test/scenarios/01-urgent-event-knock.json` must still pass: the endpoint judges and knocks as before.
- The documents: `README.md` says how a coding agent connects (the address `<host>/mcp`, the header with the token, the example for Claude Code
  with `claude mcp add --transport http`, and the names of the two tools); `docs/architecture.md`, row "MCP server", says what exists
  (the two tools, the file, the check of the token, the choice of the Request and Response adapter, and that the tool for a token and a tool for the
  result of an agent come later) and changes its status from "planned"; `docs/product.md` names the MCP server in "Parts" with the two tools.

## Out of scope

- The tool that gives a token: the next work item.
- A tool for the result of an agent that has no hooks (#23).
- A way to connect through the standard input and output.
- A login with OAuth.
- A change of the product test runner, and any change to `charter.toml`, `.github/**`, `package.json`, `pnpm-lock.yaml` or `intents/**`.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. A call to `/mcp` with no token or with an unknown token gets 401, one line to `writeError`, and one row of a rejected call; the body is not read.
   test: `tests/mcp/server.test.ts::a call with no valid token is rejected and recorded`
2. The server lists the two tools, each with a description and a schema for its input.
   test: `tests/mcp/server.test.ts::the server lists the two tools with a description and a schema`
3. The tool that sends a test event gives one message to the channel, and the identity of the message begins with `test-`, so it says that it is a test.
   test: `tests/mcp/server.test.ts::the test event gives one message that says it is a test`
4. Two calls of the tool give two messages, and neither is a repeat of the other.
   test: `tests/mcp/server.test.ts::two test events give two messages`
5. The tool that reads a judgement gives the stored judgements of one event, in the order of their time.
   test: `tests/mcp/server.test.ts::the judgements of an event are read in order`
6. The read gives the rows of the team of the token only, and no row of another team.
   test: `tests/mcp/server.test.ts::the read gives no row of another team`
7. An event with no row gives an empty list, and a server with no record says that no judgement is stored.
   test: `tests/mcp/server.test.ts::an unknown event and a missing record give no judgement`
8. A call with a faulty input gets an error of the protocol, and no message is sent.
   test: `tests/mcp/server.test.ts::a faulty input gives an error and no message`
9. The other addresses of the endpoint work as before.
   test: `tests/http/endpoint.test.ts::the other addresses are unchanged by the MCP address`
10. The process of oneknock serves the tools at `/mcp` with a token from its settings.
    test: `tests/process.test.ts::oneknock serves the MCP tools with a token`
11. The README, `docs/architecture.md` and `docs/product.md` describe the connection and the server. The text checks of the contract look only for
    forbidden text, so this test checks the content.
    test: `tests/mcp/documents.test.ts::the documents describe the MCP server`
12. The quality checks pass, and the product test still passes with its existing scenarios.
    command: `pnpm typecheck && pnpm test && node product-test/run.ts`

## Manual checks

None.
