# Rules for work in this repo

Read `docs/product.md` for what this repo builds. The contract is `charter.toml`; it references the
organization source. Each rule below ends with the identifier of its rule in the contract. The scripts of
Charter come with the plugin `charter`: `charter-check`, `charter-gate`, and `charter-setup` are on the
path of the shell while the plugin is enabled.

## How a change moves

- Each change to a source file (code, config, doc) has an issue in the tracker. [change.ticket_per_change]
- Work on a branch. Open a change request that closes the issue, `Closes #N`, or that is a part of it,
  `Part of #N`, for the intent of the Plan phase. A bare `#N` in the text is a mention, not a link. The
  approver of the tier merges: a person, or the verdict for a tier whose approver is `agent`.
  [tiers.high.approver]
- The author of a change is not its reviewer. [change.author_not_reviewer]
- The contract, this file, the intents, and the workflows are in the high risk tier: a deep review, and
  the leader approves. The intent of a planned run takes the tier of the other files of its change request.
  [tiers.high.paths]
- A person approves each change to a contract. [change.person_approves_contract]
- A run of an agent without a person does not change the files that the contract closes to it. A person
  makes such a change, in its own change request. [boundary.no_write]
- On GitHub, the workflows `tests` and `verdict` run on each change request. A red check "verdict"
  blocks the merge; its reasons are in the check and in the job log. [checks.quality]

## Plan before the code

The plan of a milestone is the milestone of the tracker. The title of each issue is its "done" line: one
sentence that says what a user can do when the work item is finished. The leader approves and starts a
milestone with one start of the workflow `milestone`, which starts its work items one at a time.
[tools.issue_tracker]
A work item has an intent in `intents/<part>.md`: the goal, what is in scope, what is out of scope, and
the acceptance checks. `intents/_template.md` is the form. A person approves the intent through a change
request before the work starts. The skill `tracker` writes the issue and the intent; the issue names the
intent with one line, `Intent: intents/<part>.md`. [tiers.high.paths]
Before the code, the plan `plans/<part>.md`: the steps, the files to change, the tests to add, in the
words of the author. `plans/_template.md` is the form. The agent stops and asks the person who holds the work item to accept it; the
code starts after the acceptance. In a tier whose approver is `agent`, the review of the plan by the intent
reviewer is its acceptance. In a run of an agent with no person present, the plan comes with the code,
and its acceptance follows: the review in such a tier, or the merge of a person. The verdict checks that
the plan exists; a change request that changes only intents needs no plan. A move of Charter, a change of the
workflows of Charter and of the version line of the contract only, needs no intent and no plan; its issue is in
no milestone. [build.plan_before_code]
For an issue that names no intent, the planner of a run writes the intent, and the developer builds it in
the same change request; the merge by the approver of the tier approves both. [build.plan_before_code]

## Before a push

Two commands must pass: `charter-gate quality --contract charter.toml` runs the quality checks that the
contract lists, and `charter-check all charter.toml` runs the contract checks. [checks.quality]
[instructions.file] [documents.text_checked]

When a file under a declared code path changes, `docs/product.md` changes too, or the change request
has one line in this exact form: `No document change: <reason>`. [documents.code_paths]
A false failure of a gate: `False failure: <gate>: <reason>`. A finding of the intent reviewer that the
author drops: `Dropped finding: <reason>`. One that the leader marks as wrong: `False finding: <reason>`. [checks.quality]
A choice of the architecture and its reason go into `docs/architecture.md`, in the row of the part. No
separate file holds one decision; a choice that must always hold becomes a check. [documents.absent]

## Text of commits, change requests, and issues

- No private material: no file paths of a computer, no mail addresses, no tokens. [text.private_material_patterns]
- No session links, and no names of other projects of this organization. [text.session_link_patterns]
  [text.project_name_patterns]

## Review and limits

In a review, look also for broken contracts between parts of the system, and for documents that the
change made stale. [documents.necessary]
Stop and ask a person after the limits of the contract: failed runs of the acceptance checks, review
rounds, or refusals in sequence. [limits.acceptance_loop] [limits.review_loop] [limits.refusals]
The intent reviewer answers a closed list of questions for each intent; a question that does not hold is a
finding, with the severity of the list, and each other thing is a note. A finding at the threshold or
above keeps the author-reviewer loop open; below it, or at the limit, the loop ends and a person decides.
The author side is the skill `review-loop`.
After the loop, each small point, a finding below the threshold or a note, is corrected, dropped with a
reason, or moved to the issue of the small points of the milestone, one time; in a planned run, a point that
only a change of its intent corrects is left on the intent, `Left on the intent:`.
One question checks the intent against the "done" line of its work item. An intent with no open finding at
the end of the loop needs no read by the leader. [review.threshold] [limits.review_loop]
The reviewer of the code, the workflow `review-code`, reviews each change of a file outside `intents/` and
`plans/` with the skill `change-review`, under the same loop; while the contract leaves the flag false,
its findings block nothing. [review.code_blocks]
