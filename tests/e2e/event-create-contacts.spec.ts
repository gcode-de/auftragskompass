import { expect, test } from '@playwright/test';

test('event creation adds and removes contacts on desktop and phone', async ({
  page,
}) => {
  const contacts = [
    {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Fiktiv Haupt',
      state: 'active',
      city: 'Musterstadt',
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Fiktiv Gleich',
      state: 'active',
      city: 'Nordstadt',
    },
    {
      id: '00000000-0000-4000-8000-000000000003',
      name: 'Fiktiv Gleich',
      state: 'active',
      city: 'Südstadt',
    },
  ];
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (url.pathname === '/api/v1/contacts') {
      const query = url.searchParams.get('q');
      return route.fulfill({
        json: query
          ? contacts.filter((row) => row.name.includes(query))
          : contacts,
      });
    }
    if (url.pathname === '/api/v1/statuses')
      return route.fulfill({ json: [{ code: 'inquiry', label: 'Anfrage' }] });
    return route.fulfill({ json: [] });
  });
  await page.route('**/auth/**', (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.goto('/#events');
  for (const [width, height] of [
    [1280, 800],
    [390, 750],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page
      .getByRole('button', { name: 'Event anlegen', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Neues Event' });
    await dialog.getByLabel('Kunde suchen').fill('Fiktiv Haupt');
    await dialog.getByRole('button', { name: /Fiktiv Haupt/ }).click();
    await dialog.getByText('Weitere Angaben', { exact: true }).click();
    const group = dialog.getByRole('group', { name: 'Weitere Kontakte' });
    const search = group.getByLabel('Weitere Kontakte suchen');
    await search.fill('Fiktiv Gleich');
    await group
      .getByRole('button', { name: /Fiktiv Gleich.*Nordstadt/ })
      .click();
    await search.fill('Fiktiv Gleich');
    await group
      .getByRole('button', { name: /Fiktiv Gleich.*Südstadt/ })
      .click();
    await page.screenshot({
      path: test.info().outputPath(`event-contacts-${width}.png`),
    });
    await group
      .getByRole('button', { name: /Fiktiv Gleich.*Nordstadt entfernen/ })
      .click();
    await expect(
      group.getByRole('button', { name: /Fiktiv Gleich.*Südstadt entfernen/ }),
    ).toBeVisible();
    await expect(dialog.getByText(/Kunde: Fiktiv Haupt/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Dialog schließen' }).click();
  }
});
