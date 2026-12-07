# Intent: the model reads the knowledge about the services of the team from Markdown files

Work item: #101. Approval: a person merges the change request that adds this file.

## Goal

The input of the model holds the knowledge about the services of the team, which is Markdown files in a folder that the configuration names.

## In scope

- A new setting in the configuration file, `knowledge`, which holds the folder of the knowledge store and the limit of the size of the knowledge in bytes, together. `src/configuration.ts` checks it with the same check as the rest of the file; a wrong or unknown field ends the process with the exit code 1 and an error that names the field. The default file `on-call/configuration.json` holds no knowledge setting. A relative folder is read from the working directory of the process, as the file of the `stored` model is.
- An interface for the knowledge, in `src/core/model.ts`: the input of the model gets a list of knowledge files, each with its path (relative to the folder) and its text as it is. The core calls a source of knowledge through an interface and reads no file. The source is built in a new folder `src/knowledge/`, and `src/main.ts` builds it from the configuration and passes it to the core.
- At each judgement of a model, the source reads the folder again and the files go to the model with the event and the result. The order of the files is stable (sorted by path). A change of a file reaches the next judgement with no restart.
- A knowledge file is a file `.md` of the folder or of a folder under it. `index.md` and `log.md` are reserved by the format and are no knowledge files, at each level of the folder. oneknock reads no key of the front matter, adds no package, and does not check the rules of the format.
- Knowledge over the limit of the size, a folder that cannot be read, or a file that cannot be read is a failure of the judgement of the model: it gives a knock with the evidence and the reason, as any failure of the model does. No model chooses which files to read, and no file is cut.
- A configuration with no `knowledge` setting gives the model an empty list, as before this work item.
- The repository gets a small example of a knowledge folder, `tests/knowledge/example/`, with two concepts (one in a subfolder), an `index.md` and a `log.md`. The tests use a model that records its input, so they check the input that the model got.
- The product test gets one scenario, 26 in `product-test/scenarios/`: a knowledge folder over its limit gives a knock with the reason. The folder is a small one under `product-test/`.
- The documents: the row "Knowledge store" of `docs/architecture.md` names the new home of the format, `https://github.com/open-knowledge-format/open-knowledge-format`, and its version 0.3 (the older address under the cloud provider is deprecated); the text about the input of the model names the knowledge and the setting `knowledge`; `docs/product.md` says that the model reads the knowledge of the team.

## Out of scope

- The writing of the knowledge: the knowledge agent (group #11).
- How the files reach a hosted oneknock (#19).
- A check that a file follows each rule of the format, a read of the front matter, and a check of the links.
- A choice of the files by their relevance to the event.
- A real model that sends the files (two later work items of this group), and the limit of the cost per day.
- A file that is closed to an agent run: `charter.toml`, `AGENTS.md`, `CLAUDE.md`, `intents/**`, `.github/**`, `.claude/**`, `package.json` and `pnpm-lock.yaml`. This work item needs no change of them.

Choice of the plan, open to the leader: all files go to the model, with a limit of the size.

Part of the group #9.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The model gets each knowledge file of the folder and of the folders under it, with its path and its text as it is, together with the event and the result; the front matter stays in the text.
   test: `tests/knowledge/folder.test.ts::the model gets each markdown file with its path and its text as it is`
2. `index.md` and `log.md` and files that are not `.md` are no knowledge files.
   test: `tests/knowledge/folder.test.ts::index.md, log.md and files that are not markdown are not read`
3. A change of a file between two judgements reaches the second judgement with no restart.
   test: `tests/knowledge/folder.test.ts::a change of a file reaches the next judgement`
4. Knowledge over the limit gives a knock with the reason, and the model is not called. The real limit is counted in bytes of all the texts, and no file is cut.
   test: `tests/core/result.test.ts::knowledge over the limit gets a knock with its reason`
   test: `tests/knowledge/folder.test.ts::the limit is counted in bytes of all the texts, and no file is cut`
5. A folder that cannot be read gives a knock with the reason.
   test: `tests/knowledge/folder.test.ts::a folder that cannot be read is a failure`
6. A file that cannot be read gives a knock with the reason.
   test: `tests/knowledge/folder.test.ts::a file that cannot be read is a failure`
7. With no knowledge setting, the model gets an empty list.
   test: `tests/core/result.test.ts::with no knowledge setting the model gets no knowledge`
8. The configuration holds the `knowledge` setting with the folder and the limit; a wrong field, an unknown field or a limit that is not a positive integer ends with an error that names the field and no content of a file; the default file holds no knowledge setting.
   test: `tests/configuration.test.ts::the knowledge setting is checked with its folder and its limit`
9. The core reads no file and holds no term of the format: the existing boundary tests still pass.
   test: `tests/core/boundary.test.ts::the core imports no file outside the core`
10. The example folder of the repository is read by the source of knowledge as the tests expect.
   test: `tests/knowledge/folder.test.ts::the example folder gives its two concepts`
11. The product test shows scenario 26: knowledge over its limit gives a knock; the other scenarios keep their answers.
    command: `node product-test/run.ts`
12. The documents name the new home and the version 0.3 of the format and the setting `knowledge`.
    test: `tests/on-call/defaults.test.ts::the documents name the knowledge setting and the home of the format`
13. The quality gate and the contract checks pass, with the documents changed.
    command: `charter-gate quality --contract charter.toml`
14. The contract checks pass.
    command: `charter-check all charter.toml`

## Manual checks

None.
