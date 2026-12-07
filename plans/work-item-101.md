# Plan: the model reads the knowledge of the team from Markdown files (#101)

Intent: `intents/work-item-101.md`, checks 1 to 14.

## Steps

1. `src/core/model.ts`: the type `KnowledgeFile` (path, text), the interface `KnowledgeSource` (`read()` gives the list or throws), the new field `knowledge` of `ModelInput`, and the optional `knowledge` of `ModelSetting`. The core holds no file and no term of the format.
2. `src/core/result.ts`: `callModel` reads the source inside the call (so a throw is a failure, and the model is not called), gives the list to the model with the event and the result, and gives an empty list with no source. A failure reads `the knowledge was not read: <reason>`.
3. `src/knowledge/folder.ts`: `folderKnowledge(folder, limitBytes)` reads the folder again at each call: each `.md` file of the folder and of the folders under it, except `index.md` and `log.md` at each level; sorted by path with `/` as the separator; text as it is. The sizes are summed before the read and after it; over the limit, an unreadable folder or an unreadable file throws an error with no path and no content.
4. `src/configuration.ts`: the setting `knowledge` (`folder`, `limitBytes`, a positive whole number), checked as the rest; `Configuration.knowledge` holds the source. The default file holds none.
5. `src/main.ts`: puts the source into the model setting that goes to the endpoint.
6. Example folder `tests/knowledge/example/`, the folder `product-test/knowledge/over-limit/`, scenario 26.
7. The documents: the rows "Knowledge store", "Model", "Start of the process" and "Core" of `docs/architecture.md`, and `docs/product.md`.

## Files

- New: `src/knowledge/folder.ts`, `tests/knowledge/folder.test.ts`, `tests/knowledge/example/` (four files), `product-test/knowledge/over-limit/`, `product-test/scenarios/26-knowledge-over-its-limit-knock.json`
- Changed: `src/core/model.ts`, `src/core/result.ts`, `src/configuration.ts`, `src/main.ts`, `tests/core/result.test.ts`, `tests/configuration.test.ts`, `tests/model/stored.test.ts`, `tests/on-call/defaults.test.ts`, `docs/architecture.md`, `docs/product.md`

## Tests

- `tests/knowledge/folder.test.ts`: checks 1, 2, 3, 5, 6 and 10, and the limit test of check 4.
- `tests/core/result.test.ts`: check 4 (a source that throws).
- `tests/configuration.test.ts`: check 8.
- `tests/core/boundary.test.ts` stays as it is: check 9.
- `tests/on-call/defaults.test.ts`: check 12.
- Product test, scenario 26: check 11.
