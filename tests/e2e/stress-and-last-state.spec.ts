import { expect, test, type Page } from '@playwright/test';

// STRESS-01 / LASTSTATE-01 / TOUCH-01: the longest fictional names, a slow
// server and a finger instead of a mouse.
const id = (n: number) =>
  `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
const long =
  'Hochzeit Maximiliane-Theodora Erdacht und Konstantin-Alexander Platzhalter mit Sektempfang am See';
const word =
  'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
const task = {
  id: id(20),
  title: 'Kunden wegen Aufbauzeit anrufen',
  description: '',
  eventId: id(1),
  eventName: long,
  eventDate: null,
  eventTypeName: null,
  workflowName: null,
  pinned: false,
  contactPhone: null,
  action: null,
  occurrence: 1,
  repeatMax: null,
  lapsed: false,
  dueDate: '2031-05-20',
  dueTime: null,
  status: 'open',
  resolvedAt: null,
  version: 1,
  source: null,
};
const resource = {
  id: id(70),
  name: word,
  code: 'F1',
  category: 'Technik',
  kind: 'item',
  description: '',
  quantity: 1,
  blocked: false,
  beforeDays: 0,
  afterDays: 0,
  position: 0,
  state: 'active',
  version: 1,
  units: [],
};
async function serve(page: Page, answers: () => Promise<void>) {
  await page.route('**/api/**', async (route) => {
    await answers();
    const path = new URL(route.request().url()).pathname;
    await route
      .fulfill({
        json:
          path === '/api/v1/tasks'
            ? [task]
            : path === '/api/v1/resources'
              ? [resource]
              : path === '/api/v1/events'
                ? {
                    timeZone: 'Europe/Berlin',
                    filterCounts: { undated: 0, inquiries: 0 },
                    events: [],
                  }
                : [],
      })
      .catch(() => undefined);
  });
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
}

test('long names squeeze no task and widen no page', async ({ page }) => {
  await serve(page, async () => undefined);
  await page.goto('/#tasks');
  const title = page.getByRole('button', { name: 'Bearbeiten: ' + task.title });
  for (const width of [320, 820, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect((await title.boundingBox())!.width).toBeGreaterThan(120);
  }
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/#resource-' + resource.id);
  await expect(page.getByRole('heading', { name: word })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test('a reload shows the last state before the server answers', async ({
  page,
}) => {
  let release = () => undefined as void,
    held: Promise<void> | null = null;
  await serve(page, async () => held ?? undefined);
  await page.goto('/#tasks');
  const title = page.getByText(task.title);
  await expect(title).toBeVisible();
  await expect(page.getByText(/^Stand /)).toHaveCount(0);
  held = new Promise((resolve) => (release = () => resolve()));
  await page.reload();
  await expect(title).toBeVisible();
  await expect(
    page.getByText(/^Stand \d\d:\d\d · wird aktualisiert …$/).first(),
  ).toBeVisible();
  release();
  await expect(page.getByText(/^Stand /)).toHaveCount(0);
  await expect(title).toBeVisible();
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('a tap leaves no hover look behind', async ({ page }) => {
    await serve(page, async () => undefined);
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto('/#tasks');
    const view = page.getByRole('button', { name: /^Heute/ }).first(),
      look = () =>
        view.evaluate((node) => getComputedStyle(node).backgroundColor);
    const before = await look();
    await view.hover();
    expect(await look()).toBe(before);
  });
});
