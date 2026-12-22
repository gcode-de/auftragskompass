import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

// DESIGN-92 (UX-Review Nr. 44, Abnahme): no empty state may name an action
// that is not visibly labeled. The scan reads the shipped sources so a new
// empty state fails here before it ships; the component tests pin the
// rendered buttons of the two known empty states.
test('no empty state names an action without a visible label', () => {
  const dir = 'apps/admin/src';
  const files = readdirSync(dir).filter((name) => name.endsWith('.tsx'));
  let references = 0;
  for (const file of files) {
    const source = readFileSync(`${dir}/${file}`, 'utf8');
    // An empty-state text starts with "Noch keine"/"Keine" and may name an
    // action in German quotes; the text node itself carries no markup. Only
    // quoted phrases ending in an action verb count as an action reference -
    // a quoted template name or state („Fotos verfügbar") is not one.
    for (const match of source.matchAll(
      /(?:Noch keine|Keine)[^„“<]{0,120}„([^„“]+(?:anlegen|erstellen|hinzufügen|aktualisieren|laden|hochladen|öffnen|absenden|senden|importieren|speichern|bearbeiten|duplizieren|exportieren))“/g,
    )) {
      const action = match[1];
      if (!action) continue;
      references += 1;
      const escaped = action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expect(
        new RegExp(`>\\s*${escaped}\\s*<`).test(source),
        `${file}: the empty state names „${action}“ but no button shows that text`,
      ).toBe(true);
    }
  }
  // The scan must keep seeing the real references, or it proves nothing.
  expect(references).toBeGreaterThan(0);
});
