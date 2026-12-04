// UX_STANDARDS.md U14 (Tab reaches every control in reading order, one Tab leaves the board, a dialog holds
// focus, focus returns after a dialog or view closes) and U15 (each Tab stop shows a ring and is in view and
// uncovered) on every screen in the ux skill's Audit list. A known failure is allowed in allowances.mjs.
import { expect, test } from '@playwright/test'
import { ALLOWED, allowanceKey, settle } from './allowances.mjs'
import { SIZES } from './helpers.mjs'
import { SCREENS, openScreen } from './screens.mjs'

/** Most Tab presses a screen's walk takes before it must have come back round; more means focus is looping. */
const WALK_LIMIT = 120

/**
 * How focus is checked on the way back, for the screens that open from a control: how the player closes the
 * screen, the control they opened it with, and where focus must be once it is closed. Other screens are the
 * game itself, or have no control that opens them.
 */
const closeWithEscape = (app) => app.page.keyboard.press('Escape')
const closeWithBack = (app) => app.page.getByRole('button', { name: 'Back' }).click()
const RETURNS = {
  'the difficulty menu': { close: closeWithEscape, opener: '.difficulty-menu .trigger' },
  'the settings menu': { close: closeWithEscape, opener: '.settings .trigger' },
  'the New game dialog': { close: closeWithEscape, opener: 'button[aria-label="New game"]' },
  'the Reset statistics dialog': { close: closeWithEscape, opener: '.reset' },
  'the key technique dialog on Next step': { close: closeWithEscape, opener: '.controls .technique' },
  'the key technique dialog on Hardest': { close: closeWithEscape, opener: '#key-technique-tab-hardest' },
  'Statistics with no games': { close: closeWithBack, opener: 'button[aria-label="Statistics"]' },
  'Statistics with games': { close: closeWithBack, opener: 'button[aria-label="Statistics"]' },
  'the key technique on Next step': { close: closeWithBack, opener: '.controls .technique' },
  'the key technique on Hardest': { close: closeWithBack, opener: '.controls .technique' },
}

/** Describes the focused element (or `body`) as the walk records it. Runs in the page. */
function describeFocus() {
  const el = document.activeElement
  if (!el || el === document.body) return { index: -1, name: 'body' }
  const all = [...document.querySelectorAll('*')]
  const rect = el.getBoundingClientRect()
  const style = getComputedStyle(el)
  const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  const role = el.getAttribute('role')
  const label = el.getAttribute('aria-label')?.trim() || [...(el.labels ?? [])].map((l) => l.textContent).join(' ') || el.textContent
  const text = label.replace(/\s+/g, ' ').trim().slice(0, 40)
  // An input a custom control draws over (a radio, a switch) is not covered by its own label.
  const own = (node) => node === el || el.contains(node) || node.contains(el) || [...(el.labels ?? [])].some((l) => l.contains(node))
  return {
    index: all.indexOf(el),
    name: `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ''} "${text}"`,
    inDialog: !!el.closest('dialog[open]'),
    inBoard: !!el.closest('[role=grid]') && !el.closest('.lesson-grid'),
    outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 && style.outlineColor !== 'rgba(0, 0, 0, 0)',
    selectedCell: el.matches('.cell.selected'),
    inView: rect.left >= -0.5 && rect.top >= -0.5 && rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5,
    covered: !(top && own(top)),
  }
}

