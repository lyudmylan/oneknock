# Plan: the MCP server with two tools (#113)

Intent: `intents/work-item-113.md`, checks 1 to 12.

## Steps

1. Add `src/mcp/server.ts`: `handleMcp(request, options)` builds one `McpServer` and one stateless
   `WebStandardStreamableHTTPServerTransport` (JSON responses) for each call, registers the tools
   `send_test_event` and `read_judgement`, and returns the `Response` of `handleRequest`.
   - `send_test_event` builds the event in this file (urgent, open, start time = the time of the call, identity
     `test-<given or a random id>`, so the message always says test) and sends it through `judgeEvent` with
     the rules, the channel, the store and the record of the endpoint. It answers with the level and the identity.
   - `read_judgement` reads `rowsOfEvent` of a `JudgementReader` (the method that the stores of the record
     already have), sorts the rows by time, and gives moment, time, rule, action, and number and cost when present.
     With no reader it says that no judgement is stored.
   - The schemas are JSON schemas wrapped with `fromJsonSchema` of the package. The intent names `zod`, but
     `zod` is not a direct dependency and `package.json` is closed to this run, so `zod` cannot be imported
     from the repository; `fromJsonSchema` gives the same listing and validation. `docs/architecture.md` says so.
2. `src/http/endpoint.ts`: after the token check, route the path `/mcp` to `handleMcp`; add the small functions
   that change an `IncomingMessage` into a `Request` and a `Response` into the answer of Node; add the option
   `reader` to `EndpointOptions`.
3. `src/main.ts`: pass the record as `reader` when there is a database.
4. Tests in `tests/mcp/server.test.ts`, `tests/mcp/documents.test.ts`, `tests/http/endpoint.test.ts`,
   `tests/process.test.ts`.
5. Documents: `README.md`, `docs/architecture.md` (row "MCP server"), `docs/product.md` ("Parts").

## Files

- `src/mcp/server.ts` (new), `src/http/endpoint.ts`, `src/main.ts`
- `tests/mcp/server.test.ts` (new), `tests/mcp/documents.test.ts` (new), `tests/http/endpoint.test.ts`, `tests/process.test.ts`
- `README.md`, `docs/architecture.md`, `docs/product.md`
- `plans/work-item-113.md`, `.charter-run/change-request.md`

## Tests

- `tests/mcp/server.test.ts`: the eight names of checks 1 to 8 (the calls are JSON-RPC with `fetch`).
- `tests/http/endpoint.test.ts`: `the other addresses are unchanged by the MCP address`.
- `tests/process.test.ts`: `oneknock serves the MCP tools with a token`.
- `tests/mcp/documents.test.ts`: `the documents describe the MCP server`.
