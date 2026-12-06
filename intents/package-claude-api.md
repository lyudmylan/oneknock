# Intent: the package for the Claude API

Work item: #96. Approval: a person merges the change request that adds this file.

## Goal

The repo holds the official package for the Claude API, so that a run of an agent can build the model of
the kind `claude`.

## In scope

- Why a person makes this change: the contract closes `package.json` and `pnpm-lock.yaml` to a run of an
  agent, and the work item of the Claude model needs the package.
- `package.json` and `pnpm-lock.yaml`: the package `@anthropic-ai/sdk` at the version 1.12.0 as a
  dependency. The version is exact, with no range.
- `docs/architecture.md`: the choice of the package and its reason, in the row "Model".
- One change request, with the intent and the plan in it: the merge of a person is the approval of the
  intent.

## Out of scope

- Code that uses the package. No file under `src/` changes.
- An account and a key for the Claude API.
- Each other package.

## Acceptance checks

Each check proves one sentence of the goal or of the scope.

## Automatic checks

1. The contract passes the contract checks.
   command: `charter-check all charter.toml`
2. The quality checks pass with the new package.
   command: `charter-gate quality --contract charter.toml`
3. The lock file fits the package file.
   command: `pnpm install --frozen-lockfile`
4. The package file names the package with an exact version.
   command: `grep -qF '"@anthropic-ai/sdk": "1.12.0"' package.json`
5. Node loads the package, and the package gives the client and the class of an error of the API.
   command: `node -e "import('@anthropic-ai/sdk').then(m => process.exit(typeof m.default === 'function' && typeof m.default.APIError === 'function' ? 0 : 1))"`
6. No file under `src/` uses the package, with each form of an import and each kind of quote.
   command: `sh -c 'test -d src && ! grep -rqE "(from|import|import\(|require\()[ ]*.@anthropic-ai/sdk[^a-zA-Z0-9_-]" src'`
7. The row "Model" of the architecture document names the package, the choice and its reason.
   command: `grep -qE '^\| Model \|.*Choice:.*@anthropic-ai/sdk.*Reason:' docs/architecture.md`

## Manual checks

8. The intent reviewer and the code reviewer post their reports on the change request of this work item.
   who: the leader reads that both reports are there. Not automatic: the reviewers work with the model.
