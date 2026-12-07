# Plan: a knock and a quiet message through Bark, encrypted (#104)

Intent: `intents/work-item-104.md`, checks 1 to 16.

## Choices of the plan

- The names of the settings: `ONEKNOCK_BARK_DEVICE_KEY` and `ONEKNOCK_BARK_KEY`. The key is text of 16 bytes
  (UTF-8), as the app takes it. `readBarkSettings` in `src/settings.ts` reads them; `main.ts` calls it only
  for the kind `bark`, so `readSettings` and its result do not change.
- The level stands only inside the encrypted part; the body in plain text holds `device_key`, `ciphertext`
  and `iv`. The manual check on a phone confirms it.
- `iv` is 16 random characters of letters and digits, sent as that text; AES uses their 16 UTF-8 bytes. The
  padding is PKCS7 (Node). A new IV for each push.
- The fields inside: `title`, `body`, `level`, `group` (`oneknock`), and `call` (`"1"`) for a knock.
- A quiet message has the level `passive`; a knock has `critical`.
- The size limit: a constant `MAX_PLAIN_BYTES` = 2500 bytes of the plain JSON. Base64 makes it about 3340
  bytes, under the 4096 bytes of a push of the phone system, with room for the rest. The documents of Bark
  give none.
- The cut: the steps first (as many whole steps as fit, in order), then the text of the result, then, as the
  last resort, the whole body. A cut push has the word `(cut)` in its title and a note at the end of its body.
- The answer: a status 2xx is "accepted"; each other status and each network error is "failed". No timer and
  no try in the channel.

## Steps

1. `src/channel/bark.ts` (new): `BarkChannel`, the encryption with `node:crypto`, the cut, the answer.
2. `src/configuration.ts`: the optional field `channel` (`kind`, `server`), checked like the rest.
3. `src/settings.ts`: `readBarkSettings`.
4. `src/main.ts`: builds the channel from the kind and wraps it in `RetryChannel`.
5. README, `docs/product.md`, `docs/architecture.md`: the push, the settings, the connection of a phone.

## Files

- `src/channel/bark.ts` (new), `src/configuration.ts`, `src/settings.ts`, `src/main.ts`
- `README.md`, `docs/product.md`, `docs/architecture.md`
- `tests/channel/bark.test.ts` (new), `tests/configuration.test.ts`, `tests/settings.test.ts`,
  `tests/on-call/defaults.test.ts`
- `tests/on-call/defaults.test.ts` also: the Bark level `critical` is a name of the Bark protocol, so the
  search for the on-call value `critical` skips one line of `src/channel/bark.ts`, the constant `LEVELS`;
  any other line of that file with the word still fails. Check 15 of the intent asks for it; the leader
  approved the exemption on 2026-12-07, and a person added the check to the intent.
- `src/configuration.ts` also: the address of the Bark server holds no query, fragment or credentials.

## Tests

- `tests/channel/bark.test.ts`: checks 1 to 6, with a test server of `node:http`.
- `tests/configuration.test.ts`: check 7. `tests/settings.test.ts`: check 8.
- `tests/on-call/defaults.test.ts`: checks 9, 12 and 15. Check 10 holds already (`tests/core/boundary.test.ts`).
- Check 11: `node product-test/run.ts`, unchanged. Check 16 is manual.
