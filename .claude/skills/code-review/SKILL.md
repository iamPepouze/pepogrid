---
name: code-review
model: opus
description: "Review the changes since a fixed point (commit, branch, tag, or merge-base) along up to three axes: Standards (does the code follow this repo's documented coding standards?), Spec (does the code match what the originating issue/spec asked for?) and UX (is the change good for players, by UX_STANDARDS.md?). Runs the reviews the diff needs in parallel sub-agents, reports them side by side and recommends what to fix. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\"."
---

Review of the diff, on up to three axes, between `HEAD` and a fixed point the user supplies:

- **Standards**: does the code conform to this repo's documented coding standards?
- **Spec**: does the code faithfully implement the originating issue / spec?
- **UX**: is the change good for players, judged against [UX_STANDARDS.md](../../../UX_STANDARDS.md)?

The axes the diff needs run as **parallel sub-agents** so they don't pollute each other's context, then this skill aggregates their findings. An axis the diff doesn't need is skipped, to save cost.

The issue tracker should have been provided to you. If not, tell the user to run `/setup-matt-pocock-skills`.

## Process

### 1. Pin the fixed point

Whatever the user said is the fixed point (a commit SHA, branch name, tag, `main`, `HEAD~5`, etc.). If they didn't specify one, ask for it.

Capture the diff command once: `git diff <fixed-point>...HEAD` (three-dot, so the comparison is against the merge-base). Also note the list of commits via `git log <fixed-point>..HEAD --oneline`.

Before going further, confirm the fixed point resolves (`git rev-parse <fixed-point>`) and the diff is non-empty. A bad ref or empty diff should fail here, not inside the parallel sub-agents.

### 2. Identify the spec source

Look for the originating spec, in this order:

1. Issue references in the commit messages (`#123`, `Closes #45`, GitLab `!67`, etc.), fetched via the workflow in the tracker doc.
2. A path the user passed as an argument.
3. A spec file under `docs/`, `specs/`, or `.scratch/` matching the branch name or feature.
4. If nothing is found, ask the user where the spec is. If they say there isn't one, the **Spec** sub-agent will skip and report "no spec available".

### 3. Identify the standards sources

Search the repo for every file that documents how code should be written. When `CODING_STANDARDS.md` or `CONTRIBUTING.md` exists, it must be on the list.

On top of whatever the repo documents, the Standards axis always carries the **smell baseline** in [SMELLS.md](SMELLS.md): a fixed set of Fowler code smells that applies even when a repo documents nothing.

### 4. Spawn the sub-agents in parallel

Run only the axes the diff needs: Standards always; Spec unless there is no spec; UX per its rule below. Issue those sub-agent calls together, in the foreground, and aggregate the reports they return.

**Standards sub-agent** runs with `model: sonnet`; Spec and UX run with `model: opus`, set on each call so the pin holds whatever the session's model. Spec and UX run with `model: sonnet` instead on a **fix re-review**: the fixed point is the branch file's `Reviewed up to:` commit, and every commit since only fixes that review's findings. Any other commit since (new work, or a decision that changed the spec) keeps them on `opus`. Say in the report which model each axis ran on. Its prompt should include:

- The full diff command and commit list.
- The list of standards-source files you found in step 3, **plus the absolute path of [SMELLS.md](SMELLS.md)** for the sub-agent to read.
- The brief: "Report, per file/hunk where relevant, (a) every place the diff violates a documented standard: cite the standard (file + the rule); and (b) any baseline smell you spot: name it and quote the hunk. Distinguish hard violations from judgement calls: documented-standard breaches can be hard, but baseline smells are always judgement calls, and a documented repo standard overrides the baseline. Skip anything tooling enforces. Under 400 words."

**Spec sub-agent prompt** should include:

- The diff command and commit list.
- The path or fetched contents of the spec.
- The brief: "Report: (a) requirements the spec asked for that are missing or partial; (b) behaviour in the diff that wasn't asked for (scope creep); (c) requirements that look implemented but where the implementation looks wrong. Quote the spec line for each finding. Under 400 words."

If the spec is missing, skip the Spec sub-agent and note this in the final report.

**UX sub-agent prompt** should include:

- The diff command and commit list.
- The path or fetched contents of the spec, if there is one.
- The absolute paths of [UX_STANDARDS.md](../../../UX_STANDARDS.md) and of the [ux](../ux/SKILL.md) skill.
- The brief: "Follow the ux skill's **Review** mode.", as written: which states to screenshot is that mode's call. The rules UX_STANDARDS.md's **Checking** says the browser tests enforce are not checked by eye; a hard rule no test covers still is.
- On a re-review, the previous UX report's driving script and sheet paths, so it re-runs only the opens the fix touches, with `--only`.

It runs when the diff touches what players see: `src/` (except tests), `index.html`, `public/` or `icons/`. Add it for any other change players would notice (wording in `GLOSSARY.md`, say); never drop it when those paths changed. Otherwise skip it.

### 5. Aggregate

Before reporting, re-check each hard-violation finding from the Standards sub-agent against the standard it cites, in the diff itself. Drop one that doesn't hold, and say how many you dropped. Judgement calls and smells aren't re-checked.

Present the reports of the axes that ran under `## Standards`, `## Spec` and `## UX` headings, verbatim or lightly cleaned, and name each skipped axis with its reason. Do **not** merge or rerank findings, because the axes are deliberately separate (see _Why separate axes_).

End with a one-line summary: total findings per axis, and the worst issue _within each axis_ (if any). Don't pick a single winner across axes: that's the reranking the separation exists to prevent.

### 6. Recommend

Always end with `## Recommendation`: for each finding, **fix** or **skip** with a one-line reason, then one verdict:

- **Land as is**: nothing worth fixing. A normal outcome.
- **Fix these, no re-review needed**: the fixes are wording, renames or small local edits.
- **Fix these, then re-review**: a fix changes behaviour or adds code beyond the flagged lines.

The recommendation is advice across axes; the reports above stay unranked.

## Why separate axes

A change can pass one axis and fail another:

- Code that follows every standard but implements the wrong thing → **Standards pass, Spec fail.**
- Code that does exactly what the issue asked but breaks the project's conventions → **Spec pass, Standards fail.**
- Clean code that does what the spec asked, in a way players struggle with → **Standards and Spec pass, UX fail.**

Reporting them separately stops one axis from masking another.
