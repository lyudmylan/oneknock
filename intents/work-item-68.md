# Intent: oneknock rejects a call with no valid token

Work item: #68. Approval: a person merges the change request that adds this file.

## Goal

Each sender of a call has its own token, and oneknock rejects a call with no valid token, so that such a
call starts nothing.

## In scope

Tier: high. Question 2 of the list holds: this work item guards security. Part of the group #6.

- `src/settings.ts`: the settings get `tokens`, a list of the tokens that oneknock knows. They come from
  the variable `ONEKNOCK_TOKENS`: tokens separated by commas, with the spaces around each one cut and
  the empty items dropped. Each token is at least 16 characters long, with no space inside. Without the
  variable, or with no token left, `readSettings` throws an error that names the variable, so oneknock
  does not start with no token. An error never holds a token. No token stands in the repository: not in
  the code, not in a default, not in a document.
- `src/http/endpoint.ts`: the endpoint receives the list of the tokens in its options, as it receives
  its rules and its channel. It checks the token before it reads the body, for each address: `POST
  /events`, `POST /events/<name>`, `POST /results` and `POST /steps`.
  - The token is in the header `Authorization: Bearer <token>`. A call with no such header, with another
    scheme, with an empty token, or with a token that is not in the list gets 401 with a JSON error
    that does not name the token, and the header `WWW-Authenticate: Bearer`. The core judges nothing,
    the store changes nothing, and the channel gets nothing.
  - The check of the token comes before the check of the method, the path, the format and the body. A
    call with no valid token to an address that does not exist gets 401 too, so an unknown address
    tells nothing to a sender with no token.
  - The comparison of a token takes the same time whatever the place of the first different character
    (`crypto.timingSafeEqual` on hashes of equal length).
  - For each rejected call the endpoint gives one line to `writeError`: the method, the path and the
    reason (`no token` or `unknown token`). The line holds no token, not the one that came and not one
    that oneknock knows.
  - A call with a valid token behaves as before, for each address.
- `src/main.ts`: it passes `settings.tokens` to the endpoint.
- `product-test/run.ts`: the runner gives its own token to the process of each scenario in
  `ONEKNOCK_TOKENS`, and sends each call with it. A scenario can hold one optional value, `token`: the
  text to send in place of the token of the runner, or `null` to send no `Authorization` header. A
  scenario with `token` holds `events` or `steps`, and its calls that get 401 are expected; the runner
  accepts 401 as the answer of a call of such a scenario and 200 as for the other scenarios.
- `product-test/scenarios/`, two new scenarios: `16-call-with-no-token-is-rejected.json`, "a call with
  no token starts nothing": an urgent event sent with `token` `null`, and the known answer is no
  message; and `17-call-with-unknown-token-is-rejected.json`, "a call with a token that is not known
  starts nothing": an urgent event with a token that the process does not know, and no message.
- The tests that start the process or the endpoint (`tests/process.test.ts`,
  `tests/http/endpoint.test.ts`, `tests/product-test/run.test.ts`) send their calls with a token.
- `docs/architecture.md`: the row "HTTP endpoint" says how the token is sent and checked, the answer 401,
  the line to `writeError`, and no longer says "The token is planned". The row "Start of the process"
  names `ONEKNOCK_TOKENS`. The row "Test of the product" names `token`. A choice and its reason are in the
  row: one list of tokens in a setting of the process, all of them for the first team, with no token in
  the repository.
- `docs/product.md`, the section "Parts": the sentences about what the repository holds today change to
  the state after this work item and name the token.

## Out of scope

More than one team: the first code has one team, and each token belongs to it. The configuration of a
team comes with the group #7. The record of a rejected call in the record store: it comes with the record
store. The tool of the setup agent that asks for a token, and the change or the end of a token. A limit
on the rate of calls or on the failed tokens. HTTPS: it belongs to the installation. A change of a package
file, of the contract, or of an intent that is already merged.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. `readSettings` reads the tokens of `ONEKNOCK_TOKENS`: it cuts the spaces and drops the empty items.
   test: `tests/settings.test.ts::the settings read the tokens`
2. `readSettings` throws an error that names `ONEKNOCK_TOKENS` and holds no token, when the variable is
   missing, empty or has only empty items, and when a token is shorter than 16 characters or holds a space.
   test: `tests/settings.test.ts::the settings refuse a missing or a wrong token`
3. A call with no `Authorization` header, one with another scheme, one with an empty token and one with
   an unknown token each get 401 with `WWW-Authenticate: Bearer`, for each of the four addresses; the
   channel holds nothing, the store holds nothing, and the core judges nothing.
   test: `tests/http/endpoint.test.ts::a call with no valid token gets 401 and starts nothing`
4. A call with no valid token to an address that does not exist, and one with the method GET, get 401, not
   404 or 405. The same calls with a valid token get 404 and 405.
   test: `tests/http/endpoint.test.ts::the token is checked before the address and the method`
5. A call with a valid token gets the same answer as before on each of the four addresses, and with two
   known tokens each one is accepted.
   test: `tests/http/endpoint.test.ts::a call with a valid token is accepted`
6. For each rejected call `writeError` gets one line with the method, the path and the reason, and no line
   holds a token that came or a token that is known. A body that is too large or not JSON, sent with no
   token, gets 401 and not 413 or 400.
   test: `tests/http/endpoint.test.ts::a rejected call gives one line with no token`
7. The comparison of tokens uses `timingSafeEqual`, and a token of another length than a known one is
   rejected with no error.
   test: `tests/http/endpoint.test.ts::a token of another length is rejected`
8. Without `ONEKNOCK_TOKENS` the process ends with the exit code 1 and its output names the variable and
   holds no token. With it, the process takes an event with the token and rejects one without it.
   test: `tests/process.test.ts::oneknock does not start without a token`
   test: `tests/process.test.ts::oneknock starts, takes an event, and stops`
9. No token stands in the repository: the files of `src/` and `product-test/` hold no token as a literal
   outside the tests, and the runner makes its token at run time.
   test: `tests/product-test/run.test.ts::the runner makes its own token for each run`
10. The test of the product passes with the scenarios of the folder. The scenarios that show the change
    are `16-call-with-no-token-is-rejected.json` and `17-call-with-unknown-token-is-rejected.json`; the
    other scenarios send their calls with the token of the runner.
    command: `node product-test/run.ts`
11. The tests that run the scenarios of the repository pass, and a scenario with `token` that expects a
    message fails when no message comes.
    test: `tests/product-test/run.test.ts::the command passes on the scenarios of the repository`
    test: `tests/product-test/run.test.ts::a scenario with a token that is not known is checked`
12. The checks on the core still pass: the core holds no token and no HTTP term.
    test: `tests/core/boundary.test.ts::the core imports no file outside the core`
    test: `tests/core/boundary.test.ts::the core holds no term of the on-call use case`
13. The quality checks pass, and the checks of the earlier intents stay as they are.
    command: `pnpm typecheck && pnpm test`

## Manual checks

None.
