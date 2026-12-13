# Plan: the small points of the milestone are corrected or dropped with a reason (#164)

Intent: `intents/work-item-164.md`, checks 1 to 9.

## Steps

1. `lab/agent.ts`: add three rules at the end of `DISALLOWED_TOOLS`, after the rules that are there, in this
   order: `Bash(*|*)` for a pipe (it also covers `||`), `Bash(*&*)` for `&` (it also covers `&&` and a run in the
   background), and `Bash(*\n*)` for a new line, written in the source as a JavaScript string with the escape
   `\n`, so the argument that the run gets holds one real new line character between the two `*`.
   Choice of the form of the new line rule, with its reason: a rule of Claude Code is a pattern on the text of the
   command, and a new line in that text is one character, so the rule holds that character, like the other rules
   hold `;` or `>`. The agent starts Claude Code with no shell (`spawn` with a list of arguments), so the new line
   reaches Claude Code unchanged. Only a run with the real Claude Code shows that Claude Code reads a new line
   inside a value of `--disallowedTools` as part of one rule and applies it; that is manual check 9 of the intent.
   The comment of `DISALLOWED_TOOLS` says so.
2. `tests/lab/agent.test.ts`: add the test `a command that chains or hides a second command matches a refused
   rule`. It takes the arguments of a run of the fake Claude Code, and a small matcher of the test that models a
   rule `Bash(<pattern>)`: a `*` matches any text, a new line included, and the rest matches itself, over the
   whole command. A comment says that the matcher is a model of the rules in the test, not the matcher of Claude
   Code. The test shows that each command of the list (a pipe, `&&`, `&`, `||`, `;`, a new line, an output and an
   input redirect, `$(...)` and a backtick after the reader) matches at least one refused rule, and that the plain
   command `node <reader> http://127.0.0.1:<port> /<path>` matches an allowed rule and no refused rule.
3. `tests/lab/agent.test.ts`, the test `the run allows only the tools that read the lab and no tool that changes a
   file or a service`: its list of the refused rules that must be there names the three new ones too.
4. `README.md`, the row "Allowed tools" of the section of the lab agent, and `docs/architecture.md`, the row
   "oneknock lab": name a pipe (`|`), `&` (also `&&` and a run in the background) and a new line among the
   refusals. The README row also says that the refusals are a list of known characters and not a proof that a
   call runs one command only (a carriage return or `${` is not refused by name).
5. `tests/lab/documents.test.ts`, the test `the documents say how to start the agent of the lab, its tools and its
   time limit`: assert that the section of the README and the row of the architecture name the three new
   refusals. The name and the other assertions stay.
6. `docs/product.md` names no refusal of a run, so it does not change; the change request holds the line
   `No document change: <reason>`.
7. The four other points are dropped with their reasons in the change request (intent, "Dropped"); they need no
   file change.
8. Run `pnpm exec vitest run tests/lab` (check 4 of the intent), `pnpm typecheck`, `pnpm test` and
   `node product-test/run.ts`.

## Files

- `lab/agent.ts`
- `tests/lab/agent.test.ts`
- `tests/lab/documents.test.ts`
- `README.md`
- `docs/architecture.md`
- `plans/work-item-164.md`

## Tests

- `tests/lab/agent.test.ts::a command that chains or hides a second command matches a refused rule` (new; check 1).
- `tests/lab/agent.test.ts::the run allows only the tools that read the lab and no tool that changes a file or a
  service` (changed; check 2).
- `tests/lab/documents.test.ts::the documents say how to start the agent of the lab, its tools and its time limit`
  (changed; check 3).
