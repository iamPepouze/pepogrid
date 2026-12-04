// Every screen in the ux skill's Audit list that the dev-server suite can reach, each driven to the way a
// player gets there. `openScreen(name, size, { browser })` opens the game at a size and goes to the screen;
// a spec loops over `SCREENS` and `SIZES` to check one rule on every screen (`reflow.spec.mjs` does U19).
// *Update* shows only on a build, so drive-app's Updates section keeps it.
import { openGame, result } from './helpers.mjs'

/** The key technique's confirmation dialogs name this button; both are the dialog's `Show` or `Reveal`. */
const CONFIRM = 'dialog[open] .button.primary'

/** Waits for a modal dialog to be open, so a screenshot or a check never sees it mid-open. */
const dialogOpen = (app) => app.page.locator('dialog[open]').waitFor()

/** From the game, opens the key technique on Next step, confirming the first look. */
async function openKeyTechnique(app) {
  await app.page.locator('.controls .technique').click()
  await dialogOpen(app)
  await app.page.locator(CONFIRM).click()
  await app.page.locator('.key-technique').waitFor()
}

/** From the game, opens Statistics. */
async function openStatistics(app) {
  await app.page.getByRole('button', { name: 'Statistics' }).click()
  await app.page.locator('.statistics').waitFor()
}

/**
 * Results for the Statistics tab the game opens on (`easy`): wins and abandoned games with the widest
 * content a row holds (two-digit mistakes, a long time, the longest technique name, a key revealed).
 */
const GAMES = [
  result({ mistakes: 12, elapsed: 5025, hardest: 'Hidden Single' }),
  result({ outcome: 'abandoned', progress: 40, elapsed: 910, hardest: 'Swordfish', se: 4.4 }),
  result({ mistakes: 0, elapsed: 215, hardest: 'X-Wing', se: 3.2, revealedKeyTechnique: true }),
  result({ mistakes: 2, elapsed: 640, hardest: 'Naked Pair', se: 2.3 }),
  result({ difficulty: 'hard', mistakes: 7, elapsed: 3600, hardest: 'XY-Wing', se: 4.2 }),
]

/**
 * Screen name -> `{ storage?, open(app) }`. `storage` seeds localStorage before the screen opens;
 * `open` drives the open game to the screen, as a player does. A screen's name is what the allowance map
 * and a test title print, so name it for what the player sees. A new screen is one entry here.
 */
export const SCREENS = {
  'the game': { open: async () => {} },
  'the game, solved': {
    open: async (app) => {
      // Master with a rating that reads long, so the banner shows its longest line (SE, HoDoKu, the hardest technique).
      await app.page.evaluate(() => {
        const g = JSON.parse(localStorage.getItem('pepogrid.game'))
        const rating = { ...g.rating, se: 8, hodokuScore: 12345, hodokuLevel: 'extreme', hardest: 'Bidirectional Cycle' }
        localStorage.setItem('pepogrid.game', JSON.stringify({ ...g, difficulty: 'master', rating, values: g.solution, notes: g.solution.map(() => 0), history: [], completed: true, selected: null }))
      })
      await app.page.reload()
      await app.page.locator('.win').waitFor()
    },
  },
  'the difficulty menu': {
    open: async (app) => {
      await app.page.locator('.difficulty-menu .trigger').click()
      await app.page.locator('.difficulty-menu [role=menu]').waitFor()
    },
  },
  'the settings menu': {
    open: async (app) => {
      await app.page.locator('.settings .trigger').click()
      await app.page.locator('.settings [role=dialog]').waitFor()
    },
  },
  'the header with Install': {
    open: async (app) => {
      await app.offerInstall()
      await app.page.locator('.pill').waitFor()
    },
  },
  'the New game dialog': {
    open: async (app) => {
      // A note is progress, so New game asks before dropping it.
      await app.page.getByRole('button', { name: 'Fill notes' }).click()
      await app.page.getByRole('button', { name: 'New game' }).click()
      await dialogOpen(app)
    },
  },
  'the Reset statistics dialog': {
    storage: { 'pepogrid.results': { results: GAMES } },
    open: async (app) => {
      await openStatistics(app)
      await app.page.locator('.reset').click()
      await dialogOpen(app)
    },
  },
  'the key technique dialog on Next step': {
    open: async (app) => {
      await app.page.locator('.controls .technique').click()
      await dialogOpen(app)
    },
  },
  'the key technique dialog on Hardest': {
    open: async (app) => {
      await openKeyTechnique(app)
      await app.page.locator('#key-technique-tab-hardest').click()
      await dialogOpen(app)
    },
  },
  'Statistics with no games': { open: openStatistics },
  'Statistics with games': { storage: { 'pepogrid.results': { results: GAMES } }, open: openStatistics },
  'the key technique on Next step': { open: openKeyTechnique },
  'the key technique on Hardest': {
    open: async (app) => {
      await openKeyTechnique(app)
      await app.page.locator('#key-technique-tab-hardest').click()
      await app.page.locator(CONFIRM).click()
      await app.page.locator('#key-technique-tab-hardest[aria-selected=true]').waitFor()
    },
  },
  'a key technique lesson at its second step': {
    open: async (app) => {
      await app.position('naked-pair')
      await (await app.lesson()).step(2)
    },
  },
  'a key technique lesson with a collapsed section opened': {
    open: async (app) => {
      await app.position('naked-pair')
      await app.lesson()
      await app.page.locator('details > summary').first().click()
      await app.page.locator('details[open]').first().waitFor()
    },
  },
}

/**
 * Opens the game at `size` (an entry of `SIZES`) and goes to `screen`, a key of `SCREENS`. Returns
 * `openGame`'s app; the caller closes it. `browser` is Playwright's fixture; `storage` adds to the screen's own.
 * @param {keyof typeof SCREENS} screen
 * @param {Parameters<typeof openGame>[0] & { label: string }} size
 * @param {{ browser?: import('playwright-core').Browser, storage?: Record<string, unknown> }} [options]
 */
export async function openScreen(screen, size, { browser, storage = {} } = {}) {
  const { storage: own = {}, open } = SCREENS[screen]
  const app = await openGame({ ...size, browser, storage: { ...own, ...storage } })
  try {
    await open(app)
    return app
  } catch (error) {
    await app.close()
    throw error
  }
}
