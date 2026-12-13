import { expect, test } from '@playwright/test';

const box = {
  id: 'resource-fb1',
  version: 1,
  name: 'FB1',
  code: 'FB1',
  category: 'Fotobox',
  kind: 'item',
  description: 'Fiktive Fotobox',
  quantity: 1,
  beforeDays: 0,
  afterDays: 0,
  position: 1,
  state: 'active',
  blocked: false,
};
const longName =
  'FiktivRessourcennameMitSehrLangerUnunterbrochenerZeichenfolge1234567890';
const resources = [
  box,
  {
    ...box,
    id: 'resource-long',
    name: longName,
    code: 'LONG',
    quantity: 2,
    position: 2,
  },
  {
    ...box,
    id: 'resource-blocked',
    name: 'Fiktiver Verstärker',
    code: 'AMP',
    category: 'Audio',
    position: 3,
    state: 'inactive',
    blocked: true,
  },
];

test('resource rows keep names, stock and state readable at mobile and desktop widths', async ({
  page,
}) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/resources') return route.fulfill({ json: resources });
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
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/#resources');
  await page.locator('.resource-row').first().waitFor({ state: 'visible' });

  const widths = [390, 320, 768, 1280] as const;
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate(
      (value) => localStorage.setItem('ak-theme', value),
      theme,
    );
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.locator('.resource-row').first().waitFor({ state: 'visible' });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: test.info().outputPath(`resources-${width}-${theme}.png`),
        fullPage: true,
      });
      const rows = page.locator('.resource-row');
      await expect(rows).toHaveCount(3);
      const fbRow = rows.filter({
        has: page.getByRole('link', { name: 'FB1' }),
      });
      const fbLink = fbRow.getByRole('link', { name: 'FB1', exact: true });
      const stock = fbRow.locator('.resource-cell-quantity');
      await expect(fbLink).toBeVisible();
      await expect(stock).toHaveText('1 Stück');
      expect(await fbRow.getByRole('link').count()).toBe(1);
      const [nameBox, stockBox] = [
        (await fbLink.boundingBox())!,
        (await stock.boundingBox())!,
      ];
      if (width < 768)
        expect(stockBox.y).toBeGreaterThanOrEqual(
          nameBox.y + nameBox.height - 1,
        );
      else
        expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(stockBox.x + 1);

      for (const row of await rows.all())
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const longLink = page.getByRole('link', {
        name: longName,
        exact: true,
      });
      const blocked = page.getByText('Gesperrt', { exact: true });
      await expect(longLink).toBeVisible();
      await expect(blocked).toBeVisible();
      const longLines = await longLink.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return Array.from(range.getClientRects()).map((rect) => rect.right);
      });
      const linkBox = (await longLink.boundingBox())!;
      expect(
        longLines.every((right) => right <= linkBox.x + linkBox.width + 1),
      ).toBe(true);
      const blockedBox = (await blocked.boundingBox())!;
      expect(longLines.length).toBeGreaterThan(0);
      expect(longLines.every((right) => right <= width + 1)).toBe(true);
      expect(blockedBox.x + blockedBox.width).toBeLessThanOrEqual(width + 1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width + 1);
    }
  }

  const fbLink = page.getByRole('link', { name: 'FB1', exact: true });
  await fbLink.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(fbLink).toBeFocused();
  expect(
    await fbLink.evaluate((element) => element.matches(':focus-visible')),
  ).toBe(true);
});
