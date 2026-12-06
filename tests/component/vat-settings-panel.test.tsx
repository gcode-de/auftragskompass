import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { VatSettingsPanel } from '../../apps/admin/src/VatSettingsPanel.js';
import {
  SmallBusinessProvider,
  useSmallBusiness,
  vatSettingsOf,
} from '../../apps/admin/src/small-business.js';
import { hasUnsavedChanges } from '../../apps/admin/src/unsaved-changes.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const statement =
  'Aufgrund des Kleinunternehmerstatus gem. § 19 UStG erheben wir keine Umsatzsteuer und weisen diese daher auch nicht aus.';
const stored = {
  vatBasisPoints: 1900,
  smallBusiness: false,
  smallBusinessNote: statement,
  version: 4,
};

function api(
  handler: (
    body: Record<string, unknown> | null,
    current: typeof stored,
  ) => Response | null = () => null,
) {
  let current = { ...stored };
  const writes: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url !== '/api/v1/vat-settings') throw new Error(`Unexpected ${url}`);
      if (!options?.method)
        return handler(null, current) ?? Response.json(current);
      const body = JSON.parse(String(options.body)) as Record<string, unknown>;
      writes.push(body);
      const custom = handler(body, current);
      if (custom) return custom;
      current = {
        ...current,
        ...body,
        smallBusinessNote: String(
          body.smallBusinessNote ?? current.smallBusinessNote,
        ).trim(),
        version: current.version + 1,
      } as typeof stored;
      return Response.json(current);
    }),
  );
  return writes;
}

function Probe() {
  const { on, rate } = useSmallBusiness();
  return <p>{`Editoren: ${on ? 'an' : 'aus'} ${rate}`}</p>;
}
function show() {
  render(
    <SmallBusinessProvider>
      <VatSettingsPanel csrfToken="fictional-csrf" active />
      <Probe />
    </SmallBusinessProvider>,
  );
}

