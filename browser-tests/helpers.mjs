// Opens PepoGrid in the system Edge (playwright-core, no browser download) on the dev server, with a
// game loaded and ready to play. Shared by the browser tests (`browser-tests/*.spec.mjs`, run by
// Playwright) and by the drive-app skill's scripts (plain node), so CI never imports from a skill's folder.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

/** The repo root; `globalThis.URL`, since this module's own `URL` is the app's address. */
export const root = fileURLToPath(new globalThis.URL('../', import.meta.url))

/**
 * The dev server port: `npm run dev -- --port 5199 --strictPort` for drive-app, and what the Playwright
 * config starts (or reuses). `PEPOGRID_TEST_PORT` moves both, so two worktrees can run at once.
 */
export const PORT = Number(process.env.PEPOGRID_TEST_PORT ?? 5199)
export const URL = `http://localhost:${PORT}/`

/**
 * The sizes the game is checked at (UX_STANDARDS.md U19): the narrowest phone and a typical one with touch,
 * a desktop window without, then both phones at 200% text. `label` names the open in drive-app's
 * `--only`; `describe` finishes a test title; the rest are `openGame` options.
 */
export const SIZES = [
  { label: '320x1', describe: '320px wide on a phone', viewport: { width: 320, height: 800 }, touch: true, textScale: 1 },
  { label: '400x1', describe: '400px wide on a phone', viewport: { width: 400, height: 800 }, touch: true, textScale: 1 },
  { label: '1200', describe: '1200px wide on a desktop', viewport: { width: 1200, height: 800 }, touch: false, textScale: 1 },
  { label: '320x2', describe: '320px wide on a phone at 200% text', viewport: { width: 320, height: 800 }, touch: true, textScale: 2 },
  { label: '400x2', describe: '400px wide on a phone at 200% text', viewport: { width: 400, height: 800 }, touch: true, textScale: 2 },
]

/** Characters of a focused element's name that `focused()` keeps. */
const FOCUS_TEXT_MAX = 40
/** How long `lesson()` waits for the key technique's first-look dialog, which a later open skips. */
const FIRST_LOOK_WAIT_MS = 1000

let resultCount = 0

/**
 * A stored result (`GameResult` in src/stores/results.ts) with plausible defaults that `fields`
 * override, for seeding `pepogrid.results`. Each call gets a fresh id and ends a minute after the last.
 * @param {Record<string, unknown>} fields
 */
export function result(fields = {}) {
  const n = resultCount++
  const grid = '0'.repeat(81)
  const outcome = fields.outcome ?? 'completed'
  return {
    id: `seed-${n}`, difficulty: 'easy', outcome,
    startedAt: new Date(Date.UTC(2026, 9, 1, 9, n)).toISOString(), endedAt: new Date(Date.UTC(2026, 9, 1, 10, n)).toISOString(),
    elapsed: 600, mistakes: 0, progress: outcome === 'completed' ? 100 : 40, puzzle: grid, solution: grid, finalBoard: grid,
    se: 1.2, hodokuScore: 100, hodokuLevel: 'easy', hardest: 'Hidden Single', ...fields,
  }
}

/** The saved game (`pepogrid.game`, see src/stores/game.ts), or null before one exists. */
const readSave = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pepogrid.game') ?? 'null'))

let reloadCount = 0

/**
 * Reloads `page` with localStorage edited before the app's own scripts run: `storage` sets keys (objects as JSON),
 * and `game` is merged into the saved game (`pepogrid.game`). An edit made with `page.evaluate` before a reload can be
 * undone: the app's one-second timer rewrites the whole saved game (`elapsed` ticks), and that write can land
 * after the edit. This init script applies once, on the next load, and a later reload leaves it alone.
 * @param {import('playwright-core').Page} page
 * @param {{ storage?: Record<string, unknown>, game?: Record<string, unknown> }} edits
 */
