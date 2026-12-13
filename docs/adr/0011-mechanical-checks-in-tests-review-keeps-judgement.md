---
status: accepted
---

# Mechanical rules live in tests and lint; review keeps judgement

`/code-review` used to check every rule of UX_STANDARDS.md and CODING_STANDARDS.md, including those a machine can measure: target size, reflow at 320px and 200% text, visible focus, focus traps, literal colours, bare strings in templates. A review only looks at its own diff and costs Opus sub-agents and screenshots, so a later change could break what an earlier review approved. Each rule a machine can measure now lives in a check that runs on every PR: browser tests (`@playwright/test`, in CI's `check` and the pre-push hook) over every screen of the ux skill's Audit list at drive-app's five sizes, ESLint, and Stylelint for the CSS rules. The review keeps what needs judgement: wording, consistency, hierarchy, whether a spec was met, scope creep, false premises, and hard rules no test covers yet.

## Considered options

- **Drop the UX review.** Rejected: wording, clarity and consistency would no longer be checked before merge, and nothing would check the tests themselves.
- **Happy-dom tests only.** Rejected: happy-dom has no layout and leaves out browser focus rules (CODING_STANDARDS.md T3), so target size, reflow and focus need a real browser.
- **Local-only browser checks.** Rejected: nothing would block a regression from merging.

## Consequences

- U21's target sizes are judgement calls, but their documented figures are asserted, so changing one means editing both UX_STANDARDS.md and the test.
- A focus change adds or updates a browser test instead of leaving a `drive-app:` line. drive-app stays for the screenshots the UX review looks at, and imports its helpers from the browser-test folder, so CI never depends on a skill's file.
- A screen that already fails is allowed with the issue that tracks it, as `contrast.mjs` does, and the allowance fails once the screen passes.
