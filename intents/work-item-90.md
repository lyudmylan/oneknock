# Intent: the small points of the milestone of the hooks of Claude Code are corrected

Work item: #90. Approval: a person merges the change request that adds this file.

## Goal

Each small point of this milestone is corrected or dropped with a reason.

## In scope

The five points of the list of the issue, all from #87. Files: `src/http/claude-code.ts`, `tests/http/claude-code.test.ts`, `docs/architecture.md` (the row "HTTP endpoint"), `product-test/scenarios/21-claude-code-prompt-with-two-events-gets-no-match.json`, `README.md` (only if the test shows the settings wrong), and `docs/product.md` only if a sentence there is made stale.

- The character next to an identity: a letter or a digit of each script next to an identity means no match, with the pattern `/[\p{L}\p{N}_-]/u` in place of `/[A-Za-z0-9_-]/`. One sentence of the row "HTTP endpoint" says it. A full stop still ends an identity. Test: a prompt that holds `event-1é` does not match `event-1`.
- A character before an identity: a test shows that a prompt that holds `xevent-1` does not match `event-1`.
- Two or more open events in a prompt: the decision of the leader (2026-12-03) is that such a prompt gets no match. The session gets no event (the old binding is removed, as for a prompt with no match), one line goes to `writeError`, and the time limit gives the knock for each event. The rule "the longest identity wins, then the last stored" goes out of the code and out of the row "HTTP endpoint". A test covers it, and a scenario of the product test shows it (check 8). One identity that holds another one whole (`event-1` and `event-1-b` in a prompt that names `event-1-b`) is a prompt that matches one event only, because `event-1` does not stand whole there; the test of `event-10` stays green.
- The settings of the README: a test reads the first JSON block of `README.md` and compares it with what the endpoint needs: the four hooks `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure` and `Stop`, each of the type `http`, with the path `/claude-code`, and a header `Authorization` whose variable (`$NAME`) is named in `allowedEnvVars`. (The point allows dropping it with a reason; this intent takes the test, because a test is small and the settings are the only way a team connects.)
- The limit of 1 MB: the row "HTTP endpoint" says that a hook call over the limit is refused (413), so a step with a large output of a tool is not stored, and the run of the agent does not change. A test sends such a call to `/claude-code` and shows the answer 413, and that no step is stored.

## Out of scope

- A change of the behaviour of the product that no point of the list names.
- A point in a file that is closed to an agent run. The notes of the reviewer on `intents/work-item-86.md` are such points. So are `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`.
- The map of the sessions that only grows: the record store takes its place (group #8).
- A change of the limit of 1 MB or of the answer for a large call; the point only says it in the row and tests it.

## Acceptance checks

Each check proves one point of the list. The correction on the branch `run/86` (commit 161b372) is not on the main branch, so the same correction is made here.

## Automatic checks

1. A prompt that holds `event-1é` does not match `event-1`: a later step of the session is dropped.
   test: `tests/http/claude-code.test.ts::a prompt that names event-1é does not match event-1`
2. A prompt that holds `xevent-1` does not match `event-1`.
   test: `tests/http/claude-code.test.ts::a prompt that names xevent-1 does not match event-1`
3. A prompt that holds the identities of two open events gets no match: the later steps and the stop of its session start nothing, one line goes to `writeError`, and the old binding of the session is gone.
   test: `tests/http/claude-code.test.ts::a prompt that names two open events gets no match`
4. The time limit still gives the knock for each of the two events that got no match.
   test: `tests/http/claude-code.test.ts::the time limit knocks for the events of a prompt that got no match`
5. The settings of the README hold the four hooks, the type `http`, the path `/claude-code`, and a header `Authorization` with a variable named in `allowedEnvVars`.
   test: `tests/http/claude-code.test.ts::the hook settings of the README fit the endpoint`
6. A hook call over 1 MB gets 413, stores no step, and the matched session still works for a later call.
   test: `tests/http/claude-code.test.ts::a hook call over the limit is refused and stores no step`
7. The tests of the match that exist stay green, and the core stays free of terms of the use case.
   test: `tests/http/claude-code.test.ts::a prompt that names event-10 does not match event-1`
   test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
8. The product test passes, with one new scenario: a prompt that holds the identities of two open events gets no match, and the time limit knocks for both events. The scenarios 19 and 20 stay as they are, because the product behaves as before for one identity per prompt.
   command: `node product-test/run.ts`
9. The quality gate and the contract checks pass, with the row "HTTP endpoint" changed.
   command: `charter-check all charter.toml`

## Manual checks

None.
