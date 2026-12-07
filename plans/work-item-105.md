# Plan: a knock and a quiet message through ntfy, with a short text and no evidence (#105)

Intent: `intents/work-item-105.md`, checks 1 to 17.

## Choices of the plan

- The names of the settings: `ONEKNOCK_NTFY_TOPIC` (required for the kind `ntfy`) and `ONEKNOCK_NTFY_TOKEN`
  (optional). `readNtfySettings` in `src/settings.ts` reads them; `main.ts` calls it only for the kind `ntfy`,
  so `readSettings` does not change.
- A topic is 1 to 64 letters, digits, underscores or hyphens (the characters ntfy allows). A token is printable
  ASCII with no space. An error names the variable and holds no value.
- The push is JSON with `topic`, `title`, `message` and `priority`, a `POST` to `<server>/`. The message is
  `event <identity> (<start time>), level: <level>, rule: <rule>`. It never reads `text` or `steps`.
- The priorities are the constant `PRIORITY` (5 and 2) in `src/channel/ntfy.ts`.
- The answer: a status 2xx is "accepted"; each other status and each network error is "failed". No timer and no
  try in the channel; `RetryChannel` wraps it.

## Steps

1. `src/channel/ntfy.ts` (new): `NtfyChannel`, `buildPush`, `PRIORITY`, `DEFAULT_NTFY_SERVER`.
2. `src/configuration.ts`: the kind `ntfy` in `channel`, with the same checks of `server` as Bark.
3. `src/settings.ts`: `readNtfySettings`.
4. `src/main.ts`: builds the channel for the kind `ntfy`, wrapped in `RetryChannel`.
5. README, `docs/product.md`, `docs/architecture.md`: the push, the settings, the connection of a phone.

## Files

- `src/channel/ntfy.ts` (new), `src/configuration.ts`, `src/settings.ts`, `src/main.ts`
- `README.md`, `docs/product.md`, `docs/architecture.md`
- `tests/channel/ntfy.test.ts` (new), `tests/configuration.test.ts`, `tests/settings.test.ts`,
  `tests/on-call/defaults.test.ts`, `tests/process.test.ts`

## Tests

- `tests/channel/ntfy.test.ts`: checks 1 to 6, with a test server of `node:http`.
- `tests/configuration.test.ts`: check 7. `tests/settings.test.ts`: check 8.
- `tests/process.test.ts`: check 9, the process with the kind `ntfy` (exit code 1 and the variable name without
  a topic; a push to a test server with one).
- `tests/on-call/defaults.test.ts`: checks 10 and 13. Checks 11 and 12 hold already (`tests/core/boundary.test.ts`
  and the search under `src`, which the new file passes with no exemption).
- The channel sends with `redirect: "manual"`, so a 3xx answer is "failed"; `tests/channel/ntfy.test.ts` tries a
  301 with a `Location` to a second server and expects no request there.
- Check 14: `node product-test/run.ts`, unchanged. Check 17 is manual.
