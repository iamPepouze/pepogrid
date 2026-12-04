// UX_STANDARDS.md U18 (every control is at least 24x24 CSS px, or has 24px of clear space) on every screen in
// the ux skill's Audit list at the five sizes, and U21's recorded figures for the number pad and the game
// controls at 320 and 400px with touch. A known failure is allowed in allowances.mjs with the issue that tracks it.
import { expect, test } from '@playwright/test'
import { ALLOWED, allowanceKey, settle } from './allowances.mjs'
import { SIZES } from './helpers.mjs'
import { SCREENS, openScreen } from './screens.mjs'

/** U18's smallest target, in CSS px. */
const TARGET_MIN_PX = 24

// U21's figures. Changing one means editing UX_STANDARDS.md's U21 and this on purpose.
/** U21: a digit's tap area at 320px wide, for digits 2 to 8. */
const PAD_TAP_WIDTH_320_PX = 33
/** U21: a digit's tap area at 400px wide, for digits 2 to 8. */
const PAD_TAP_WIDTH_400_PX = 42
/** U21: digits 1 and 9 have this much less width, since their outer edge stays the pad's. */
const PAD_TAP_EDGE_LESS_PX = 2
/** U21: a digit's tap area is at least this tall. */
const PAD_TAP_HEIGHT_PX = 44
/** U21: the game controls are at least this tall. */
const CONTROL_HEIGHT_PX = 52
/** U21: the game controls are at least this wide at 320px. */
const CONTROL_WIDTH_PX = 53

/** The widths U21's figures are recorded for. */
const PAD_TAP_WIDTH_PX = { 320: PAD_TAP_WIDTH_320_PX, 400: PAD_TAP_WIDTH_400_PX }

/** Every visible button, link, input and tab smaller than 24x24px whose 24px circle touches another one. */
const smallTargets = (min) =>
  [...document.querySelectorAll('button, a[href], input, select, textarea, [role=tab]')]
    .filter((el) => {
      // With a modal dialog open, the page behind it can't be tapped.
      const modal = document.querySelector('dialog[open]')
      if (modal && !modal.contains(el)) return false
      if (!el.checkVisibility()) return false
      // 2.5.8's inline exception: a link in a line of text is as small as the text.
      if (el.matches('a') && [...el.parentNode.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) return false
      const { width, height } = el.getBoundingClientRect()
      // Read out, never seen (a screen reader's live region, 1px wide).
      return width > 1 || height > 1
    })
    // A radio or switch inside a label is tapped through its label, so the label is the target.
    .map((el) => ({ el, box: (el.closest('label') ?? el).getBoundingClientRect() }))
    .filter(({ box }) => box.width < min || box.height < min)
    .filter(({ el, box }) => {
      // 2.5.8's spacing exception: a circle of min px centred on the target touches no other target.
      const cx = box.left + box.width / 2
      const cy = box.top + box.height / 2
      const r = min / 2
      const modal = document.querySelector('dialog[open]')
      const others = [...document.querySelectorAll('button, a[href], input, select, textarea, [role=tab]')].filter((o) => o !== el && o.checkVisibility() && !el.contains(o) && !o.contains(el) && (!modal || modal.contains(o)))
      const touches = others.some((o) => {
        const b = o.getBoundingClientRect()
        const dx = Math.max(b.left - cx, 0, cx - b.right)
        const dy = Math.max(b.top - cy, 0, cy - b.bottom)
        return dx * dx + dy * dy < r * r
      })
      return touches
    })
    .map(({ el, box }) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}" ${Math.round(box.width * 10) / 10}x${Math.round(box.height * 10) / 10}`)

/** Digits' tap areas (`.slot`) and the game controls that miss U21's figures at this width. */
const missedFigures = (figures) => {
  const failures = []
  const width = innerWidth
  const slots = [...document.querySelectorAll('.pad .slot')].filter((el) => el.checkVisibility())
  slots.forEach((slot, i) => {
    const { width: w, height: h } = slot.getBoundingClientRect()
    const need = figures.padWidth[width] - (i === 0 || i === slots.length - 1 ? figures.edgeLess : 0)
    if (w < need - 0.5 || h < figures.padHeight - 0.5) failures.push(`digit ${i + 1}'s tap area ${Math.round(w * 10) / 10}x${Math.round(h * 10) / 10}, wants ${need}x${figures.padHeight}`)
  })
  for (const control of document.querySelectorAll('.controls .control')) {
    if (!control.checkVisibility()) continue
    const { width: w, height: h } = control.getBoundingClientRect()
    if (w < figures.controlWidth - 0.5 || h < figures.controlHeight - 0.5) failures.push(`control "${(control.getAttribute('aria-label') || control.textContent).trim()}" ${Math.round(w * 10) / 10}x${Math.round(h * 10) / 10}, wants ${figures.controlWidth}x${figures.controlHeight}`)
  }
  return failures
}

for (const screen of Object.keys(SCREENS)) {
  for (const size of SIZES) {
    test(`every control on ${screen} is big enough at ${size.describe}`, async ({ browser }) => {
      const app = await openScreen(screen, size, { browser })
      try {
        const errors = []
        const tiny = await app.page.evaluate(smallTargets, TARGET_MIN_PX)
        try {
          settle('U18', screen, size, tiny)
        } catch (e) {
          errors.push(e)
        }
        // The pad and controls are the game's: its two screens show them for play, the rest only show them behind something else.
        if (screen.startsWith('the game') && size.touch && PAD_TAP_WIDTH_PX[size.viewport.width]) {
          const figures = { padWidth: PAD_TAP_WIDTH_PX, edgeLess: PAD_TAP_EDGE_LESS_PX, padHeight: PAD_TAP_HEIGHT_PX, controlWidth: CONTROL_WIDTH_PX, controlHeight: CONTROL_HEIGHT_PX }
          try {
            settle('U21', screen, size, await app.page.evaluate(missedFigures, figures))
          } catch (e) {
            errors.push(e)
          }
        }
        if (errors.length) throw new Error(errors.map((e) => e.message).join('\n'))
      } finally {
        await app.close()
      }
    })
  }
}

for (const rule of ['U18', 'U21']) {
  test(`every ${rule} allowance names a screen and a size the suite has`, () => {
    const known = new Set(Object.keys(SCREENS).flatMap((screen) => SIZES.map((size) => allowanceKey(screen, size))))
    expect(Object.keys(ALLOWED[rule]).filter((key) => !known.has(key))).toEqual([])
  })
}
