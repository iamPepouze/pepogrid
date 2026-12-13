// UX_STANDARDS.md U14 (Tab reaches every control in reading order, one Tab leaves the board, a dialog holds
// focus, focus returns after a dialog or view closes) and U15 (each Tab stop shows a ring and is in view and
// uncovered) on every screen in the ux skill's Audit list. A known failure is allowed in allowances.mjs.
import { expect, test } from '@playwright/test'
import { ALLOWED, allowanceKey, settle } from './allowances.mjs'
import { SIZES } from './helpers.mjs'
import { SCREENS, openScreen } from './screens.mjs'

/** Most Tab presses a screen's walk takes before it must have come back round; more means focus is looping. */
const WALK_LIMIT = 120

/** Most Next presses the lesson-stepping test makes; a lesson has fewer steps, so more means Next never disables. */
const STEP_LIMIT = 20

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
  // A lesson sits in the key technique view, which the player closes with Back.
  'a key technique lesson at its second step': { close: closeWithBack, opener: '.controls .technique' },
  'a key technique lesson with a collapsed section opened': { close: closeWithBack, opener: '.controls .technique' },
}

/**
 * Where the app sends focus when the player confirms or picks instead of cancelling (the board after Start,
 * Play again or a difficulty pick, Back after Reset and Show, the tab after Reveal): the screen, how they
 * confirm, and a selector the focused element (or an ancestor) matches. The board is a grid with its own
 * tabindex, so a fresh game's focus is on `[role=grid]`.
 */
const confirmWithPrimary = (app) => app.page.locator('dialog[open] .button.primary').click()
const CONFIRMS = {
  'the New game dialog, confirming (Start)': { screen: 'the New game dialog', confirm: confirmWithPrimary, lands: '[role=grid]' },
  'the Reset statistics dialog, confirming (Reset)': { screen: 'the Reset statistics dialog', confirm: confirmWithPrimary, lands: '.back-button' },
  'the key technique dialog on Next step, confirming (Show)': { screen: 'the key technique dialog on Next step', confirm: confirmWithPrimary, lands: '.back-button' },
  'the key technique dialog on Hardest, confirming (Reveal)': { screen: 'the key technique dialog on Hardest', confirm: confirmWithPrimary, lands: '#key-technique-tab-hardest' },
  'the difficulty menu, picking a difficulty': { screen: 'the difficulty menu', confirm: (app) => app.page.locator('[role=menuitemradio]:not(.checked)').first().click(), lands: '[role=grid]' },
  'the game, solved, pressing Play again': { screen: 'the game, solved', confirm: (app) => app.page.locator('.win button').click(), lands: '[role=grid]' },
}

/** How long a confirm path has for focus to land: a new game loads first. */
const LANDING_WAIT_MS = 5000

/** Screens whose dialog opens with a Cancel button: showModal() would focus the first focusable element, and AppDialog picks Cancel. */
const CANCEL_DIALOGS = ['the New game dialog', 'the Reset statistics dialog', 'the key technique dialog on Next step', 'the key technique dialog on Hardest']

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

for (const [name, { screen, confirm, lands }] of Object.entries(CONFIRMS)) {
  for (const size of SIZES) {
    test(`${name} puts focus where the app sends it, at ${size.describe}`, async ({ browser }) => {
      const app = await openScreen(screen, size, { browser })
      try {
        await confirm(app)
        const landed = await app.page.waitForFunction((selector) => !!document.activeElement?.closest(selector), lands, { timeout: LANDING_WAIT_MS }).then(() => true, () => false)
        settle('U14', name, size, landed ? [] : [`focus is on ${await app.focused()}, not on ${lands}`])
      } finally {
        await app.close()
      }
    })
  }
}

// A browser, unlike happy-dom, applies `autofocus` inside showModal(): the first focusable element takes focus
// before AppDialog's own focus() call, so a dialog with a Cancel button must end with Cancel focused.
for (const screen of CANCEL_DIALOGS) {
  for (const size of SIZES) {
    test(`${screen} opens with focus on Cancel at ${size.describe}`, async ({ browser }) => {
      const app = await openScreen(screen, size, { browser })
      try {
        const onCancel = await app.page.evaluate(() => document.activeElement?.matches('dialog[open] .actions .button:not(.primary)') ?? false)
        settle('U14', `${screen}, opening`, size, onCancel ? [] : [`focus is on ${await app.focused()}, not Cancel`])
      } finally {
        await app.close()
      }
    })
  }
}

