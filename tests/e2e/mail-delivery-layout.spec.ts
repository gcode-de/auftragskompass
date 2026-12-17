import { expect, test } from '@playwright/test';

for (const width of [320, 390, 1440]) {
  test(`failed mail correction fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const id = '66666666-6666-4666-8666-666666666666';
    const item = {
      id,
      direction: 'out',
      sendState: 'failed',
      sendErrorCode: 'provider_recipient_rejected',
      to: 'fest@example.invalid',
      from: 'team@example.invalid',
      subject: 'Fiktives Fest',
      bodyHtml: '<p>Fiktiver Inhalt</p>',
      bodyText: 'Fiktiver Inhalt',
      revision: 'synthetic',
      cc: '',
      bcc: '',
      outgoingAttachments: [],
      createdAt: '2030-01-01T10:00:00Z',
      sentAt: null,
      scheduledFor: null,
    };
    await page.route('**/auth/**', (route) =>
      route.fulfill({ status: 503, json: {} }),
    );
    await page.route('**/auth/me', (route) =>
      route.fulfill({
        headers: { 'x-auth-mode': 'password' },
        json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
      }),
    );
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({
        json:
          path === '/api/v1/mail/messages/' + id
            ? item
            : path === '/api/v1/events'
              ? { events: [], timeZone: 'Europe/Berlin' }
              : [],
      });
    });
    await page.goto('/#postfach?message=' + id);
    await expect(page.getByLabel('Empfänger', { exact: true })).toBeFocused();
    const title = page.locator('.mail-composer-title');
    await expect(title).toBeVisible();
    const layout = await title.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(layout.width).toBeGreaterThanOrEqual(100);
    expect(layout.height).toBeLessThanOrEqual(layout.lineHeight * 2 + 1);
    expect(layout.overflow).toBeLessThanOrEqual(0);
    await expect(
      page.getByText('Der Mailserver hat die Empfängeradresse abgelehnt.', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Senden', exact: true }),
    ).toBeInViewport();
  });
}
