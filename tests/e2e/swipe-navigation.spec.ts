import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

const id = '11111111-1111-4111-8111-111111111111';
async function open(page: Page, hash: string) {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (path === '/api/v1/mail/messages')
      return route.fulfill({
        json: [
          {
            id,
            direction: 'in',
            sendState: 'none',
            editState: 'done',
            subject: 'Fiktive Frage',
            from: 'kunde@example.invalid',
            to: 'info@example.invalid',
            createdAt: '2030-06-15T10:00:00Z',
            sentAt: null,
          },
        ],
      });
    if (path.startsWith('/api/v1/mail/messages/'))
      return route.fulfill({ json: { bodyText: 'Fiktiver Text', cc: '' } });
    if (path === '/api/v1/feature-settings')
      return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.goto('/' + hash);
}
// Real touches through the browser, not dispatched events.
async function swipe(page: Page, from: number, to: number, y = 600) {
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  await send('touchStart', from);
  for (let step = 1; step <= 6; step++)
    await send('touchMove', from + ((to - from) * step) / 6);
  await send('touchEnd');
  await touch.detach();
}

test('a phone swipes back and opens the menu from the edge', async ({
  page,
}) => {
  await open(page, '#tasks');
  await expect(page.locator('.menu-trigger')).toBeVisible();
  await swipe(page, 30, 200);
  const menu = page.getByRole('dialog', { name: 'Menü' });
  await expect(menu).toBeVisible();
  await menu.getByRole('link', { name: 'Mails' }).click();
  await expect(page).toHaveURL(/#postfach$/);

  await page.getByRole('button', { name: /Fiktive Frage/ }).click();
  await expect(page.getByText('Fiktiver Text')).toBeVisible();
  await swipe(page, 150, 300);
  await expect(page.getByText('Fiktiver Text')).toBeHidden();
  await expect(page).toHaveURL(/#postfach$/);
  await swipe(page, 150, 300);
  await expect(page).toHaveURL(/#tasks$/);
  await swipe(page, 150, 300);
  await expect(page).toHaveURL(/#tasks$/);

  await swipe(page, 30, 200);
  await expect(menu).toBeVisible();
  await swipe(page, 200, 60, 700);
  await expect(menu).toBeHidden();
});

test('the call app is chosen in the settings', async ({ page }, info) => {
  await open(page, '#settings-features?ziel=call-app');
  const section = page.getByRole('region', { name: 'Anrufen mit' });
  await expect(section).toBeVisible();
  await section.getByRole('radio', { name: 'Andere App' }).check();
  await section.getByLabel('Link der App').fill('sip:{nummer}');
  await section.getByRole('button', { name: 'Link speichern' }).click();
  await expect(
    section.getByText('Für dieses Gerät gespeichert.'),
  ).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('.call-app-settings').analyze())
      .violations,
  ).toEqual([]);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`call-app-${width}.png`) });
  }
});
