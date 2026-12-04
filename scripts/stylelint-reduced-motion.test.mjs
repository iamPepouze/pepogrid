import stylelint from 'stylelint'
import { describe, expect, it } from 'vitest'
import { QUICK_TRANSITION_SECONDS, ruleName } from './stylelint-reduced-motion.mjs'

const OVERRIDE = '@media (prefers-reduced-motion: reduce) { .a { transition: none; animation: none; } }'

/** The messages Stylelint reports for a stylesheet, with only the reduced-motion rule on. */
async function warnings(code) {
  const { results } = await stylelint.lint({
    code,
    config: { plugins: ['./scripts/stylelint-reduced-motion.mjs'], rules: { [ruleName]: true } },
  })
  return results[0].warnings.map((w) => w.text)
}

describe('the reduced-motion Stylelint rule (CODING_STANDARDS.md C3)', () => {
  it('keeps the quick-feedback threshold at 0.15s', () => {
    expect(QUICK_TRANSITION_SECONDS).toBe(0.15)
  })

  it('passes a stylesheet with no motion', async () => {
    expect(await warnings('.a { color: red; }')).toEqual([])
  })

  it('passes a short transition with no override', async () => {
    expect(await warnings('.a { transition: transform 0.15s; }')).toEqual([])
    expect(await warnings('.a { transition: transform 100ms; }')).toEqual([])
  })

  it('fails a long transition with no override', async () => {
    expect(await warnings('.a { transition: opacity 0.8s ease; }')).toHaveLength(1)
    expect(await warnings('.a { transition: color 150ms, opacity 0.3s; }')).toHaveLength(1)
  })

  it('passes a long transition with an override', async () => {
    expect(await warnings(`.a { transition: opacity 0.8s ease; } ${OVERRIDE}`)).toEqual([])
  })

  it('fails a keyframe animation with no override', async () => {
    expect(await warnings('.a { animation: glow 1s ease-in-out; } @keyframes glow { to { opacity: 0; } }')).toHaveLength(1)
  })

  it('passes a keyframe animation with an override', async () => {
    expect(await warnings(`.a { animation: glow 1s; } ${OVERRIDE}`)).toEqual([])
  })

  it('does not take an override for one property as the other', async () => {
    const onlyAnimation = '@media (prefers-reduced-motion: reduce) { .a { animation: none; } }'
    expect(await warnings(`.a { transition: opacity 1s; } ${onlyAnimation}`)).toHaveLength(1)
  })

  it('does not take a reduced-motion block that keeps the motion as an override', async () => {
    const keeps = '@media (prefers-reduced-motion: reduce) { .a { transition: opacity 1s; } }'
    expect(await warnings(`.a { transition: opacity 1s; } ${keeps}`)).toHaveLength(1)
  })

  it('does not take an override for one selector as another', async () => {
    expect(await warnings(`.b { transition: opacity 1s; } ${OVERRIDE}`)).toHaveLength(1)
    expect(await warnings(`.a { transition: opacity 1s; } .b { animation: glow 1s; } ${OVERRIDE}`)).toHaveLength(1)
  })

  it('takes an override for the same selector, however spaced or listed', async () => {
    const spaced = '@media (prefers-reduced-motion: reduce) { .x   .a,\n .y { transition: none; } }'
    expect(await warnings(`.x .a { transition: opacity 1s; } ${spaced}`)).toEqual([])
    expect(await warnings(`.y { transition: opacity 1s; } ${spaced}`)).toEqual([])
  })

  it('does not count a no-preference block as an override', async () => {
    const wrong = '@media (prefers-reduced-motion: no-preference) { .a { transition: none; } }'
    expect(await warnings(`.a { transition: opacity 1s; } ${wrong}`)).toHaveLength(1)
  })
})