test('the general rate is saved with its version and reaches the editors', async () => {
  const writes = api();
  show();
  const rate = await screen.findByLabelText<HTMLInputElement>(
    'MwSt.-Satz in Prozent',
  );
  expect(rate.value).toBe('19,00');
  const save = screen.getByRole('button', { name: 'Satz speichern' });
  expect(save).toHaveProperty('disabled', true);
  fireEvent.change(rate, { target: { value: '7' } });
  expect(hasUnsavedChanges()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Satz speichern' }));
  expect(
    await screen.findByText(
      'MwSt.-Satz 7,00 % gespeichert. Produkte und Vorlagenpositionen mit 19,00 % wurden angepasst.',
    ),
  ).toBeTruthy();
  expect(writes).toEqual([{ vatBasisPoints: 700, version: 4 }]);
  expect(screen.getByText('Editoren: aus 700')).toBeTruthy();
  expect(hasUnsavedChanges()).toBe(false);

  // An invalid rate never leaves the browser.
  fireEvent.change(rate, { target: { value: '101' } });
  fireEvent.click(screen.getByRole('button', { name: 'Satz speichern' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'zwischen 0 und 100',
  );
  expect(writes).toHaveLength(1);
});

test('the rule asks first, acts at once, locks the rate and saves the statement', async () => {
  const writes = api();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
  show();
  const rule = await screen.findByLabelText<HTMLInputElement>(
    'Kleinunternehmerregelung (§ 19 UStG)',
  );
  fireEvent.click(rule);
  expect(confirm).toHaveBeenCalledWith(
    expect.stringContaining('auf 0 % gesetzt'),
  );
  expect(writes).toHaveLength(0);
  expect(rule.checked).toBe(false);

  confirm.mockReturnValue(true);
  fireEvent.click(rule);
  expect(
    await screen.findByText(
      'Kleinunternehmerregelung eingeschaltet. Alle Steuersätze stehen auf 0 %.',
    ),
  ).toBeTruthy();
  expect(writes).toEqual([{ smallBusiness: true, version: 4 }]);
  expect(screen.getByText('Editoren: an 1900')).toBeTruthy();
  expect(
    screen.getByLabelText('MwSt.-Satz in Prozent').closest('fieldset'),
  ).toHaveProperty('disabled', true);

  const note = screen.getByLabelText<HTMLTextAreaElement>(
    'Zusatzerklärung zur Mehrwertsteuer',
  );
  expect(note.value).toBe(statement);
  fireEvent.change(note, { target: { value: 'Ohne\u0007USt' } });
  fireEvent.click(screen.getByRole('button', { name: 'Erklärung speichern' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Zusatzerklärung braucht Text',
  );
  fireEvent.change(note, { target: { value: '  Synthetische Erklärung ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Erklärung speichern' }));
  expect(await screen.findByText('Zusatzerklärung gespeichert.')).toBeTruthy();
  expect(note.value).toBe('Synthetische Erklärung');
  fireEvent.click(
    screen.getByRole('button', { name: 'Standardtext einsetzen' }),
  );
  expect(note.value).toBe(statement);

  // Switching off asks nothing and names the restored rate.
  confirm.mockClear();
  fireEvent.click(rule);
  expect(
    await screen.findByText(
      'Kleinunternehmerregelung ausgeschaltet. Produkte und Vorlagenpositionen haben wieder 19,00 %.',
    ),
  ).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
  expect(writes.at(-1)).toEqual({ smallBusiness: false, version: 6 });
  expect(
    screen.queryByLabelText('Zusatzerklärung zur Mehrwertsteuer'),
  ).toBeNull();
});

test('a conflict locks the page until it is reloaded', async () => {
  let conflict = true;
  api((body) =>
    body && conflict
      ? ((conflict = false),
        Response.json({ error: 'conflict' }, { status: 409 }))
      : null,
  );
  show();
  fireEvent.change(await screen.findByLabelText('MwSt.-Satz in Prozent'), {
    target: { value: '7' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Satz speichern' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'inzwischen geändert',
  );
  expect(
    screen
      .getByLabelText('Kleinunternehmerregelung (§ 19 UStG)')
      .closest('fieldset'),
  ).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
  await waitFor(() =>
    expect(
      screen
        .getByLabelText('Kleinunternehmerregelung (§ 19 UStG)')
        .closest('fieldset'),
    ).toHaveProperty('disabled', false),
  );
});

test('server errors, broken answers and a lost connection are never taken as saved', async () => {
  for (const reply of [
    () => Response.json({ error: 'invalid' }, { status: 400 }),
    () => Response.json({ error: 'down' }, { status: 503 }),
    () => Response.json({ vatBasisPoints: 700 }),
    () => {
      throw new Error('offline');
    },
  ]) {
    api((body) => (body ? reply() : null));
    show();
    fireEvent.change(await screen.findByLabelText('MwSt.-Satz in Prozent'), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Satz speichern' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Editoren: aus 1900')).toBeTruthy();
    cleanup();
  }
});

test('a missing layout points to its setup and a failed load can be retried', async () => {
  api(() => Response.json({ error: 'not_found' }, { status: 404 }));
  show();
  expect(
    await screen.findByRole('link', { name: 'Dokument-Layout einrichten' }),
  ).toHaveProperty('hash', '#settings-document-layout');
  cleanup();

  let fail = true;
  api((body) =>
    !body && fail
      ? ((fail = false), Response.json({ error: 'down' }, { status: 503 }))
      : null,
  );
  render(<VatSettingsPanel csrfToken="fictional-csrf" active />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Mehrwertsteuer erneut laden' }),
  );
  expect(await screen.findByLabelText('MwSt.-Satz in Prozent')).toBeTruthy();
});

test('only a clear answer switches the editors', () => {
  expect(vatSettingsOf(null)).toBeNull();
  expect(
    vatSettingsOf({ smallBusiness: 'yes', vatBasisPoints: 20000 }),
  ).toEqual({ on: false, rate: 1900 });
  expect(vatSettingsOf({ smallBusiness: true, vatBasisPoints: 0 })).toEqual({
    on: true,
    rate: 0,
  });
});
