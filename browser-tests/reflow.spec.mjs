// UX_STANDARDS.md U19 on every screen in the ux skill's Audit list: no clipped text and no sideways
// scroll at the five sizes. A known failure is allowed in allowances.mjs with the issue that tracks it.
import { expect, test } from '@playwright/test'
import { ALLOWED, allowanceKey, settle } from './allowances.mjs'
import { SIZES } from './helpers.mjs'
import { SCREENS, openScreen } from './screens.mjs'

for (const screen of Object.keys(SCREENS)) {
  for (const size of SIZES) {
    test(`${screen} has no clipped text and no sideways scroll at ${size.describe}`, async ({ browser }) => {
      const app = await openScreen(screen, size, { browser })
      try {
        // clipped() also reports a page wider than the viewport, which U19 forbids.
        settle('U19', screen, size, await app.clipped())
      } finally {
        await app.close()
      }
    })
  }
}

test('every U19 allowance names a screen and a size the suite has', () => {
  const known = new Set(Object.keys(SCREENS).flatMap((screen) => SIZES.map((size) => allowanceKey(screen, size))))
  expect(Object.keys(ALLOWED.U19).filter((key) => !known.has(key))).toEqual([])
})
