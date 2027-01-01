import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { WIDGET_STYLES } from '../../apps/availability-widget/src/styles.js';

// TOUCH-01: a finger leaves `:hover` behind on the tapped element, so every
// hover rule stands inside `@media (hover: hover)`.
const styles = new URL('../../apps/admin/src/styles/', import.meta.url);
function unguarded(css: string) {
  const found: string[] = [],
    open: string[] = [];
  let prelude = '';
  for (const char of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (char === '{') {
      const rule = prelude.trim();
      if (
        rule.includes(':hover') &&
        !open.some((outer) => /\(hover:\s*hover\)/.test(outer))
      )
        found.push(rule);
      open.push(rule);
      prelude = '';
    } else if (char === '}') {
      open.pop();
      prelude = '';
    } else prelude = char === ';' ? '' : prelude + char;
  }
  return found;
}
test('hover rules apply only to devices that can hover', () => {
  expect(unguarded('a:hover { color: red }')).toEqual(['a:hover']);
  for (const file of readdirSync(styles))
    expect(
      unguarded(readFileSync(new URL(file, styles), 'utf8')),
      file,
    ).toEqual([]);
  expect(unguarded(WIDGET_STYLES)).toEqual([]);
});
