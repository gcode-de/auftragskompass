import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('contact field Escape cancels and blur saves normalized values', async ({
  page,
}) => {
  const id = '44444444-4444-4444-8444-444444444444';
  let row = {
    id,
    version: 1,
    kind: 'private',
    name: 'Synthetic Person',
    firstName: '',
    contactPerson: '',
    street: '',
    postalCode: '',
    city: '',
    country: 'DE',
    email: '',
    phone: '',
    mobile: '+49 000 123456',
    state: 'active',
  };
  let writes = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (
      path === `/api/v1/contacts/${id}` &&
      route.request().method() === 'PUT'
    ) {
      const body = route.request().postDataJSON();
      writes++;
      row = {
        ...row,
        ...body,
        email: String(body.email).trim().toLowerCase(),
        version: row.version + 1,
      };
      return route.fulfill({ json: row });
    }
    if (path === `/api/v1/contacts/${id}/events`)
      return route.fulfill({
        json: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            name: 'Fiktive Feier',
            eventDate: '2031-07-12',
            status: 'booked',
          },
        ],
      });
    if (path === '/api/v1/contacts') return route.fulfill({ json: [row] });
    if (path === `/api/v1/contacts/${id}`) return route.fulfill({ json: row });
    if (path === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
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
  await page.goto('/#contacts');
  await page
    .getByRole('link', { name: 'Synthetic Person', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp('#contact-' + id));
  const editor = page.getByRole('region', {
    name: 'Kontaktdaten direkt bearbeiten',
  });
  const email = editor.getByLabel('E-Mail-Adresse');
  await editor.getByRole('button', { name: 'Kontaktdaten bearbeiten' }).click();
  await email.fill('discard@example.invalid');
  await email.press('Escape');
  await expect(email).toHaveValue('');
  expect(writes).toBe(0);
  await email.fill(' FICTIONAL@EXAMPLE.INVALID ');
  await email.press('Tab');
  await expect.poll(() => writes).toBe(1);
  await expect(email).toHaveValue('fictional@example.invalid');
  const related = page.getByRole('link', { name: 'Fiktive Feier' });
  const toggle = editor.getByRole('button', {
    name: 'Kontaktdaten bearbeiten',
  });
  await expect(related).toBeVisible();
  // DESIGN-108: the stored values return as soon as the fields are closed.
  await toggle.click();
  await expect(
    page.getByRole('link', { name: 'fictional@example.invalid', exact: true }),
  ).toBeVisible();
  for (const width of [390, 320, 1280]) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
    await page.screenshot({
      path: test.info().outputPath(`contact-inline-${width}.png`),
      fullPage: true,
    });
    expect((await related.boundingBox())!.y).toBeLessThan(800);
    for (const link of [
      page.locator('.contact-record-reach a[href^="mailto:"]'),
      page.locator('.contact-record-reach a[href^="tel:"]'),
    ]) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(email).toBeHidden();
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(email).toBeVisible();
    await email.fill('invalid');
    await email.press('Tab');
    await expect(email).toBeVisible();
    await expect(toggle).toBeDisabled();
    await email.press('Escape');
    await expect(toggle).toBeEnabled();
    await toggle.click();
    await expect(email).toBeHidden();
    expect(writes).toBe(1);
  }
  await toggle.click();
  await email.fill('invalid');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Dokumente', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp('#contact-' + id));
  await expect(email).toHaveValue('invalid');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.goBack();
  await expect(page).toHaveURL(new RegExp('#contact-' + id));
  await expect(email).toHaveValue('invalid');
  expect(writes).toBe(1);
  await email.press('Escape');
  await expect(email).toHaveValue('fictional@example.invalid');
  await page.goBack();
  await expect(page).toHaveURL(/#contacts$/);
});

test('contact directory exposes both numbers and clears a search', async ({
  page,
}) => {
  const rows = ['Fiktive Festhalle', 'Mia Muster', 'Studio Beispiel'].map(
    (name, index) => ({
      id: '44444444-4444-4444-8444-44444444444' + index,
      version: 1,
      kind: index === 1 ? 'private' : 'company',
      name,
      contactPerson: index === 0 ? 'Lena Beispiel' : '',
      state: 'active',
      email: ['feier', 'mia', 'studio'][index] + '@example.invalid',
      phone: ['+49 000 100', '', '+49 000-2002'][index],
      mobile: '+49 000 200' + index,
    }),
  );
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    const json =
      url.pathname === '/api/v1/contacts'
        ? rows.filter((row) =>
            row.name.includes(url.searchParams.get('q') ?? ''),
          )
        : url.pathname === '/api/v1/events'
          ? { events: [], timeZone: 'Europe/Berlin' }
          : [];
    return route.fulfill({ json });
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#contacts');
  const list = page.locator('.contact-list');
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await page.screenshot({ path: 'tests/test-results/contact-directory.png' });
  const first = list.getByRole('listitem').first();
  // DESIGN-108: narrow rows dial with one icon, wide rows show both numbers.
  const quick = first.getByRole('link', { name: 'Anrufen: Fiktive Festhalle' });
  const number = first.getByText('+49 000 2000', { exact: true });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    if (width < 1024) {
      const box = (await quick.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      await expect(number).toBeHidden();
    } else {
      await expect(quick).toBeHidden();
      await expect(number).toBeVisible();
      await expect(
        first.getByText('+49 000 100', { exact: true }),
      ).toBeVisible();
      // One number stored twice in two spellings is offered once.
      await expect(
        list.locator('.contact-cell-phone a[href="tel:+490002002"]'),
      ).toHaveCount(1);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`directory-${width}.png`),
    });
  }
  expect(
    (await new AxeBuilder({ page }).include('.contacts-layout').analyze())
      .violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 320, height: 844 });
  const input = page.getByLabel('Kontakte suchen', { exact: true });
  await input.fill('Mia');
  await input.press('Enter');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('1 Kontakt', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.screenshot({
    path: test.info().outputPath('directory-filtered.png'),
  });
  await page.getByRole('button', { name: 'Kontaktsuche zurücksetzen' }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  await expect(list.getByRole('listitem')).toHaveCount(3);
});
