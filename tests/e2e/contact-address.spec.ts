import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// CONTACT-ADDR-01: a name or a street finds the address, but never replaces an
// address the operator already has without being asked.
const id = '44444444-4444-4444-8444-444444444444';
const found = {
  formatted: 'Fiktiv-Gymnasium, Schulweg 3, 12345 Beispielstadt',
  name: 'Fiktiv-Gymnasium',
  street: 'Schulweg 3',
  postalCode: '12345',
  city: 'Beispielstadt',
  country: 'DE',
  attribution: 'Geoapify · © OpenStreetMap contributors',
};
const street = {
  ...found,
  formatted: 'Rathausgasse, 12346 Musterdorf',
  name: '',
  street: 'Rathausgasse',
  postalCode: '12346',
  city: 'Musterdorf',
};

async function open(page: Page, kind: string) {
  let contact = {
    id,
    version: 1,
    kind,
    name: 'Fiktive Schule',
    firstName: '',
    contactPerson: '',
    street: 'Amtsstraße 1',
    postalCode: '00001',
    city: 'Altstadt',
    country: 'DE',
    email: '',
    phone: '',
    mobile: '',
    state: 'active',
    addressAttribution: null,
  };
  const searches: { query: string; scope?: string }[] = [];
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/address-suggestions') {
      const body = route.request().postDataJSON();
      searches.push(body);
      return route.fulfill({
        json: [body.scope === 'address' ? street : found],
      });
    }
    if (path === '/api/v1/contacts/' + id) {
      if (route.request().method() === 'PUT')
        contact = {
          ...contact,
          ...route.request().postDataJSON(),
          version: contact.version + 1,
        };
      return route.fulfill({ json: contact });
    }
    if (path === '/api/v1/events')
      return route.fulfill({ json: { events: [], timeZone: 'Europe/Berlin' } });
    if (path === '/api/v1/contacts')
      return route.fulfill({ json: [{ ...contact, nextEvent: null }] });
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
  await page.getByRole('link', { name: 'Fiktive Schule', exact: true }).click();
  return { searches, stored: () => contact };
}
async function sound(page: Page, name: string) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  // Colours are measured without a running transition.
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath(name + '.png') });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

for (const [width, colorScheme] of [
  [390, 'light'],
  [1280, 'dark'],
] as const)
  test(`a company keeps its address until the suggestion is wanted at ${width}px`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 844 });
    const { stored } = await open(page, 'company');
    await page.getByRole('button', { name: 'Kontaktdaten bearbeiten' }).click();
    const name = page.getByLabel('Name / Firma');
    await name.fill('Fiktiv-Gym');
    await expect(
      page.getByRole('button', { name: /Schulweg 3/ }),
    ).toBeVisible();
    await sound(page, 'suggestions');
    // Ignored suggestions stay away while the name is finished.
    await page.getByRole('button', { name: 'Vorschläge ignorieren' }).click();
    await expect(name).toBeFocused();
    await name.fill('Fiktiv-Gymnasium, Förderverein');
    await name.press('Tab');
    await expect
      .poll(() => stored().name)
      .toBe('Fiktiv-Gymnasium, Förderverein');
    expect(stored().street).toBe('Amtsstraße 1');
    await name.fill('Fiktiv-Gym');
    await page.getByRole('button', { name: /Schulweg 3/ }).click();
    await expect(page.getByText('Deine Anschrift bleibt.')).toBeVisible();
    await expect.poll(() => stored().name).toBe('Fiktiv-Gymnasium');
    expect(stored().street).toBe('Amtsstraße 1');
    await sound(page, 'kept');
    await page
      .getByRole('button', { name: 'Anschrift übernehmen', exact: true })
      .click();
    await expect.poll(() => stored().street).toBe('Schulweg 3');
    await page
      .getByRole('button', { name: 'Nur den Namen übernehmen' })
      .click();
    await expect.poll(() => stored().street).toBe('Amtsstraße 1');
    expect(stored()).toMatchObject({
      name: 'Fiktiv-Gymnasium',
      postalCode: '00001',
      city: 'Altstadt',
      addressAttribution: null,
    });
  });

test('a private person is looked up by street, never by name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { searches, stored } = await open(page, 'private');
  await page.getByRole('button', { name: 'Kontaktdaten bearbeiten' }).click();
  await page.getByLabel('Name / Firma').fill('Fiktive Person');
  await page.getByLabel('Straße und Hausnummer').fill('Rathausga 12a');
  await page.getByRole('button', { name: /Rathausgasse/ }).click();
  await expect.poll(() => stored().street).toBe('Rathausgasse 12a');
  expect(stored()).toMatchObject({
    name: 'Fiktive Person',
    postalCode: '12346',
    city: 'Musterdorf',
  });
  expect(searches).toEqual([{ query: 'Rathausga 12a', scope: 'address' }]);
});
