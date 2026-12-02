# Plan: a change request of the low tier that a run built merges by the verdict (#81)

Intent: `intents/merge-by-verdict.md`, checks 1 to 6.
The intent, the plan, and the change are in one change request; the merge of the leader approves the three.

## Steps

1. In `charter.toml`, set the approver of the low tier to `agent`.
2. In `charter.toml`, set `review.code_blocks` to true, and write the comment above it for the new value.
3. Run the commands of checks 1 to 5.

## Files

- `charter.toml`
- `intents/merge-by-verdict.md`
- `plans/merge-by-verdict.md`

## Tests

- None: the change holds no code of the product. Checks 1 to 5 are commands.
