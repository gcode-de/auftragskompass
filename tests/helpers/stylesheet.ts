import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Nr. 47 (DESIGN-95): the shipped stylesheet lives in ordered area files
// under apps/admin/src/styles; the numeric prefixes are the import order of
// main.tsx. Reading them concatenated gives structural checks the same text
// a browser loads, so the rules and tokens stay asserted as before.
export function readStylesheet() {
  const dir = resolve(process.cwd(), 'apps/admin/src/styles');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.css'))
    .sort()
    .map((name) => readFileSync(resolve(dir, name), 'utf8'))
    .join('\n');
}
