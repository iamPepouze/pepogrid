/**
 * Stylelint rule for CODING_STANDARDS.md C3: a keyframe animation, or a transition longer than a quick
 * control feedback, needs a `@media (prefers-reduced-motion: reduce)` block in the same stylesheet (the
 * same `<style>` block of a .vue file) that resets the same selector: `animation: none`, `transition: none`
 * or a zero duration. A reset on another selector doesn't count. Limit: a nested CSS rule is keyed on its
 * own selector, not the resolved one (no `src` style nests today).
 * Wired in stylelint.config.js; tested in stylelint-reduced-motion.test.mjs.
 */
import stylelint from 'stylelint'

export const ruleName = 'pepogrid/reduced-motion-override'

/** C3: a transition of this many seconds or less is quick control feedback and needs no override. */
export const QUICK_TRANSITION_SECONDS = 0.15

const messages = stylelint.utils.ruleMessages(ruleName, {
  animation: 'A keyframe animation needs a "@media (prefers-reduced-motion: reduce)" block that sets "animation: none" (C3)',
  transition: `A transition longer than ${QUICK_TRANSITION_SECONDS}s needs a "@media (prefers-reduced-motion: reduce)" block that sets "transition: none" (C3)`,
})

const TIME = /(?<![\w.-])(\d*\.?\d+)(ms|s)(?![\w-])/g

/** The layers of a comma-separated value, ignoring commas inside parentheses. */
function layers(value) {
  const out = []
  let depth = 0
  let start = 0
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++
    else if (value[i] === ')') depth--
    else if (value[i] === ',' && depth === 0) {
      out.push(value.slice(start, i))
      start = i + 1
    }
  }
  out.push(value.slice(start))
  return out
}

/** Each layer's duration in seconds: the first time in it (the second is the delay). Null when it has none, such as `var()`. */
function durations(value) {
  return layers(value).map((layer) => {
    const m = [...layer.matchAll(TIME)][0]
    return m ? parseFloat(m[1]) / (m[2] === 'ms' ? 1000 : 1) : null
  })
}

const isReducedMotion = (atRule) => atRule.name === 'media' && /\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/i.test(atRule.params)

/** The kind of motion a declaration starts, `'animation'` or `'transition'`, or null when it is none or quick. */
function motionOf(decl) {
  const prop = decl.prop.toLowerCase()
  const value = decl.value.trim().toLowerCase()
  if (prop === 'animation' || prop === 'animation-name') {
    return layers(value).some((layer) => layer.trim() !== 'none' && layer.trim() !== '') ? 'animation' : null
  }
  if (prop === 'transition' || prop === 'transition-duration') {
    return durations(value).some((seconds) => seconds !== null && seconds > QUICK_TRANSITION_SECONDS) ? 'transition' : null
  }
  return null
}

/** The kind of motion a declaration in a reduced-motion block turns off, or null. */
function offOf(decl) {
  const prop = decl.prop.toLowerCase()
  const value = decl.value.trim().toLowerCase()
  if (prop === 'animation' || prop === 'animation-name') return value === 'none' ? 'animation' : null
  if (prop === 'transition') {
    const quiet = layers(value).every((layer) => layer.trim() === 'none' || durations(layer)[0] === 0)
    return quiet ? 'transition' : null
  }
  if (prop === 'transition-duration') return durations(value).every((seconds) => seconds === 0) ? 'transition' : null
  return null
}

/** The selectors of the rule a declaration sits in, whitespace collapsed: a reset counts only for the selector that declares the motion. */
function selectorsOf(decl) {
  let rule = decl.parent
  while (rule && rule.type !== 'rule') rule = rule.parent
  return (rule?.selector ?? '').split(',').map((s) => s.trim().replace(/\s+/g, ' '))
}

const rule = (primary) => (root, result) => {
  if (!stylelint.utils.validateOptions(result, ruleName, { actual: primary })) return

  const turnedOff = new Set()
  root.walkAtRules('media', (atRule) => {
    if (!isReducedMotion(atRule)) return
    atRule.walkDecls((decl) => {
      const kind = offOf(decl)
      if (kind) for (const selector of selectorsOf(decl)) turnedOff.add(`${kind} ${selector}`)
    })
  })

  root.walkDecls((decl) => {
    for (let p = decl.parent; p; p = p.parent) if (p.type === 'atrule' && isReducedMotion(p)) return
    const kind = motionOf(decl)
    // Each selector the declaration applies to needs its own reset.
    if (kind && !selectorsOf(decl).every((selector) => turnedOff.has(`${kind} ${selector}`))) {
      stylelint.utils.report({ ruleName, result, node: decl, message: messages[kind] })
    }
  })
}

rule.ruleName = ruleName
rule.messages = messages

export default stylelint.createPlugin(ruleName, rule)
