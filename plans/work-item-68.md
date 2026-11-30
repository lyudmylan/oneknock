# Plan: oneknock rejects a call with no valid token (#68)

Intent: `intents/work-item-68.md`, checks 1 to 13.

## Steps

1. `src/settings.ts`: `tokens` from `ONEKNOCK_TOKENS`; cut spaces, drop empty items, refuse none, a short token
   (under 16 characters) or a token with a space; the error names the variable and holds no token.
2. `src/http/endpoint.ts`: the option `tokens`; the hashes of the known tokens are made when the server is
   created. Before anything else, `handle` reads `Authorization: Bearer <token>`, compares the hash with each
   known hash with `timingSafeEqual`, and on failure gives 401 with `WWW-Authenticate: Bearer` and one line to
   `writeError` (method, path, reason).
3. `src/main.ts` passes `settings.tokens`.
4. `product-test/run.ts`: a token made at run time for each scenario, given in `ONEKNOCK_TOKENS` and sent with
   each call; the optional value `token` (text or null) sends another token or none and expects 401.
5. Two scenarios, 16 and 17.
6. Update `docs/architecture.md` and `docs/product.md`.

## Files

- `src/settings.ts`, `src/http/endpoint.ts`, `src/main.ts`
- `product-test/run.ts`, `product-test/scenarios/16-*.json`, `product-test/scenarios/17-*.json`
- `docs/architecture.md`, `docs/product.md`

## Tests

- `tests/settings.test.ts`: checks 1 and 2.
- `tests/http/endpoint.test.ts`: checks 3 to 7; the other tests send the token.
- `tests/process.test.ts`: check 8.
- `tests/product-test/run.test.ts`: checks 9 and 11.
- Checks 10, 12 and 13 run the product test, the boundary tests and the quality commands.
