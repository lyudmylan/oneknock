# Plan: the small points of the milestone of the hooks of Claude Code

Work item: #90. Intent: `intents/work-item-90.md`.

## Steps

1. `src/http/claude-code.ts`: the pattern next to an identity becomes `/[\p{L}\p{N}_-]/u`. `find` returns
   `"many"` when two or more open events match; the handler removes the old binding, writes one line to
   `writeError`, and binds nothing. The rule "the longest identity wins" goes out.
2. `docs/architecture.md`, row "HTTP endpoint": says the character rule, the no-match for two or more
   events, the time limit for each event, and the 413 for a call over 1 MB.
3. `tests/http/claude-code.test.ts`: the six tests of the intent; the setup keeps the lines of `writeError`.
4. `product-test/scenarios/21-claude-code-prompt-with-two-events-gets-no-match.json`: a prompt that names two open
   events gets no match, and the time limit knocks for both.
5. `README.md` stays as it is, because the new test shows the settings right.

## Files to change

`src/http/claude-code.ts`, `docs/architecture.md`, `tests/http/claude-code.test.ts`,
`product-test/scenarios/21-claude-code-prompt-with-two-events-gets-no-match.json`.

## Tests to add

The six tests named in the automatic checks 1 to 6 of the intent.