/** Lists the controls Tab should reach, in document order, as `{ index, name }`. Runs in the page. */
function tabbable(modalOnly) {
  const all = [...document.querySelectorAll('*')]
  const groups = new Set()
  return [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')]
    .filter((el) => {
      if (el.disabled || el.closest('[inert]') || !el.checkVisibility() || Number(el.getAttribute('tabindex') ?? 0) < 0) return false
      if (modalOnly && !el.closest('dialog[open]')) return false
      if (el.type === 'radio') {
        // A radio group is one Tab stop: its picked radio, or its first.
        if (groups.has(el.name)) return false
        const picked = document.querySelector(`input[type=radio][name="${el.name}"]:checked`)
        if (picked && picked !== el) return false
        groups.add(el.name)
      }
      return true
    })
    .map((el) => ({ index: all.indexOf(el), name: describeFocusOf(el) }))
  function describeFocusOf(el) {
    return (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 40)
  }
}

/**
 * Presses Tab from the page's start (or, with a modal dialog open, from where the dialog put focus, which is
 * the walk's first stop) until focus leaves the page, and describes each stop.
 */
async function walk(app, modal) {
  const { page } = app
  const stops = []
  if (modal) {
    const first = await page.evaluate(describeFocus)
    // A dialog's first focus is set by script after a click, which shows no ring (`:focus-visible`); a keyboard
    // player gets the ring by tabbing, so go out and back in.
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    const again = await page.evaluate(describeFocus)
    stops.push(again.index === first.index ? again : first)
  } else
    await page.evaluate(() => {
      // Focus a throwaway element at the start of the page, then remove it: Tab goes on from where it was.
      const start = document.createElement('span')
      start.tabIndex = -1
      document.body.prepend(start)
      start.focus()
      start.remove()
    })
  for (let i = 0; i < WALK_LIMIT; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(describeFocus)
    if (stop.index < 0 || stops.some((s) => s.index === stop.index)) break
    stops.push(stop)
  }
  return { stops, expected: await page.evaluate(tabbable, modal) }
}

for (const screen of Object.keys(SCREENS)) {
  for (const size of SIZES) {
    test(`${screen} is walked by Tab in reading order, with a visible ring on each stop, at ${size.describe}`, async ({ browser }) => {
      const app = await openScreen(screen, size, { browser })
      try {
        const modal = await app.page.evaluate(() => !!document.querySelector('dialog[open]'))
        const { stops, expected } = await walk(app, modal)
        const u14 = []
        for (const e of expected)
          if (!stops.some((s) => s.index === e.index)) u14.push(`Tab never reaches ${e.name}`)
        stops.forEach((s, i) => {
          if (i && s.index < stops[i - 1].index) u14.push(`${s.name} comes before ${stops[i - 1].name} in Tab order but after it on the page`)
        })
        const board = stops.filter((s) => s.inBoard)
        if (board.length > 1) u14.push(`the board takes ${board.length} Tab stops`)
        if (modal) for (const s of stops.filter((stop) => !stop.inDialog)) u14.push(`focus left the open dialog for ${s.name}`)
        const u15 = []
        for (const s of stops) {
          if (!s.outline && !s.selectedCell) u15.push(`${s.name} shows no ring`)
          if (!s.inView) u15.push(`${s.name} is outside the viewport`)
          if (s.covered) u15.push(`${s.name} is covered by another element`)
        }
        // Both rules are judged before either throws, so one screen's two known failures are both reported.
        const verdicts = [['U14', u14], ['U15', u15]].map(([rule, failures]) => {
          try {
            settle(rule, screen, size, failures)
          } catch (error) {
            return error
          }
        })
        const failed = verdicts.filter(Boolean)
        if (failed.length) throw new Error(failed.map((e) => e.message).join('\n'))
      } finally {
        await app.close()
      }
    })
  }
}

for (const [screen, { close, opener }] of Object.entries(RETURNS)) {
  for (const size of SIZES) {
    test(`${screen} gives focus back to the control that opened it when it closes, at ${size.describe}`, async ({ browser }) => {
      const app = await openScreen(screen, size, { browser })
      try {
        await close(app)
        const back = await app.page.locator(opener).first().evaluate((el) => el === document.activeElement)
        settle('U14', `${screen}, closing`, size, back ? [] : [`focus is on ${await app.focused()}, not the control that opened it (${opener})`])
      } finally {
        await app.close()
      }
    })
  }
}

test('every U14 and U15 allowance names a screen and a size the suite has', () => {
  const known = new Set()
  for (const screen of Object.keys(SCREENS))
    for (const size of SIZES) {
      known.add(allowanceKey(screen, size))
      known.add(allowanceKey(`${screen}, closing`, size))
    }
  for (const rule of ['U14', 'U15']) expect(Object.keys(ALLOWED[rule] ?? {}).filter((key) => !known.has(key))).toEqual([])
})
