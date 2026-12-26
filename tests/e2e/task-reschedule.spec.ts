import { expect, test } from '@playwright/test';

test('manual task dates can be changed and undone on phone and desktop', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2031-07-11T12:00:00Z'));
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      headers: { 'x-auth-mode': 'password' },
      json: { email: 'fictional@example.invalid', csrfToken: 'synthetic' },
    }),
  );
  let task = {
    id: 'fictional-task',
    title: 'Fiktive Kamera prüfen',
    description: '',
    dueDate: '2031-07-11',
    dueTime: '10:00',
    eventId: null,
    eventName: null,
    eventTypeName: null,
    eventDate: null,
    workflowName: null,
    repeatMax: null,
    action: null,
    status: 'open',
    version: 1,
  };
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/v1/tasks/fictional-task' && request.method() === 'PUT') {
      const body = request.postDataJSON() as {
        dueDate: string;
        version: number;
      };
      if (body.version !== task.version) return route.fulfill({ status: 409 });
      task = { ...task, dueDate: body.dueDate, version: task.version + 1 };
      return route.fulfill({ json: task });
    }
    if (path === '/api/v1/tasks')
      return route.fulfill({
        headers: { 'x-tenant-time-zone': 'Europe/Berlin' },
        json: [task],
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
  const trigger = board.getByRole('button', {
    name: /Fälligkeit ändern: Fiktive Kamera prüfen/u,
  });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await trigger.click();
    await board.getByLabel('Datum', { exact: true }).fill('2031-07-14');
    await expect(board.getByText('Montag, 14. Juli 2031')).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath(`task-date-${width}.png`),
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await board.getByRole('button', { name: 'Datum übernehmen' }).click();
    await expect(trigger).toBeFocused();
    await board.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(trigger).toBeFocused();
    // DESIGN-107: a named day moves the task with one click.
    await trigger.click();
    await board.getByRole('button', { name: 'Nächster Werktag' }).click();
    await expect(trigger).toHaveAccessibleName(/^Mo\., 14\.07\.2031/);
    await board.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(trigger).toHaveAccessibleName(/^Heute/);
  }
});
