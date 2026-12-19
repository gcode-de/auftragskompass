import { expect, test } from '@playwright/test';

// DESIGN-94 (UX-Review Nr. 46): the operator sees German dates and times in
// the administration and its look screenshots. The browser therefore runs
// with the operator locale and timezone instead of the runner default.
test('the browser runs with the operator locale and timezone', async ({
  page,
}) => {
  await page.goto('/');
  expect(await page.evaluate(() => navigator.language)).toBe('de-DE');
  expect(
    await page.evaluate(
      () => new Intl.DateTimeFormat().resolvedOptions().timeZone,
    ),
  ).toBe('Europe/Berlin');
});