export async function reloadWith(page, { storage = {}, game } = {}) {
  const id = `pepogrid-reload-${reloadCount++}`
  await page.addInitScript(({ id, entries, game }) => {
    if (sessionStorage.getItem(id)) return
    sessionStorage.setItem(id, '1')
    for (const [key, value] of entries) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
    if (game) localStorage.setItem('pepogrid.game', JSON.stringify({ ...JSON.parse(localStorage.getItem('pepogrid.game')), ...game }))
  }, { id, entries: Object.entries(storage), game })
  await page.reload()
}

/**
 * Fills `grid` (81 numbers, 0 for empty) by backtracking; returns it, or null when it has no solution.
 * A solver of its own, since Node can't import src/lib's `solve`: sudoku.ts imports `./grid` with no file extension.
 */
function solve(grid) {
  const i = grid.indexOf(0)
  if (i < 0) return grid
  const r = Math.floor(i / 9), c = i % 9
  for (let d = 1; d <= 9; d++) {
    let free = true
    for (let k = 0; k < 9 && free; k++) {
      const boxCell = (3 * Math.floor(r / 3) + Math.floor(k / 3)) * 9 + 3 * Math.floor(c / 3) + (k % 3)
      free = grid[r * 9 + k] !== d && grid[k * 9 + c] !== d && grid[boxCell] !== d
    }
    if (!free) continue
    grid[i] = d
    if (solve(grid)) return grid
    grid[i] = 0
  }
  return null
}

/**
 * `touch` emulates a phone (no hover, coarse pointer), which gets the touch layout; without it the
 * page sees a mouse at any viewport size. `colorScheme` is the device theme the default *System*
 * setting follows. `storage` seeds localStorage, keyed as the stores persist
 * (`pepogrid.results`: `{ results: [...] }` built with `result()`, `pepogrid.settings`: `{ theme, ... }`), and the game
 * opens on it; objects are stored as JSON. `textScale` enlarges the root font size, as a player's
 * larger text setting does: 2 is UX_STANDARDS.md U19's 200%. A script passes no `browser`, and `close()`
 * ends the Edge it launched; a Playwright test passes its `browser` fixture, and `close()` ends only this game's context.
 * @param {{ reducedMotion?: 'reduce' | 'no-preference', viewport?: { width: number, height: number }, touch?: boolean, colorScheme?: 'light' | 'dark', storage?: Record<string, unknown>, textScale?: number, browser?: import('playwright-core').Browser }} options
 */