// A browser drops focus from a button that becomes disabled, unlike happy-dom. A control that disables itself
// under the player's focus must hand focus on, or a keyboard player restarts from the top of the page.
for (const size of SIZES) {
  test(`a lesson's Previous and Next keep focus when they disable themselves at ${size.describe}`, async ({ browser }) => {
    const app = await openScreen('a key technique lesson at its second step', size, { browser })
    try {
      const stepper = app.page.locator('.lesson-example').first().locator('.stepper')
      const lost = []
      const press = async (button) => {
        await button.focus()
        await app.page.keyboard.press('Enter')
        if (await button.isDisabled()) {
          // The browser fixes focus up at its next frame.
          await app.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
          const now = await app.focused()
          if (now === 'body') lost.push(`focus is lost when ${(await button.textContent()).trim()} disables itself`)
        }
      }
      await press(stepper.locator('button').first())
      const next = stepper.locator('button').last()
      for (let i = 0; i < STEP_LIMIT && !(await next.isDisabled()); i++) await press(next)
      settle('U14', 'a key technique lesson, stepping', size, lost)
    } finally {
      await app.close()
    }
  })
}

/**
 * The game screen's controls that disable themselves under the player's focus, each with how the player
 * reaches the state just before and the button they then press with the keyboard.
 */
const SELF_DISABLING = {
  'Undo': {
    // One move on the board, so Undo empties the history.
    async prepare(app) {
      const save = await app.save()
      const empty = save.values.findIndex((v, i) => v === 0 && save.puzzle[i] === 0)
      await app.cell(empty).click()
      await app.page.keyboard.press(String(save.solution[empty]))
    },
    button: (app) => app.page.getByRole('button', { name: 'Undo' }),
  },
  'Fill notes': {
    // A fresh game has no notes, so one press fills them all and leaves nothing to fill.
    async prepare() {},
    button: (app) => app.page.locator('.controls .control', { hasText: 'Fill notes' }),
  },
  'a pad digit that completes its count': {
    // Every cell filled but two, which hold different digits: placing one digit's last cell completes it.
    async prepare(app) {
      const save = await app.save()
      const empties = save.puzzle.flatMap((p, i) => (p === 0 ? [i] : []))
      const first = empties[0]
      const second = empties.find((i) => save.solution[i] !== save.solution[first])
      const values = save.solution.map((d, i) => (i === first || i === second ? 0 : d))
      await app.page.evaluate((fields) => {
        const g = JSON.parse(localStorage.getItem('pepogrid.game'))
        localStorage.setItem('pepogrid.game', JSON.stringify({ ...g, ...fields, history: [], completed: false, selected: null }))
      }, { values, notes: save.notes.map(() => 0) })
      await app.page.reload()
      await app.page.waitForSelector('.cell')
      await app.cell(first).click()
      app.digit = save.solution[first]
    },
    button: (app) => app.pad(app.digit),
  },
}

for (const [name, { prepare, button }] of Object.entries(SELF_DISABLING)) {
  for (const size of SIZES) {
    test(`${name} keeps focus when it disables itself at ${size.describe}`, async ({ browser }) => {
      const app = await openScreen('the game', size, { browser })
      try {
        await prepare(app)
        const target = button(app)
        await target.focus()
        await app.page.keyboard.press('Enter')
        expect(await target.isDisabled()).toBe(true)
        // The browser fixes focus up at its next frame.
        await app.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
        const now = await app.focused()
        settle('U14', `the game, ${name} disabling`, size, now === 'body' ? [`focus is lost when ${name} disables itself`] : [])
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
      known.add(allowanceKey(`${screen}, opening`, size))
    }
  for (const name of Object.keys(CONFIRMS)) for (const size of SIZES) known.add(allowanceKey(name, size))
  for (const size of SIZES) known.add(allowanceKey('a key technique lesson, stepping', size))
  for (const name of Object.keys(SELF_DISABLING)) for (const size of SIZES) known.add(allowanceKey(`the game, ${name} disabling`, size))
  for (const rule of ['U14', 'U15']) expect(Object.keys(ALLOWED[rule] ?? {}).filter((key) => !known.has(key))).toEqual([])
})
