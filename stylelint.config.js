/**
 * Stylelint for src/style.css and every .vue <style> block (CODING_STANDARDS.md C2).
 * A local plugin rule (for example C3's) goes in `plugins`, as a path to its module, and is switched on in `rules`.
 */
export default {
  extends: ['stylelint-config-standard', 'stylelint-config-html/vue'],
  plugins: [],
  // A disable comment names its reason: `/* stylelint-disable rule -- why */`.
  reportDescriptionlessDisables: true,
  reportNeedlessDisables: true,
  rules: {
    // C2: colours come from the theme tokens defined in src/style.css, never a literal.
    'color-named': 'never',
    'color-no-hex': true,
    'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix'],

    // The standard config's rules that conflict with the current CSS are off, so no stylesheet is reformatted.
    'alpha-value-notation': null,
    'color-function-notation': null,
    'color-hex-length': null,
    'comment-empty-line-before': null,
    'custom-property-empty-line-before': null,
    'declaration-block-no-redundant-longhand-properties': null,
    'declaration-empty-line-before': null,
    'media-feature-range-notation': null,
    'no-descending-specificity': null,
    'no-duplicate-selectors': null,
    'rule-empty-line-before': null,
  },
}
