// The game screen, as a player sees it on a fresh load. Each test opens the whole app on the Vite dev
// server (playwright.config.mjs starts it) through the helpers drive-app shares.
import { expect, test } from '@playwright/test'
import { SIZES, openGame } from './helpers.mjs'

for (const size of SIZES) {
  test(`the game screen has no clipped text and no sideways scroll at ${size.describe}`, async ({ browser }) => {
    // The size's label and description are ignored by openGame.
    const app = await openGame({ ...size, browser })
    try {
      // clipped() also reports a page wider than the viewport, which UX_STANDARDS.md U19 forbids.
      expect(await app.clipped()).toEqual([])
    } finally {
      await app.close()
    }
  })
}