export async function openGame({ reducedMotion = 'no-preference', viewport = { width: 400, height: 800 }, touch = false, colorScheme = 'light', storage = {}, textScale = 1, browser: given } = {}) {
  const browser = given ?? await chromium.launch({ channel: 'msedge' })
  const context = await browser.newContext({ viewport, reducedMotion, colorScheme, hasTouch: touch, isMobile: touch })
  // On every load, so a reload keeps the size; the script can run before <html> exists, so it waits for it then.
  if (textScale !== 1)
    await context.addInitScript((scale) => {
      const apply = () => {
        if (!document.documentElement) return false
        document.documentElement.style.fontSize = `${scale * 100}%`
        return true
      }
      if (apply()) return
      new MutationObserver((_, observer) => apply() && observer.disconnect()).observe(document, { childList: true })
    }, textScale)
  const page = await context.newPage()
  const errors = []
  // Every screenshot path, listed by close() so the skill's Look step can be checked off.
  const shots = []
  const screenshot = page.screenshot.bind(page)
  page.screenshot = (options) => {
    if (options?.path) shots.push(options.path)
    return screenshot(options)
  }
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const ready = async () => {
    await page.waitForSelector('.cell')
    while ((await readSave(page))?.solution?.length !== 81) await page.waitForTimeout(50)
  }
  await page.goto(URL)
  await ready()
  if (Object.keys(storage).length) {
    // Seeded after a first load and read on a reload: on a fresh profile, main.ts's schema check drops saved results.
    await reloadWith(page, { storage })
    await ready()
  }

  return {
    page,
    /** Console and page errors seen so far. */
    errors,
    /** The saved game: puzzle, solution, values, notes, mistakes… as 81-cell arrays. */
    save: () => readSave(page),
    /** Screenshots one element to `path`, listed by `close()`, which `locator.screenshot()` isn't. */
    shoot: async (locator, path) => {
      await locator.screenshot({ path })
      shots.push(path)
    },
    /** Shows the header's *Install* pill, as Chromium does when the app can be installed. */
    offerInstall: () => page.evaluate(() => {
      const e = new Event('beforeinstallprompt')
      Object.assign(e, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed' }) })
      window.dispatchEvent(e)
    }),
    /**
     * Makes lesson position `name` (a key of src/data/lesson-positions.json, such as `naked-pair` or
     * `unique-rectangle-1`) the game in progress, with its digits and notes, and reloads. It reaches
     * states a fresh puzzle rarely shows: a given next technique, "beyond XY-Wing" (`unique-rectangle-1`),
     * a lesson with collapsed sections. The hardest technique stays the dealt puzzle's.
     */
    position: async (name) => {
      const p = JSON.parse(readFileSync(`${root}src/data/lesson-positions.json`, 'utf8'))[name]
      if (!p) throw new Error(`no lesson position "${name}"`)
      const values = [...p.values].map(Number)
      const game = {
        puzzle: [...p.puzzle].map(Number), values, solution: solve(values.slice()),
        notes: p.candidates.map((c) => [...c].reduce((mask, d) => mask | (1 << Number(d)), 0)),
      }
      await reloadWith(page, { game: { ...game, history: [], completed: false, selected: null } })
      await ready()
    },
    /** Board cell `i`, row-major from 0. */
    cell: (i) => page.locator('.cell').nth(i),
    /** Number pad button for digit `d` (1-9). */
    pad: (d) => page.locator('.pad .digit').nth(d - 1),
    /** Selects the first cell holding digit `d`, so its matching numbers and notes show; throws when none does. */
    select: async (d) => {
      const i = (await readSave(page)).values.indexOf(d)
      if (i < 0) throw new Error(`no cell holds ${d}`)
      await page.locator('.cell').nth(i).click()
    },
    /**
     * From the game, opens the key technique on its Next step tab, confirming the first look, and returns the
     * opened section's first lesson example: `example` (its locator, to screenshot), `grid` (its lesson grid)
     * and `step(n)`, which steps forward to step `n` (from 1) and waits for its counter. Call `position(name)`
     * first to pick the lesson; the example is the lesson's own, not drawn on that position. Throws when the
     * next technique has no lesson (`unique-rectangle-1`).
     */
    lesson: async () => {
      await page.locator('.controls .technique').click()
      const confirm = page.locator('dialog[open] .button.primary')
      if (await confirm.waitFor({ timeout: FIRST_LOOK_WAIT_MS }).then(() => true, () => false)) await confirm.click()
      await page.locator('.key-technique').waitFor()
      const example = page.locator('.lesson-example').first()
      if (!(await example.count())) throw new Error('the next technique has no lesson example')
      const next = example.locator('.stepper button').last()
      const counter = example.locator('.stepper .counter')
      return {
        example,
        grid: example.locator('.lesson-grid'),
        step: async (n) => {
          for (let s = Number((await counter.textContent()).match(/\d+/)[0]); s < n; s++) {
            if (await next.isDisabled()) throw new Error(`the example has no step ${n}`)
            await next.click()
            await page.waitForFunction(([el, want]) => el.textContent.match(/\d+/)[0] === String(want), [await counter.elementHandle(), s + 1])
          }
        },
      }
    },
    /**
     * The focused element by its aria-label, or its text when the label is missing or blank (aria-labelledby is not followed):
     * `button "Back"`, `button[role=tab] "Hardest"`, `div[role=grid] "Sudoku board"`, or `body` (focus lost). The name is cut at FOCUS_TEXT_MAX.
     */
    focused: () =>
      page.evaluate((max) => {
        const el = document.activeElement
        if (!el || el === document.body) return 'body'
        const role = el.getAttribute('role')
        const text = (el.getAttribute('aria-label')?.trim() || el.textContent || '').replace(/\s+/g, ' ').trim()
        return `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ''} "${text.length > max ? `${text.slice(0, max)}…` : text}"`
      }, FOCUS_TEXT_MAX),
    /**
     * Text cut off or spilling: every button whose content is wider than it or that passes the viewport's
     * edge, and every other element holding its own text (a 1px, screen-reader-only one excepted) that is wider than its own box (it spills into
     * its neighbour) or runs past its card (`.card`, `.surface`) or the viewport. Inside a lesson grid's cell
     * (`.grid-cell`; the board's cells are buttons, checked only for width), text taller than its box, or past
     * the cell's bottom, counts too: it spills into the cell below. A page wider than the viewport the
     * script last set (on open or with `setViewportSize`) is reported too (`page wider than viewport: 343px > 320px`): under touch emulation the
     * browser widens its viewport to fit the content, so the checks above see nothing wrong there.
     */
    clipped: () =>
      page.evaluate((requested) => {
        const past = (el, edge) => {
          const { left, right } = el.getBoundingClientRect()
          return left < edge.left - 0.5 || right > edge.right + 0.5
        }
        // Read out, never seen (a screen reader's live region, 1px wide): its text can't be clipped on screen.
        const unseen = (el) => {
          for (let e = el; e; e = e.parentElement) {
            const { width, height } = e.getBoundingClientRect()
            if (width <= 1 && height <= 1) return true
          }
          return false
        }
        const viewport = { left: 0, right: innerWidth }
        const buttons = [...document.querySelectorAll('button')].filter((b) => b.scrollWidth > b.clientWidth || past(b, viewport))
        const text = [...document.querySelectorAll('body *:not(button, button *)')].filter((el) => {
          if (!el.checkVisibility() || unseen(el) || ![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) return false
          // An inline element has no box width of its own to spill out of.
          const boxed = getComputedStyle(el).display !== 'inline'
          const spills = boxed && el.scrollWidth > el.clientWidth + 1
          const card = el.closest('.card, .surface')
          const cell = el.closest('.grid-cell')
          const below = cell && ((boxed && el.scrollHeight > el.clientHeight + 1) || el.getBoundingClientRect().bottom > cell.getBoundingClientRect().bottom + 0.5)
          return spills || below || past(el, card ? card.getBoundingClientRect() : viewport)
        })
        const widened = document.documentElement.scrollWidth > requested ? [`page wider than viewport: ${document.documentElement.scrollWidth}px > ${requested}px`] : []
        return [...widened, ...[...buttons, ...text].map((el) => el.textContent.trim())]
      }, page.viewportSize().width),
    /** Closes the game's browser (or only its context, for a given browser) and prints every screenshot this page saved. */
    close: async () => {
      if (shots.length) console.log(`Screenshots to look at:\n${shots.map((p) => `  ${p}`).join('\n')}`)
      await (given ? context : browser).close()
    },
  }
}

/** Width of one screenshot in a sheet. */
const SHEET_COLUMN_PX = 600
/** Space between a sheet's screenshots, and around them. */
const SHEET_GAP_PX = 16

/**
 * Tiles screenshots of one viewport width into one labelled image at `out`, so one Read shows a state
 * in several themes or steps. Prints the sheet's path, which the skill's Look step then opens.
 * @param {string[]} paths
 * @param {string} out
 * @param {number} columns screenshots to a row
 */
export async function sheet(paths, out, columns = 2) {
  const tiles = paths
    .map((p) => `<figure><figcaption>${basename(p)}</figcaption><img src="data:image/png;base64,${readFileSync(p).toString('base64')}"></figure>`)
    .join('')
  const browser = await chromium.launch({ channel: 'msedge' })
  const page = await browser.newPage({ viewport: { width: columns * (SHEET_COLUMN_PX + SHEET_GAP_PX) + SHEET_GAP_PX, height: 600 } })
  await page.setContent(`<style>
    body { display: grid; grid-template-columns: repeat(${columns}, ${SHEET_COLUMN_PX}px); gap: ${SHEET_GAP_PX}px; align-items: start; margin: ${SHEET_GAP_PX}px; font: 14px system-ui; }
    figure { margin: 0; } img { width: 100%; border: 1px solid #999; }
  </style>${tiles}`)
  await page.screenshot({ path: out, fullPage: true })
  await browser.close()
  console.log(`Sheet to look at:\n  ${out}`)
}

