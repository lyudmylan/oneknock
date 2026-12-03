# Intent: oneknock accepts the steps and the result of an agent on Claude Code

Work item: #86. Approval: a person merges the change request that adds this file.

## Goal

A team connects its agent on Claude Code to oneknock with configuration only: the team adds HTTP hooks to the settings of Claude Code, and oneknock gets the steps and the result of each run, with no change to the agent (no new instruction, no new tool, no new code).

## In scope

Part of the group #6.

- One new address, `POST /claude-code`, that accepts the calls of four hooks of Claude Code: `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure` and `Stop`. The value `hook_event_name` of a call gives its kind. A call of another kind, or with a missing or wrong value, gets an error status (400) and starts nothing.
- The code of the address sits outside the core, in `src/http/` and `src/format/` (a new file for the hooks of Claude Code, and the route in `src/http/endpoint.ts`). The core gets no term of Claude Code (`tests/core/boundary.test.ts` stays green). The core is changed only when a step needs it, and then with no term of the use case.
- A call holds the token of oneknock in the header `Authorization: Bearer`, checked as for each other call. A call with no valid token is rejected as today.
- `UserPromptSubmit` holds `prompt`. oneknock looks in the prompt for the identity of an open event (an event that the store knows and that is still open: the endpoint finds it with the store, and the start time comes from the store, not from the prompt). When it finds one, the `session_id` of the call belongs to that event. The match is kept in memory, outside the core, because no record store exists yet.
- Each later call with the same `session_id` belongs to that event.
- `PostToolUse` becomes a step of the event: `call` is the tool name with its `tool_input` as text, `output` is the text of `tool_response`. `PostToolUseFailure` becomes a step with the same `call` and the text of `error` as `output`. The step goes through `recordStep` as a call to `/steps` does.
- `Stop` becomes the result of the event, through `judgeResult`: `text` is `last_assistant_message`, and `inconclusive` is false, because the agent marks nothing. A result that no rule decides gets the knock of the rule `no model judges the result yet`, with the text and the steps of the event. The rules for a second result and for a late result stay as they are.
- A run with no match (the prompt holds no identity of an open event, or the call comes from an unknown session) starts nothing: its steps and its result are dropped, with one line to the error output at most. The time limit gives the knock, as today.
- The answer to each accepted call, also for a call that matches no event, has the status 200 and an empty body. The answer never carries a JSON object, because Claude Code reads such an object as the output of the hook, and it can change the run. A failed send of the channel gives a status outside 2xx (it does not block the run in Claude Code), as the address of results does, and the next call of the same session may judge again.
- Documents: `docs/product.md` and `docs/architecture.md` (the row of the endpoint and the section "How the core behaves" where it names the calls) say that the agent on Claude Code connects by hooks. `README.md` or `docs/product.md` shows the settings that a team adds to Claude Code: the four hooks of the type `http`, the address `/claude-code`, and the header `Authorization` with the token from an environment variable named in `allowedEnvVars`. The documents hold no private material and no name of another project.
- Product test: one scenario or more in `product-test/scenarios/` that send the calls of a run in the form of Claude Code, with the same `session_id` in each call. The runner may need to read the answer of a call; the developer extends `product-test/run.ts` only as much as the scenario needs.

## Out of scope

- The judgement of the model on a result (group #9).
- A way to mark a result from the hooks: the agent marks nothing (decision in the group #6).
- A text of oneknock about the steps or the result: oneknock writes no brief (decision in the group #6).
- A change to the plain forms `POST /steps` and `POST /results`.
- The calls `SessionEnd` and `StopFailure`.
- An agent that has no hooks (#23).
- Sessions that survive a restart of oneknock (group #8).
- A change of a file that a run with no person cannot change (`charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json`, `pnpm-lock.yaml`).

## Acceptance checks

Each check proves one sentence of the goal or of the scope. Facts about the hooks come from https://code.claude.com/docs/en/hooks: an answer 2xx with an empty body is a success, and a JSON object in such an answer is read as the output of the hook.

## Automatic checks

1. A `UserPromptSubmit` whose prompt holds the identity of an open event, then a `PostToolUse` of the same session: the event holds one step, with the tool call and its output.
   test: `tests/http/claude-code.test.ts::a tool call of a matched session becomes a step of its event`
2. A `PostToolUseFailure` of a matched session becomes a step with the error as its output.
   test: `tests/http/claude-code.test.ts::a failed tool call of a matched session becomes a step with its error`
3. A `Stop` of a matched session gives one knock with the rule `no model judges the result yet`, the value `last_assistant_message` as text, and the steps of the event in order.
   test: `tests/http/claude-code.test.ts::a stop of a matched session gives a knock with the text and the steps`
4. A prompt with no identity of an open event, or a call of an unknown session, starts nothing: no step, no message.
   test: `tests/http/claude-code.test.ts::a run with no match starts nothing`
5. A prompt whose identity belongs to a closed or unknown event does not match.
   test: `tests/http/claude-code.test.ts::a prompt with the identity of a closed event does not match`
6. Two sessions run at the same time for two events: each step and each result goes to its own event.
   test: `tests/http/claude-code.test.ts::two sessions keep their own events`
7. Each accepted call, for each of the four kinds and also for a call with no match, gets the status 200 and an empty body.
   test: `tests/http/claude-code.test.ts::each accepted call gets 200 and an empty body`
8. A call with no token or an unknown token is rejected, and a call with another `hook_event_name`, a missing value, a body that is not JSON, or a method other than POST gets an error and starts nothing.
   test: `tests/http/claude-code.test.ts::a call with no valid token or a wrong form gets an error`
9. A second `Stop` of the same session and a `Stop` after the knock of the time limit keep the rules of results: no second knock, and a quiet message for a late result.
   test: `tests/http/claude-code.test.ts::a second or a late stop follows the rules of results`
10. A failed send of the channel on `Stop` gives a status outside 2xx and a later `Stop` is judged again.
    test: `tests/http/claude-code.test.ts::a failed knock of a stop is judged again at the next stop`
11. The core stays free of terms of Claude Code and of the use case, and the plain forms still work.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
    test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
    test: `tests/http/endpoint.test.ts::a result gets its judgement through the endpoint`
    test: `tests/http/endpoint.test.ts::a step is stored through the endpoint`
12. Product test, new scenario `19-claude-code-run-gives-a-knock.json`: an open event, the calls of a run in the form of Claude Code (`UserPromptSubmit`, two `PostToolUse` or one `PostToolUse` and one `PostToolUseFailure`, `Stop`), and one knock with the text of `last_assistant_message` and the two steps. A second scenario, `20-claude-code-run-with-no-match.json`, sends a run whose prompt names no open event and expects no message from the run.
    command: `node product-test/run.ts`
    test: `tests/product-test/run.test.ts::the command passes on the scenarios of the repository`
13. The quality gate and the contract checks pass, with the documents changed.
    command: `charter-check all charter.toml`

## Manual checks

None.
