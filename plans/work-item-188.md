# Plan: the README shows the result of the lab run (#188)

Intent: `intents/work-item-188.md`, checks 1 to 7.

## Steps

1. In `README.md`, part "Run the lab scenarios", replace the sentence "The published result of the first
   version comes later, from runs with the agent and a model." with one sentence that points to the new part.
2. In `README.md`, add the part `### The result of the lab run of 2026-12-17` right after the part "Run the lab
   scenarios", inside "Start the lab" (before `## How oneknock is built`). It holds, from the facts of the issue
   only: the run; the counts; the sentence on the limit of zero; a table with one row for each of the six
   scenarios; the wrong run with its cause; the three limits of the run as a numbered list; the two earlier runs;
   how to repeat the run; where the evidence is. The words "Known limit" stay out of it, because the tests of
   #181 read that the part "Run the lab scenarios", up to the next `## `, does not hold them.
3. In the opening of `README.md`, after the paragraph that says that the repository publishes both counts, add
   one sentence with the two counts of the run (0 false negatives, 1 false positive in 18 runs) that points to the
   new part.
4. Check `docs/product.md` and `docs/architecture.md` for a sentence that says that the published result is still
   to come. None does: the sentences with "later" in them speak of a database row, the check of the result against
   the steps, a second use case and a later version of the steps; the sentence "It is done when ... the repository
   publishes the result" of `docs/product.md` is the definition of "done" and stays as it is. So neither file
   changes.
5. Add the five tests of the acceptance checks 1 to 5 to `tests/lab/documents.test.ts`.
6. Run `pnpm test`, the quality commands of the contract and the product test `node product-test/run.ts`.

## Files

- `README.md`
- `tests/lab/documents.test.ts`
- `plans/work-item-188.md`

## Tests

- `tests/lab/documents.test.ts::the README publishes the counts of the lab run of 2026-12-17 and says that the limit of zero does not hold for false positives`
- `tests/lab/documents.test.ts::the README result of the lab run has one row for each scenario with its action and the numbers of the model`
- `tests/lab/documents.test.ts::the README result of the lab run names the wrong run with its cause and the three limits of the run`
- `tests/lab/documents.test.ts::the README result of the lab run says how to repeat it, the earlier runs and where the evidence is`
- `tests/lab/documents.test.ts::the documents no longer say that the result of the lab comes later and keep the limit of zero`
