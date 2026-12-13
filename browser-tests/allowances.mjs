// Known failures of the browser tests, each allowed with the issue that tracks it, in the shape of
// scripts/contrast.mjs's ALLOWED: CI stays green until the fix lands, and an allowed entry that now passes
// fails the suite, so its entry gets removed. Tickets for other rules add a key under ALLOWED, not a new mechanism.
import { test } from '@playwright/test'

/**
 * Rule (as UX_STANDARDS.md names it) -> `<screen> at <size label>` -> the issue tracking the failure.
 * Screens are `SCREENS`' keys in screens.mjs, size labels `SIZES`' in helpers.mjs.
 * A failure that shows on one platform only (its fonts draw text wider, say) names it:
 * `{ issue: '#N', on: 'linux' }`, a `process.platform` value. Elsewhere the check stays strict.
 * @type {Record<string, Record<string, string | { issue: string, on: NodeJS.Platform }>>}
 */
export const ALLOWED = {
  U19: {
    'the game, solved at 320x2': '#167',
    // CI's Ubuntu font draws wider digits than Segoe UI, so the number pad overflows there only.
    ...Object.fromEntries(
      ['the game', 'the difficulty menu', 'the settings menu', 'the header with Install', 'the New game dialog', 'the key technique dialog on Next step'].map(
        (screen) => [`${screen} at 320x2`, { issue: '#175', on: 'linux' }],
      ),
    ),
  },
  U14: {
    'a key technique lesson, stepping at 320x1': '#171',
    'a key technique lesson, stepping at 400x1': '#171',
    'a key technique lesson, stepping at 1200': '#171',
    'a key technique lesson, stepping at 320x2': '#171',
    'a key technique lesson, stepping at 400x2': '#171',
    ...Object.fromEntries(
      ['Undo', 'Fill notes', 'a pad digit that completes its count'].flatMap((name) =>
        ['320x1', '400x1', '1200', '320x2', '400x2'].map((size) => [`the game, ${name} disabling at ${size}`, '#172']),
      ),
    ),
  },
  U15: {
    'the settings menu at 320x1': '#169',
    'the settings menu at 400x1': '#169',
    'the settings menu at 1200': '#169',
    'the settings menu at 320x2': '#169',
    'the settings menu at 400x2': '#169',
    'the difficulty menu at 1200': '#170',
  },
  U18: {},
  U21: {
    'the game at 320x1': '#168',
    'the game, solved at 320x1': '#168',
  },
}

/** The platforms the suite runs on: CI's Linux runner, and Windows or macOS locally. An allowance's `on` names one. */
export const PLATFORMS = ['linux', 'win32', 'darwin']

/** The key an allowance has for a check. */
export const allowanceKey = (screen, size) => `${screen} at ${size.label}`

/**
 * Judges one check of `rule` on `screen` at `size`, given what it found (`failures`, a list; empty means it
 * passed). An unallowed failure fails the test with what it found. An allowed one passes and is reported
 * as known (an annotation, shown in the report). An allowed entry that found nothing fails: "passes now,
 * so remove its #N allowance". An entry that names a platform counts only on that platform.
 * @param {string} rule
 * @param {string} screen
 * @param {{ label: string }} size
 * @param {unknown[]} failures
 */
export function settle(rule, screen, size, failures) {
  const key = allowanceKey(screen, size)
  const entry = ALLOWED[rule]?.[key]
  const issue = typeof entry === 'object' ? (entry.on === process.platform ? entry.issue : undefined) : entry
  if (!failures.length) {
    if (issue) throw new Error(`${rule}: ${key} passes now, so remove its ${issue} allowance (browser-tests/allowances.mjs)`)
    return
  }
  if (!issue) throw new Error(`${rule}: ${key} fails: ${JSON.stringify(failures)}. Fix it, or allow it with the issue that tracks it (browser-tests/allowances.mjs).`)
  test.info().annotations.push({ type: 'known failure', description: `${rule}: ${key} ${issue}: ${JSON.stringify(failures)}` })
}
