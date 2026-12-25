// The solved banner's layout: Play again sits beside the summary, or below it when the two don't fit side by side.
import { expect, test } from '@playwright/test'
import { SIZES } from './helpers.mjs'
import { openScreen } from './screens.mjs'

/** Rounding allowed between two edges that should line up. */
const TOLERANCE_PX = 1

/** The solved banner's content box, and the boxes of its summary and its button. */
const boxes = (page) =>
  page.locator('.win').evaluate((banner) => {
    const box = (el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    const { left, right } = box(banner)
    const style = getComputedStyle(banner)
    const inset = (side) => parseFloat(style[`padding${side}`]) + parseFloat(style[`border${side}Width`])
    return {
      content: { left: left + inset('Left'), right: right - inset('Right') },
      summary: box(banner.querySelector('p')),
      button: box(banner.querySelector('button')),
    }
  })

for (const size of SIZES) {
  const below = size.textScale === 2
  test(`Play again sits ${below ? 'below the summary, as wide as the banner,' : 'beside the summary'} at ${size.describe}`, async ({ browser }) => {
    const app = await openScreen('the game, solved', size, { browser })
    try {
      const { content, summary, button } = await boxes(app.page)
      expect(Math.abs(button.right - content.right)).toBeLessThanOrEqual(TOLERANCE_PX)
      if (below) {
        expect(button.top).toBeGreaterThanOrEqual(summary.bottom)
        expect(Math.abs(button.left - content.left)).toBeLessThanOrEqual(TOLERANCE_PX)
      } else {
        expect(button.left).toBeGreaterThanOrEqual(summary.right)
        expect(button.top).toBeLessThan(summary.bottom)
        expect(button.bottom).toBeGreaterThan(summary.top)
      }
    } finally {
      await app.close()
    }
  })
}
