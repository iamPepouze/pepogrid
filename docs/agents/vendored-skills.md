# Vendored skills

Skills listed in `skills-lock.json` are vendored; the rest are this repo's own. Re-apply these local edits after updating the vendored skills:

- `retro`: drop `disable-model-invocation`, so a retro asked for in words can run.
- `code-review`: move the smell baseline into `SMELLS.md`, and give the Standards sub-agent its path instead of the pasted list. Add a third parallel axis, **UX**, whose sub-agent follows the `ux` skill's Review mode, given that brief as written and, on a re-review, the previous UX report's script and sheet paths. Skip UX when nothing players see changed. The UX brief says the rules the browser tests enforce (per `UX_STANDARDS.md`'s **Checking**) are not checked by eye, while a hard rule no test covers still is. Run the Standards sub-agent on `sonnet` and the Spec and UX sub-agents on `opus`, each set on its call, except that a **fix re-review**, as step 4 defines it, runs Spec and UX on `sonnet` too. The report names each axis's model. Have the orchestrator re-check the Standards sub-agent's hard violations. End with a **Recommendation** step.
- `implement-spec`: run its exploration, implementer and merger sub-agents with `model: sonnet`. Step 7 fixes what the review's recommendation marks **fix**, and re-reviews if its verdict says to.
- `ask-matt`: describe `/code-review` by what it checks, leaving its axes to its skill.
- `to-spec`: place named tests by `CODING_STANDARDS.md`'s test-layout rules. Add a **UX decisions** section to the template, for a change players see.
- `to-tickets`: place named tests by `CODING_STANDARDS.md`'s test-layout rules. An acceptance criterion goes to the ticket whose code exercises it, and a shape a later ticket reads is named in the earlier ticket's "What to build". A spec's UX decision goes the same way, under a **UX decisions** heading in both templates. A repo rule cited by number anywhere in a ticket is spelled out beside the number, each applicable case named.
- `triage`: `AGENT-BRIEF.md` gains a **Measured colours** principle: a brief that prescribes a colour token measures each pair in both themes, with `luminance` and `ratio` copied from `scripts/contrast.mjs`, and quotes it. Its **Complete acceptance criteria** principle has a repo rule cited by number anywhere in the brief spelled out beside the number, each applicable case named.
- `implement`: name the checks: `npm run typecheck` regularly, and `npm test` after the last code change, leaving the rest to the pre-push hook. A Markdown-only branch needs none of them.
- `pr`: an **On device** bullet in Evidence, from the branch file's `device-check:` line. For a ticket, the Summary ends with the `Closes` lines, the spec's checked with **List sub-issues** while writing the body.

## Models

No skill sets `model` in its frontmatter, vendored or not: each runs on the session's model, which the user picks with `/model`. Remove the line from any skill added or updated.

A `model` line holds only for the turn in which the user types the skill, then the session goes back to its own model. Each model has its own cache, so a switch can rewrite the whole conversation. Measured on 2026-12-22, the 16 `/implement` sessions that switched from `sonnet` to `opus` cost about 12% more than an estimate of the same work all on `opus`; the 2 that stayed on `sonnet` cost half.

Sub-agents start with their own context, so a model set on a sub-agent's call (`code-review`, `implement-spec`) switches nothing in the session.
