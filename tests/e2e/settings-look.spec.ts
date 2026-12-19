import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// DESIGN-80 (UX-Schritt 4): the settings area, including the confirmed
// Telegram deactivation (DESIGN-78), keeps its look in both themes and at
// mobile and desktop widths. All API data is synthetic.
const widths = [390, 1280] as const;

test('the settings area and the deactivation dialog stay readable in both themes', async ({
  page,
}) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/settings/telegram')
      return route.fulfill({
        json: {
          configured: true,
          chatId: 'fictional-chat-84',
          topicId: null,
        },
      });
    // The same shapes the resource look-spec uses: the shell mounts every
    // workspace, so list endpoints must answer with their real structure.
    if (path === '/api/v1/resources') return route.fulfill({ json: [] });
    if (path === '/api/v1/resource-blocks')
      return route.fulfill({
        json: { units: [], blocks: [], timeZone: 'Europe/Berlin' },
      });
    if (path === '/api/v1/events')
      return route.fulfill({
        json: { events: [], timeZone: 'Europe/Berlin' },
      });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/**', (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );

  for (const theme of ['light', 'dark'] as const) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#settings-telegram');
    await page.evaluate(
      (value) => localStorage.setItem('ak-theme', value),
      theme,
    );
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page
      .getByRole('button', { name: 'Telegram deaktivieren' })
      .waitFor({ state: 'visible' });
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: test.info().outputPath(`settings-${width}-${theme}.png`),
        fullPage: true,
      });
      const disable = page.getByRole('button', {
        name: 'Telegram deaktivieren',
      });
      await expect(disable).toBeVisible();
      expect((await disable.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }

    // DESIGN-78: the trigger opens the dialog; Escape is the safe way out
    // and leaves the configured state untouched.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('button', { name: 'Telegram deaktivieren' }).click();
    const dialog = page.getByRole('dialog', { name: 'Telegram deaktivieren?' });
    await expect(dialog).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath(`settings-dialog-${theme}.png`),
    });
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Status: Eingerichtet')).toBeVisible();
  }
});
