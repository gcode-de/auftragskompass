import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('phone tasks start with urgent work and keep filters when folded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.setFixedTime(new Date('2031-07-10T12:00:00Z'));
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/tasks')
      return route.fulfill({
        json: ['Drucker testen', 'Papier bestellen'].map((title, i) => ({
          id: 'fictional-' + i,
          title,
          description: '',
          dueDate: i ? '2031-07-10' : '2031-07-09',
          dueTime: null,
          eventId: null,
          eventName: null,
          eventTypeName: null,
          eventDate: null,
          workflowName: null,
          action: null,
          status: 'open',
          version: 1,
        })),
      });
    if (path === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (path === '/api/v1/website-inquiries')
      return route.fulfill({
        json: { items: [], total: 0, offset: 0, limit: 25 },
      });
    return route.fulfill({ json: [] });
  });
  await page.goto('/#tasks');
  const board = page.locator('.task-board');
  const urgent = board.getByText('Drucker testen', { exact: true });
  const toggle = board.getByRole('button', { name: /^Filter/ });
  await expect(urgent).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.screenshot({
      path: test.info().outputPath(`tasks-${width}.png`),
    });
    expect((await urgent.boundingBox())!.y).toBeLessThan(320);
    await expect(board.getByRole('searchbox')).toBeVisible();
    await expect(
      board.getByRole('button', { name: 'Aufgabe hinzufügen' }),
    ).toBeVisible();
    await expect(board.getByRole('combobox')).toHaveCount(0);
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(board.getByRole('combobox')).toHaveCount(3);
    await page.keyboard.press('Tab');
    await expect(board.getByLabel('Herkunft', { exact: true })).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await board
      .getByLabel('Herkunft', { exact: true })
      .selectOption('workflow');
    await toggle.click();
    await expect(toggle).toHaveText(/1/);
    await expect(urgent).toHaveCount(0);
    await toggle.click();
    await board.getByLabel('Herkunft', { exact: true }).selectOption('all');
    await toggle.click();
    // DESIGN-107: the due views stay in reach without opening the filters.
    const views = board.getByRole('group', { name: 'Ansicht' });
    await views.getByRole('button', { name: /^Überfällig/ }).click();
    await expect(
      board.getByText('Papier bestellen', { exact: true }),
    ).toHaveCount(0);
    await expect(urgent).toBeVisible();
    await views.getByRole('button', { name: /^Alle offenen/ }).click();
    expect(
      (await board.getByRole('checkbox').first().boundingBox())!.height,
    ).toBeGreaterThanOrEqual(44);
    await expect(
      board.getByText('Papier bestellen', { exact: true }),
    ).toBeVisible();
  }
  expect(
    (await new AxeBuilder({ page }).include('.task-board').analyze())
      .violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(toggle).toBeHidden();
  await expect(board.getByRole('combobox')).toHaveCount(3);
});
