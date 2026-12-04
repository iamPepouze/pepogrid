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

/** Every visible target smaller than 24x24px (U18) whose 24px circle touches another target or another undersized target's circle (WCAG 2.5.8). */
const smallTargets = (min) => {
  // Everything a pointer can land on: native controls, a disclosure's summary, and a control built from a role.
  const selector = 'button, a[href], input, select, textarea, summary, [role=tab], [role=button], [role=link], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=checkbox], [role=radio], [role=switch]'
  const modal = document.querySelector('dialog[open]')
  const targets = [...document.querySelectorAll(selector)]
    // With a modal dialog open, the page behind it can't be tapped.
    .filter((el) => (!modal || modal.contains(el)) && el.checkVisibility())
    // A radio or switch inside a label is tapped through its label, so the label is the target.
    .map((el) => ({ el, box: (el.closest('label') ?? el).getBoundingClientRect() }))
    // Read out, never seen (a screen reader's live region, 1px wide).
    .filter(({ box }) => box.width > 1 || box.height > 1)
  // 2.5.8's inline exception: a link in a line of text is as small as the text.
  const inline = ({ el }) => el.matches('a') && [...el.parentNode.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
  const small = targets.filter((t) => !inline(t) && (t.box.width < min || t.box.height < min))
  const centre = ({ box }) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
  const r = min / 2
  return small
    .filter((t) => {
      // 2.5.8's spacing exception: a circle of min px centred on the target touches no other target, and no other undersized target's circle.
      const { x, y } = centre(t)
      return targets.some((o) => {
        if (o === t || o.el.contains(t.el) || t.el.contains(o.el)) return false
        const b = o.box
        const dx = Math.max(b.left - x, 0, x - b.right)
        const dy = Math.max(b.top - y, 0, y - b.bottom)
        if (dx * dx + dy * dy < r * r) return true
        // Two circles of radius r meet when their centres are closer than 2r.
        if (!small.includes(o)) return false
        const c = centre(o)
        return Math.hypot(c.x - x, c.y - y) < min
      })
    })
    .map(({ el, box }) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}" ${Math.round(box.width * 10) / 10}x${Math.round(box.height * 10) / 10}`)
}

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
