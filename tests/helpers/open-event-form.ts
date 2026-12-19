import { expect, type Page } from '@playwright/test';

// DESIGN-85 (UX-Review Nr. 37): the record opens as an overview; the edit
// form is a deliberate step. Tests that work on the record's own fields ask
// for the form first, exactly like the operator does. The helper is
// idempotent: an open form stays open.
export async function openEventForm(page: Page) {
  const editor = page.getByRole('region', {
    name: 'Eventstammdaten direkt bearbeiten',
  });
  if (await editor.isVisible()) return;
  const toggle = page.getByRole('button', {
    name: /Alle Angaben (bearbeiten|schließen)/,
  });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(editor).toBeVisible();
}
