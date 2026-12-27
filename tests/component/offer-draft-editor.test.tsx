import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { EventDocuments } from '../../apps/admin/src/EventDocuments.js';
import { EventDetails } from '../../apps/admin/src/EventDetails.js';
import { SmallBusinessProvider } from '../../apps/admin/src/small-business.js';
import {
  hasUnsavedChanges,
  installUnsavedNavigationGuard,
} from '../../apps/admin/src/unsaved-changes.js';
import { openRecordMenu } from '../helpers/row-menu.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type TestLine = {
  id: string;
  position: number;
  productId: string | null;
  description: string;
  infoText?: string;
  quantity: number;
  unit: string;
  unitPriceMinor: number;
  taxBasisPoints: number;
  discountBasisPoints: number;
  /** DOC-PRODUCT-01.4: absent or null means the percentage is the discount. */
  discountAmountMinor?: number | null;
  optional?: boolean;
  priceBasis?: 'gross' | 'net';
};

const draft = {
    id: 'doc-1',
    kind: 'offer',
    templateId: 'tpl-1',
    eventId: 'event-1',
    contactId: 'contact-1',
    number: null,
    state: 'draft' as const,
    issuedAt: '2030-10-26T10:00:00Z',
    finalizedAt: null,
    netMinor: 20925,
    taxMinor: 3975,
    grossMinor: 24900,
    version: 1,
  },
  finalized = {
    ...draft,
    number: 'AN-2030-0001',
    state: 'final' as const,
    finalizedAt: '2030-10-26T10:05:00Z',
    version: 3,
  },
  content = {
    subject: 'Fiktives Angebot',
    introText: 'Guten Tag, hier ein Beispiel.',
    outroText: 'Viele Grüße',
    validityDays: 14,
  },
  line: TestLine = {
    id: 'line-1',
    position: 0,
    productId: null,
    description: 'Fiktives Fotobox-Paket',
    quantity: 1,
    unit: 'Pauschale',
    unitPriceMinor: 24900,
    taxBasisPoints: 1900,
    discountBasisPoints: 0,
  },
  template = {
    id: 'tpl-1',
    kind: 'offer',
    name: 'Fiktive Angebotsvorlage',
    state: 'active',
    ...content,
  };

const catalogProducts = [
  {
    id: 'product-net',
    name: 'Fiktives Nettoprodukt',
    unit: 'Paket',
    priceMinor: 10000,
    priceBasis: 'net',
    taxBasisPoints: 1900,
    state: 'active',
  },
  {
    id: 'product-gross',
    name: 'Fiktives Bruttoprodukt',
    unit: 'Stunde',
    priceMinor: 12345,
    priceBasis: 'gross',
    taxBasisPoints: 700,
    state: 'active',
  },
  {
    id: 'product-archived',
    name: 'Fiktives Archivprodukt',
    unit: 'Stück',
    priceMinor: 500,
    priceBasis: 'gross',
    taxBasisPoints: 1900,
    state: 'archived',
  },
];

// DOC-PRODUCT-01.5: a draft may carry one discount for the whole document. The
// absent case is the normal one, so the fields stay optional here.
type TestTotalDiscount = {
  totalDiscountKind?: 'percent' | 'amount' | 'net_amount';
  totalDiscountValue?: number;
  totalDiscountNote?: string | null;
};

function detail(
  values: typeof content | null = content,
  version = 1,
  discount: TestTotalDiscount = {},
) {
  return {
    ...draft,
    version,
    subject: values?.subject ?? null,
    introText: values?.introText ?? null,
    outroText: values?.outroText ?? null,
    validityDays: values?.validityDays ?? null,
    ...discount,
    lines: [line] as (
      | TestLine
      | { kind: 'info'; id: string; position: number; description: string }
    )[],
  };
}
function blankDetail() {
  return {
    ...detail(),
    id: 'blank-doc',
    templateId: null,
    subject: 'Angebot',
    introText: '',
    outroText: '',
    validityDays: 14,
    netMinor: 0,
    taxMinor: 0,
    grossMinor: 0,
    lines: [] as TestLine[],
  };
}

function setup(
  options: {
    documents?: unknown[];
    initial?: ReturnType<typeof detail>;
    template?: typeof template | null;
    put?: (body: Record<string, unknown>) => Response | Promise<Response>;
    detailGet?: () => Response | Promise<Response>;
    products?: unknown[];
    productsGet?: () => Response | Promise<Response>;
    simulation?: () => Response | Promise<Response>;
    productPost?: (
      body: Record<string, unknown>,
    ) => Response | Promise<Response>;
    blankCreate?: () => Response | Promise<Response>;
    initialLoadFail?: boolean;
    preview?: () => Response | Promise<Response>;
    finalize?: (body: unknown) => Response | Promise<Response>;
    eventDetail?: object;
    eventRemove?: () => Promise<Response>;
    totals?: (body: Record<string, unknown>) => Response | Promise<Response>;
  } = {},
) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  let current = options.initial ?? detail(),
    createdBlank: ReturnType<typeof blankDetail> | null = null,
    createdRows: unknown[] = [],
    getAttempts = 0;
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET',
      body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    if (
      options.eventRemove &&
      url === '/api/v1/events/event-1' &&
      method === 'DELETE'
    )
      return options.eventRemove();
    if (options.eventDetail && url === '/api/v1/events/event-1')
      return Response.json(options.eventDetail);
    if (options.eventDetail && url.startsWith('/api/v1/library-files'))
      return Response.json([]);
    if (options.eventDetail && url === '/api/v1/events/event-1/library-files')
      return Response.json([]);
    if (url.startsWith('/api/v1/documents?eventId=')) {
      if (options.initialLoadFail && getAttempts++ === 0)
        return Response.json({ error: 'unavailable' }, { status: 503 });
      return Response.json([
        ...(options.documents ?? [
          {
            ...draft,
            version: current.version,
            netMinor: current.netMinor,
            taxMinor: current.taxMinor,
            grossMinor: current.grossMinor,
          },
        ]),
        ...createdRows,
      ]);
    }
    if (url === '/api/v1/document-templates')
      return Response.json(
        options.template === null ? [] : [options.template ?? template],
      );
    if (url === '/api/v1/products' && method === 'POST') {
      if (options.productPost)
        return options.productPost(body as Record<string, unknown>);
      return Response.json(
        {
          ...(body as Record<string, unknown>),
          id: 'created-product',
          version: 1,
        },
        { status: 201 },
      );
    }
    if (url === '/api/v1/documents/doc-1/reservation-simulation') {
      if (options.simulation) return options.simulation();
      return Response.json({ error: 'not_configured' }, { status: 500 });
    }
    if (url === '/api/v1/products') {
      return options.productsGet
        ? options.productsGet()
        : Response.json(options.products ?? catalogProducts);
    }
    if (url === '/api/v1/documents/blank-offer' && method === 'POST') {
      const response = options.blankCreate
        ? await options.blankCreate()
        : Response.json(blankDetail(), { status: 201 });
      if (response.ok)
        createdBlank = (await response.clone().json()) as ReturnType<
          typeof blankDetail
        >;
      if (response.ok)
        createdRows = [
          ...createdRows,
          {
            ...createdBlank,
            eventId: 'event-1',
            contactId: 'contact-1',
            number: null,
            state: 'draft',
            issuedAt: '2030-10-26T10:00:00Z',
            finalizedAt: null,
          },
        ];
      return response;
    }
    if (url === '/api/v1/documents' && method === 'POST') {
      const created = {
        ...draft,
        id: 'doc-1',
        templateId: template.id,
      };
      createdRows = [...createdRows, created];
      return Response.json(created, { status: 201 });
    }
    if (url === '/api/v1/documents/blank-doc' && method === 'GET') {
      return Response.json(createdBlank ?? blankDetail());
    }
    if (url === '/api/v1/documents/blank-doc/draft' && method === 'PUT') {
      const submitted = body as { lines: Array<Record<string, unknown>> };
      createdBlank = {
        ...(createdBlank ?? blankDetail()),
        ...body,
        version: (createdBlank?.version ?? 1) + 1,
        lines: submitted.lines.map((entry, position) => ({
          ...entry,
          id: `blank-line-${position + 1}`,
          position,
        })) as TestLine[],
      } as ReturnType<typeof blankDetail>;
      return Response.json(createdBlank);
    }
    if (url === '/api/v1/documents/doc-1/preview')
      return options.preview
        ? options.preview()
        : new Response('%PDF-fictional', {
            headers: { 'content-type': 'application/pdf' },
          });
    if (url === '/api/v1/documents/doc-1' && method === 'GET') {
      getAttempts += 1;
      if (options.detailGet) return options.detailGet();
      return Response.json(current);
    }
    if (url === '/api/v1/documents/doc-1/draft' && method === 'PUT') {
      if (options.put) {
        const result = await options.put(body as Record<string, unknown>);
        if (result.ok)
          current = (await result.clone().json()) as typeof current;
        return result;
      }
      current = {
        ...current,
        ...body,
        version: current.version + 1,
        lines: (body.lines as Array<Record<string, unknown>>).map(
          (entry, position) => ({
            ...entry,
            id: current.lines[position]?.id ?? `line-created-${position}`,
            position,
          }),
        ),
      };
      return Response.json(current);
    }
    if (
      options.totals &&
      url === '/api/v1/documents/totals' &&
      method === 'POST'
    )
      return options.totals(body as Record<string, unknown>);
    if (url === '/api/v1/documents/doc-1/finalize' && method === 'POST') {
      if (options.finalize) return options.finalize(body);
      return Response.json(finalized);
    }
    throw new Error(`Unexpected ${method} ${url}`);
  });
  vi.stubGlobal('fetch', fetcher);
  return { calls, fetcher, getAttempts };
}

const props = {
  eventId: 'event-1',
  contactId: 'contact-1',
  timeZone: 'Europe/Berlin',
  csrfToken: 'fictional-csrf',
};
function fieldValue(label: string) {
  return (
    screen.getByLabelText(label) as HTMLInputElement | HTMLTextAreaElement
  ).value;
}

// EDITOR-ACTIONS-01 / EDITOR-VISUAL-02: the row actions of a position are one
// menu (Bookitup parity, B37 deviation 1). The toggle is the only visible row
// action; the entries carry the ticket's visible wording with the row prefix.
// The helpers keep the older, behaviour-focused tests readable.
function actionsToggle(position: HTMLElement) {
  return within(position).getByRole('button', { name: /^Aktionen für / });
}
function openRowActions(position: HTMLElement) {
  const toggle = actionsToggle(position);
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
  return within(position).getByRole('group', {
    name: toggle.getAttribute('aria-label')!,
  });
}
function rowAction(position: HTMLElement, name: RegExp | string) {
  const toggle = actionsToggle(position);
  const menu = openRowActions(position);
  fireEvent.click(within(menu).getByRole('button', { name }));
  return toggle;
}
function removePosition(title: string) {
  rowAction(
    screen.getByRole('group', { name: title }),
    `${title}: Position entfernen`,
  );
  const dialog = screen.getByRole('dialog', { name: `${title} entfernen?` });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Entfernen' }));
}

// EDITOR-PICKER-01: the catalog is one modal with a search field, a
// multi-select list of the active products and one deliberate add action.
async function openProductPicker() {
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  return screen.findByRole('dialog', { name: 'Produkt auswählen' });
}
function productOption(dialog: HTMLElement, name: RegExp | string) {
  return within(dialog).getByRole('checkbox', { name }) as HTMLInputElement;
}
function addChosen(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Hinzufügen' }));
}

async function openOfferCreate() {
  const trigger = await screen.findByRole('button', {
    name: 'Dokument anlegen',
  });
  fireEvent.click(trigger);
  await screen.findByRole('dialog', { name: 'Angebot anlegen' });
  return trigger;
}

// EDITOR-MOBILE-01: a phone-sized viewport folds the six value fields of a
// position into one disclosure. jsdom has neither a viewport preference nor a
// container size, so the frame is stubbed exactly like the file and event
// filter tests do.
const compactFieldsQuery = '(max-width: 43.99rem)';
function compactViewport() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === compactFieldsQuery,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}
async function openCompactDraft() {
  compactViewport();
  const calls = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const position = await screen.findByRole('group', { name: 'Position 1' });
  // The editor first puts the focus on the subject; a step taken before that
  // would lose its own focus again on a busy machine.
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText('Betreff')),
  );
  return {
    calls,
    position,
    fold: within(position).getByRole('button', { name: /^Position 1/ }),
  };
}

// EDITOR-VISUAL-01: the price basis is one compact Brutto/Netto switch in the
// position header instead of a select beside the single price. The stored value
// is unchanged, so the tests read the checked radio as the basis.
// UI-BKP-11: the basis is one switch per document; a position names its
// basis in the price label only.
function documentBasisSwitch() {
  return screen.getByRole('radiogroup', { name: 'Preise des Dokuments' });
}
function basisOf(position: HTMLElement): 'gross' | 'net' {
  return within(position).queryByLabelText('Einzelpreis (Netto) in Euro')
    ? 'net'
    : 'gross';
}

test('offer creation opens in a labelled dialog', async () => {
  setup({ documents: [] });
  render(<EventDocuments {...props} />);
  expect(screen.queryByRole('dialog')).toBeNull();
  const trigger = await screen.findByRole('button', {
    name: 'Dokument anlegen',
  });
  fireEvent.click(trigger);
  expect(
    await screen.findByRole('dialog', { name: 'Angebot anlegen' }),
  ).toBeTruthy();
  expect(screen.getByText('Eventkontakt: Zugeordneter Kontakt')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByLabelText('Dokumentenart'));
});

test('a draft opens focused with editable saved positions and previews only persisted values', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );

  await screen.findByLabelText('Betreff');
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText('Betreff')),
  );
  expect(fieldValue('Betreff')).toBe('Fiktives Angebot');
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText('Betreff')),
  );
  expect(fieldValue('Einleitung')).toBe('Guten Tag, hier ein Beispiel.');
  expect(fieldValue('Schlusstext')).toBe('Viele Grüße');
  expect(fieldValue('Gültigkeit in Tagen')).toBe('14');
  const firstPosition = screen.getByRole('group', { name: 'Position 1' });
  expect(
    firstPosition.compareDocumentPosition(
      screen.getByLabelText('Schlusstext'),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    (
      screen.getByLabelText('Beschreibung', {
        selector: 'textarea',
      }) as HTMLTextAreaElement
    ).value,
  ).toBe('Fiktives Fotobox-Paket');
  expect(
    (screen.getByLabelText('Einzelpreis (Brutto) in Euro') as HTMLInputElement)
      .value,
  ).toBe('249.00');
  expect(firstPosition).toBeTruthy();
  expect(screen.queryByText(/Positionsbearbeitung folgt separat/)).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Vorschau öffnen' }).getAttribute('href'),
  ).toBe('/api/v1/documents/doc-1/preview');
  // UI-BKP-06: the head repeats the preview as the blue action beside the
  // breadcrumb back to Dateien.
  const head = document.querySelector('.offer-draft-editor-heading')!;
  expect(
    within(head as HTMLElement)
      .getByRole('link', { name: 'Vorschau' })
      .getAttribute('href'),
  ).toBe('/api/v1/documents/doc-1/preview');
  expect(
    within(head as HTMLElement).getByRole('button', {
      name: 'Dateien – Bearbeitung schließen',
    }),
  ).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Noch nicht gespeichert' },
  });
  expect(screen.queryByRole('link', { name: 'Vorschau öffnen' })).toBeNull();
  // An unsaved draft replaces preview with a form-associated save action.
  expect(
    within(head as HTMLElement).getByRole('button', { name: 'Speichern' }),
  ).toHaveProperty('disabled', false);
  expect(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' }),
  ).toHaveLength(2);
  expect(
    screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
  ).toHaveProperty('disabled', true);
  expect(hasUnsavedChanges()).toBe(true);
  expect(calls.some((call) => call.url.endsWith('/preview'))).toBe(false);
});

test('the header save targets the draft form and shares its disabled guards', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  await screen.findByLabelText('Betreff');

  const head = document.querySelector<HTMLElement>(
    '.offer-draft-editor-heading',
  )!;
  expect(within(head).getByRole('link', { name: 'Vorschau' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives geändertes Angebot' },
  });
  const headerSave = within(head).getByRole('button', { name: 'Speichern' });
  const form = document.querySelector<HTMLFormElement>(
    '.offer-draft-editor form',
  )!;
  expect(form.id).not.toBe('');
  expect(headerSave.getAttribute('form')).toBe(form.id);
  expect((headerSave as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(headerSave);
  await screen.findByText('Änderungen gespeichert.');
  expect(
    calls.some(
      (call) =>
        call.url.endsWith('/draft') &&
        call.method === 'PUT' &&
        (call.body as { subject?: string }).subject ===
          'Fiktives geändertes Angebot',
    ),
  ).toBe(true);

  fireEvent.change(screen.getByLabelText('Gültigkeit in Tagen'), {
    target: { value: '999' },
  });
  const invalidHeaderSave = within(head).getByRole('button', {
    name: 'Speichern',
  });
  expect((invalidHeaderSave as HTMLButtonElement).disabled).toBe(true);
});

test('Ctrl or Meta+S saves a draft in its form and restores focus', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  const field = await screen.findByLabelText('Betreff'),
    head = document.querySelector<HTMLElement>('.offer-draft-editor-heading')!;
  fireEvent.change(field, { target: { value: 'Per Tastatur gespeichert' } });
  const headerSave = within(head).getByRole('button', { name: 'Speichern' }),
    footerSave = screen.getByRole('button', { name: 'Änderungen speichern' });
  for (const button of [headerSave, footerSave]) {
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Control+S Meta+S');
    expect(button.getAttribute('title')).toMatch(/Strg\+S/);
  }

  function shortcut(target: HTMLElement, options: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', {
      key: 's',
      bubbles: true,
      cancelable: true,
      ...options,
    });
    if (options.isComposing !== undefined)
      Object.defineProperty(event, 'isComposing', {
        value: options.isComposing,
      });
    fireEvent(target, event);
    return event;
  }

  const saves = () =>
    calls.filter(
      (call) => call.url.endsWith('/draft') && call.method === 'PUT',
    );
  field.focus();
  expect(
    shortcut(field, { ctrlKey: true, repeat: true }).defaultPrevented,
  ).toBe(true);
  for (const options of [
    { ctrlKey: true, altKey: true },
    { ctrlKey: true, shiftKey: true },
    { ctrlKey: true, isComposing: true },
  ])
    expect(shortcut(field, options).defaultPrevented).toBe(false);
  expect(saves()).toHaveLength(0);
  expect(shortcut(field, { ctrlKey: true }).defaultPrevented).toBe(true);
  await screen.findByText('Änderungen gespeichert.');
  await waitFor(() => expect(document.activeElement).toBe(field));
  expect(saves()).toHaveLength(1);
  expect(shortcut(field, { metaKey: true }).defaultPrevented).toBe(true);
  fireEvent.change(screen.getByLabelText('Gültigkeit in Tagen'), {
    target: { value: '999' },
  });
  expect(shortcut(field, { ctrlKey: true }).defaultPrevented).toBe(true);
  expect(saves()).toHaveLength(1);
  expect(shortcut(head, { ctrlKey: true }).defaultPrevented).toBe(false);
});

test('keyboard save does not steal focus after the user moves elsewhere', async () => {
  let releaseSave!: (response: Response) => void;
  const pendingSave = new Promise<Response>((resolve) => {
    releaseSave = resolve;
  });
  const { calls } = setup({ put: () => pendingSave });
  render(
    <>
      <button type="button">Elsewhere</button>
      <EventDocuments {...props} />
    </>,
  );
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  const subject = await screen.findByLabelText('Betreff');
  fireEvent.change(subject, { target: { value: 'Per Tastatur gespeichert' } });
  subject.focus();
  const shortcut = new KeyboardEvent('keydown', {
    key: 's',
    metaKey: true,
    bubbles: true,
    cancelable: true,
  });
  fireEvent(subject, shortcut);
  expect(shortcut.defaultPrevented).toBe(true);
  await waitFor(() =>
    expect(
      calls.some(
        (call) => call.url.endsWith('/draft') && call.method === 'PUT',
      ),
    ).toBe(true),
  );
  const edited = {
    ...content,
    subject: 'Per Tastatur gespeichert',
  };
  const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
  elsewhere.focus();
  expect(document.activeElement).toBe(elsewhere);
  releaseSave(Response.json(detail(edited, 2)));
  await screen.findByText('Änderungen gespeichert.');
  expect(document.activeElement).toBe(elsewhere);
});

test('without a template an offer is created blank, empty stays calm, and the first saved position reloads', async () => {
  const { calls } = setup({ template: null, documents: [] });
  const view = render(<EventDocuments {...props} />);
  await openOfferCreate();
  expect(screen.getByText(/Sie können auch ohne Vorlage/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Vorlage'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));

  await screen.findByLabelText('Betreff');
  expect(
    await screen.findByText('Leerer Angebotsentwurf angelegt.'),
  ).toBeTruthy();
  expect(fieldValue('Betreff')).toBe('Angebot');
  expect(fieldValue('Einleitung')).toBe('');
  expect(fieldValue('Schlusstext')).toBe('');
  expect(fieldValue('Gültigkeit in Tagen')).toBe('14');
  expect(
    screen.getByText(
      'Noch keine Positionen. Fügen Sie eine freie Position oder ein Produkt hinzu.',
    ),
  ).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(hasUnsavedChanges()).toBe(false);
  expect(
    screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
  ).toHaveProperty('disabled', true);
  expect(
    screen.getByRole('button', { name: 'Vorschau öffnen' }),
  ).toHaveProperty('disabled', true);
  expect(
    calls.filter((call) => call.url === '/api/v1/documents/blank-offer'),
  ).toHaveLength(1);
  expect(
    calls.find((call) => call.url === '/api/v1/documents/blank-offer')?.body,
  ).toEqual({
    eventId: props.eventId,
    contactId: props.contactId,
  });

  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Dokument anlegen' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByText(
    'Noch keine Positionen. Fügen Sie eine freie Position oder ein Produkt hinzu.',
  );

  fireEvent.click(
    screen.getByRole('button', { name: 'Freie Position hinzufügen' }),
  );
  fireEvent.change(screen.getByLabelText('Beschreibung'), {
    target: { value: 'Fiktiver Startposten' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    lines: [
      {
        productId: null,
        description: 'Fiktiver Startposten',
        quantity: 1,
      },
    ],
  });
  expect(screen.getByRole('link', { name: 'Vorschau öffnen' })).toBeTruthy();

  view.unmount();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const reloaded = await screen.findByRole('group', { name: 'Position 1' });
  expect(within(reloaded).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktiver Startposten',
  );
});

test('a lost blank-offer creation response requires checking the list before another create', async () => {
  const { calls } = setup({
    template: null,
    documents: [],
    blankCreate: () => Promise.reject(new Error('connection lost')),
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText(/Angebotsstatus ist unklar/)).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset'),
  ).toHaveProperty('disabled', true);
  expect(
    screen.getByRole('button', { name: 'Angebote aktualisieren' }),
  ).toBeTruthy();
  expect(
    calls.filter((call) => call.url === '/api/v1/documents/blank-offer'),
  ).toHaveLength(1);
  fireEvent.click(
    screen.getByRole('button', { name: 'Angebote aktualisieren' }),
  );
  await screen.findByText(/Liste aktualisiert.*prüfen/);
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset'),
  ).toHaveProperty('disabled', false);
  expect(
    calls.filter((call) => call.url === '/api/v1/documents/blank-offer'),
  ).toHaveLength(1);
});

test('blank creation still requires the event contact', async () => {
  setup({ template: null, documents: [] });
  render(<EventDocuments {...props} contactId={null} />);
  await openOfferCreate();
  expect(
    screen.getByText(/Für ein Angebot zuerst einen Hauptkontakt zuordnen/),
  ).toBeTruthy();
  expect(
    (
      screen.getByRole('button', {
        name: 'Entwurf anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

test('initial list failure disables creation until a successful retry', async () => {
  setup({ documents: [], initialLoadFail: true });
  render(<EventDocuments {...props} />);
  expect(
    await screen.findByText('Dateien konnten nicht geladen werden.'),
  ).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Dateien konnten nicht geladen werden',
  );
  await openOfferCreate();
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset'),
  ).toHaveProperty('disabled', true);

  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Angebot anlegen' })).getByRole(
      'button',
      { name: 'Dateien erneut laden' },
    ),
  );
  await waitFor(() =>
    expect(
      screen
        .getByRole('button', { name: 'Entwurf anlegen' })
        .closest('fieldset'),
    ).toHaveProperty('disabled', false),
  );
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset'),
  ).toHaveProperty('disabled', false);
});

test('a server error from blank creation requires list verification before retry', async () => {
  const { calls } = setup({
    template: null,
    documents: [],
    blankCreate: () =>
      Promise.resolve(Response.json({ error: 'unavailable' }, { status: 503 })),
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText(/Angebotsstatus ist unklar/)).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset'),
  ).toHaveProperty('disabled', true);
  expect(
    calls.filter((call) => call.url === '/api/v1/documents/blank-offer'),
  ).toHaveLength(1);
});

test('a client error from blank creation remains a known rejection', async () => {
  const { calls } = setup({
    template: null,
    documents: [],
    blankCreate: () =>
      Promise.resolve(Response.json({ error: 'validation' }, { status: 400 })),
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(
    await screen.findByText(
      'Entwurf konnte nicht angelegt werden. Vorlage, Kontakt und Anmeldung prüfen.',
    ),
  ).toBeTruthy();
  expect(screen.queryByText(/Angebotsstatus ist unklar/)).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset'),
  ).toHaveProperty('disabled', false);
  expect(
    calls.filter((call) => call.url === '/api/v1/documents/blank-offer'),
  ).toHaveLength(1);
});

test('a template-backed offer keeps the existing create flow when selected', async () => {
  const { calls } = setup({ documents: [] });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  expect((screen.getByLabelText('Vorlage') as HTMLSelectElement).value).toBe(
    template.id,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  await screen.findByText('Entwurf angelegt.');
  expect(screen.queryByLabelText('Betreff')).toBeNull();
  expect(calls.find((call) => call.method === 'POST')).toMatchObject({
    url: '/api/v1/documents',
    body: {
      templateId: template.id,
      eventId: props.eventId,
      contactId: props.contactId,
    },
  });
});

test('a malformed successful blank-create response is treated as uncertain and is not opened', async () => {
  setup({
    template: null,
    documents: [],
    blankCreate: () =>
      Promise.resolve(
        Response.json(
          { ...blankDetail(), eventId: 'another-event' },
          { status: 201 },
        ),
      ),
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(screen.getByLabelText('Vorlage'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText(/Angebotsstatus ist unklar/)).toBeTruthy();
  expect(screen.queryByLabelText('Betreff')).toBeNull();
});

test('existing standalone information text remains editable', async () => {
  const description = 'Fiktiver Hinweis <b>im Klartext</b>\nZweite Zeile';
  const { calls } = setup({
    initial: {
      ...detail(),
      lines: [line, { kind: 'info', id: 'info-1', position: 1, description }],
    },
    finalize: () => Response.json({ error: 'empty_lines' }, { status: 422 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByRole('group', { name: 'Position 1' });

  expect(
    screen.queryByRole('button', { name: 'Infotext hinzufügen' }),
  ).toBeNull();
  const info = screen.getByRole('group', { name: 'Infotext' });
  const input = within(info).getByRole('textbox', { name: 'Text' });
  const save = screen.getByRole('button', { name: 'Änderungen speichern' });
  expect(input).toHaveProperty('value', description);
  expect(within(info).queryByLabelText('Menge')).toBeNull();
  // EDITOR-VISUAL-01: the Brutto/Netto switch belongs to priced rows only.
  expect(within(info).queryByRole('radiogroup')).toBeNull();
  expect(
    within(info).queryByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toBeNull();
  expect(save).toHaveProperty('disabled', true);

  fireEvent.click(
    screen.getByRole('button', { name: 'Freie Position hinzufügen' }),
  );
  const second = screen.getByRole('group', { name: 'Position 2' });
  fireEvent.change(within(second).getByLabelText('Beschreibung'), {
    target: { value: 'Fiktiver Aufbau' },
  });
  expect(
    info.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();

  fireEvent.click(save);
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    lines: [
      { description: line.description },
      { kind: 'info', description },
      { description: 'Fiktiver Aufbau' },
    ],
  });
  const submitted = calls.find((call) => call.method === 'PUT')?.body as {
    lines: unknown[];
  };
  expect(submitted.lines[1]).toEqual({ kind: 'info', description });

  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const reloaded = await screen.findByRole('group', { name: 'Infotext' });
  const reloadedText = within(reloaded).getByRole('textbox', { name: 'Text' });
  expect(reloadedText).toHaveProperty('value', description);
  fireEvent.change(reloadedText, { target: { value: ' ' } });
  expect(
    screen.getByRole('button', { name: 'Änderungen speichern' }),
  ).toHaveProperty('disabled', true);
  fireEvent.change(reloadedText, { target: { value: 'Geänderter Hinweis' } });

  removePosition('Position 2');
  removePosition('Position 1');
  expect(document.activeElement).toBe(
    within(reloaded).getByRole('textbox', { name: 'Text' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(
    calls.filter((call) => call.method === 'PUT').at(-1)?.body,
  ).toMatchObject({
    lines: [{ kind: 'info', description: 'Geänderter Hinweis' }],
  });
  expect(screen.getByRole('link', { name: 'Vorschau öffnen' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
  ).toHaveProperty('disabled', true);
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  const listFinalize = screen.getByRole('button', {
    name: 'Angebot Entwurf finalisieren',
  });
  expect(listFinalize).toHaveProperty('disabled', false);
  fireEvent.click(listFinalize);
  await screen.findByText(
    'Zum Finalisieren ist mindestens eine Position erforderlich.',
  );
  expect(calls.some((call) => call.url.endsWith('/finalize'))).toBe(true);
});

test('an invoice draft saves the new event contact only when selected', async () => {
  const { calls } = setup({ documents: [{ ...draft, kind: 'invoice' }] });
  render(
    <EventDocuments
      {...props}
      contactId="contact-2"
      contactName="Fiktive Firma"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Rechnung Entwurf bearbeiten' }),
  );
  const recipient = await screen.findByRole('checkbox', {
    name: 'Hauptkontakt als Rechnungsempfänger übernehmen (Fiktive Firma)',
  });
  const save = screen.getByRole('button', { name: 'Änderungen speichern' });
  expect(save).toHaveProperty('disabled', true);
  expect(recipient).toHaveProperty('checked', false);
  fireEvent.click(recipient);
  expect(save).toHaveProperty('disabled', false);
  fireEvent.click(recipient);
  expect(save).toHaveProperty('disabled', true);
  fireEvent.click(recipient);
  fireEvent.click(save);
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    contactId: 'contact-2',
    lines: [{ description: line.description }],
  });
  expect(
    screen.queryByRole('checkbox', {
      name: /Hauptkontakt als Rechnungsempfänger/,
    }),
  ).toBeNull();
});

test('a stale event contact leaves the invoice draft editable', async () => {
  setup({
    documents: [{ ...draft, kind: 'deposit_invoice' }],
    put: () => Response.json({ error: 'missing_reference' }, { status: 422 }),
  });
  render(<EventDocuments {...props} contactId="contact-2" />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Anzahlungsrechnung Entwurf bearbeiten',
    }),
  );
  const recipient = await screen.findByRole('checkbox', {
    name: 'Hauptkontakt als Rechnungsempfänger übernehmen',
  });
  fireEvent.click(recipient);
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect(
    await screen.findByText(
      /Der gewählte Hauptkontakt ist nicht mehr verfügbar/,
    ),
  ).toBeTruthy();
  expect(recipient).toHaveProperty('checked', true);
});

test.each([
  ['offer', 'Angebot'],
  ['invoice', 'Rechnung'],
])('saves and reloads optional positions in a %s draft', async (kind, name) => {
  const { calls } = setup({
    documents: [{ ...draft, kind }],
    initial: {
      ...detail(),
      lines: [
        { ...line, productId: 'product-net', infoText: 'Fiktive Zugabe' },
        { kind: 'info', id: 'info-1', position: 1, description: 'Hinweis' },
      ],
    },
  });
  render(<EventDocuments {...props} />);
  const edit = await screen.findByRole('button', {
    name: `${name} Entwurf bearbeiten`,
  });
  fireEvent.click(edit);
  const checkbox = await screen.findByRole('checkbox', {
    name: 'Optionale Position',
  });
  expect(checkbox).toHaveProperty('checked', false);
  expect(
    within(screen.getByRole('group', { name: 'Infotext' })).queryByRole(
      'checkbox',
    ),
  ).toBeNull();

  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    lines: [
      { optional: true, productId: 'product-net', infoText: 'Fiktive Zugabe' },
      { kind: 'info', description: 'Hinweis' },
    ],
  });
  expect(screen.getByRole('link', { name: 'Vorschau öffnen' })).toBeTruthy();
  await waitFor(() =>
    expect(
      screen.getByRole('button', {
        name: `${name} Entwurf finalisieren`,
      }),
    ).toHaveProperty('disabled', false),
  );
  expect(
    screen.getByText(
      'Der Gesamtbetrag wird ohne optionale Positionen berechnet.',
    ),
  ).toBeTruthy();

  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: `${name} Entwurf bearbeiten` }),
  );
  const reloaded = await screen.findByRole('checkbox', {
    name: 'Optionale Position',
  });
  expect(reloaded).toHaveProperty('checked', true);
  fireEvent.click(reloaded);
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const submitted = calls.filter((call) => call.method === 'PUT').at(-1)
    ?.body as {
    lines: object[];
  };
  expect(submitted.lines[0]).not.toHaveProperty('optional');
});

test('reordering keeps unsaved fields and attached text with the moved position', async () => {
  const first = { ...line, infoText: 'Fiktiver Pakettext' };
  const note = {
    kind: 'info' as const,
    id: 'info-1',
    position: 1,
    description: 'Fiktiver Hinweis',
  };
  const last = {
    ...line,
    id: 'line-2',
    position: 2,
    description: 'Fiktiver Aufbau',
  };
  const { calls } = setup({
    initial: { ...detail(), lines: [first, note, last] },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );

  const firstPosition = await screen.findByRole('group', {
    name: 'Position 1',
  });
  const firstInput = within(firstPosition).getByLabelText('Beschreibung');
  // EDITOR-VISUAL-02: the moves now live in the row menu. Every entry is read
  // through the menu of its row; the entry itself is hidden while it is closed.
  const menu = openRowActions(firstPosition);
  const earlier = within(menu).getByRole('button', {
    name: /nach oben schieben/,
  });
  const later = within(menu).getByRole('button', {
    name: /nach unten schieben/,
  });
  const save = screen.getByRole('button', { name: 'Änderungen speichern' });
  expect(earlier.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(earlier);
  expect(save).toHaveProperty('disabled', true);
  fireEvent.change(firstInput, {
    target: { value: 'Fiktives bearbeitetes Paket' },
  });
  // EDITOR-VISUAL-02: a chosen entry closes the menu and returns the focus to
  // the toggle of the moved row (house pattern), not to the hidden entry.
  const firstToggle = rowAction(firstPosition, /nach unten schieben/);
  expect(document.activeElement).toBe(firstToggle);
  // The second move brings the same row to the end of the list. An information
  // row in between does not change its number, so the boundary is the downward
  // entry itself.
  rowAction(firstPosition, /nach unten schieben/);
  const movedMenu = openRowActions(firstPosition);
  expect(movedMenu.contains(later)).toBe(true);
  expect(later.getAttribute('aria-disabled')).toBe('true');
  expect(
    within(screen.getByRole('group', { name: 'Position 2' })).getByLabelText(
      'Beschreibung',
    ),
  ).toBe(firstInput);
  expect(firstInput).toHaveProperty('value', 'Fiktives bearbeitetes Paket');
  expect(
    within(firstPosition).getByLabelText('Infotext (optional)'),
  ).toHaveProperty('value', 'Fiktiver Pakettext');
  expect(save).toHaveProperty('disabled', false);

  fireEvent.click(save);
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    version: 1,
    lines: [
      { kind: 'info', description: note.description },
      { description: last.description },
      {
        description: 'Fiktives bearbeitetes Paket',
        infoText: 'Fiktiver Pakettext',
      },
    ],
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  expect(
    within(
      await screen.findByRole('group', { name: 'Position 2' }),
    ).getByLabelText('Beschreibung'),
  ).toHaveProperty('value', 'Fiktives bearbeitetes Paket');
});

test('consecutive moves between the same slots renew the polite announcement', async () => {
  setup({
    initial: {
      ...detail(),
      lines: [
        line,
        { ...line, id: 'line-2', position: 1, description: 'Fiktiver Aufbau' },
      ],
    },
  });
  const { container } = render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const firstPosition = await screen.findByRole('group', {
    name: 'Position 1',
  });
  const liveRegion = container.querySelector('[aria-live="polite"]')!;
  // EDITOR-VISUAL-02: the boundary move is read through the row menu; pressing
  // the entry without a destination keeps the polite region silent.
  rowAction(firstPosition, /nach oben schieben/);
  expect(liveRegion.textContent).toBe('');

  const moveFirstRowDown = () =>
    rowAction(
      screen.getByRole('group', { name: 'Position 1' }),
      /nach unten schieben/,
    );
  moveFirstRowDown();
  const firstAnnouncement = liveRegion.firstChild;
  const expected = 'Zeile von Stelle 1 an Stelle 2 verschoben.';
  expect(firstAnnouncement?.textContent).toBe(expected);

  moveFirstRowDown();
  expect(liveRegion.textContent).toBe(expected);
  expect(liveRegion.firstChild).not.toBe(firstAnnouncement);
});

test('only an active position drag can reorder a draft and saving disables dragging', async () => {
  let releaseSave: (value: Response) => void = () => {};
  const pendingSave = new Promise<Response>((resolve) => {
    releaseSave = resolve;
  });
  const next = {
    ...line,
    id: 'line-2',
    position: 1,
    description: 'Fiktiver Aufbau',
  };
  const { calls } = setup({
    initial: { ...detail(), lines: [line, next] },
    put: () => pendingSave,
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  const second = screen.getByRole('group', { name: 'Position 2' });
  const grip = first.querySelector<HTMLElement>('[draggable]')!;
  const transfer = { setData: vi.fn(), dropEffect: 'none' };
  const drag = { dataTransfer: transfer };
  const save = screen.getByRole('button', { name: 'Änderungen speichern' });

  fireEvent.dragOver(second, drag);
  fireEvent.drop(second, drag);
  expect(second.hasAttribute('data-drop-target')).toBe(false);
  expect(save).toHaveProperty('disabled', true);

  fireEvent.dragStart(grip, drag);
  expect(transfer.setData).toHaveBeenCalled();
  fireEvent.dragOver(first, drag);
  expect(first.hasAttribute('data-drop-target')).toBe(false);
  fireEvent.dragOver(second, drag);
  expect(second.hasAttribute('data-drop-target')).toBe(true);
  fireEvent.dragLeave(second);
  expect(second.hasAttribute('data-drop-target')).toBe(false);
  fireEvent.dragOver(second, drag);
  fireEvent.dragEnd(grip, drag);
  expect(second.hasAttribute('data-drop-target')).toBe(false);
  expect(save).toHaveProperty('disabled', true);

  fireEvent.dragStart(grip, drag);
  fireEvent.dragOver(second, drag);
  fireEvent.drop(second, drag);
  expect(second.hasAttribute('data-drop-target')).toBe(false);
  expect(
    within(screen.getByRole('group', { name: 'Position 1' })).getByLabelText(
      'Beschreibung',
    ),
  ).toHaveProperty('value', next.description);
  // EDITOR-VISUAL-02: the row menu is opened before the save so the same
  // assertion can read the move entry; while the request runs, the entry is
  // disabled with the row exactly as it was.
  const menu = openRowActions(first);
  fireEvent.click(save);
  expect(
    within(menu).getByRole('button', { name: /nach oben schieben/ }),
  ).toHaveProperty('disabled', true);
  expect(grip.draggable).toBe(false);
  transfer.setData.mockClear();
  fireEvent.dragStart(grip, drag);
  expect(transfer.setData).not.toHaveBeenCalled();
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    lines: [
      { description: next.description },
      { description: line.description },
    ],
  });
  releaseSave(
    Response.json({
      ...detail(),
      version: 2,
      lines: [
        { ...next, position: 0 },
        { ...line, position: 1 },
      ],
    }),
  );
  await screen.findByText('Änderungen gespeichert.');
});

test('a draft exceeding the UTF-8 request limit stays editable and can be shortened', async () => {
  const longText = '€'.repeat(4000);
  const { calls } = setup({
    detailGet: () =>
      Response.json({
        ...detail(),
        lines: [
          line,
          ...Array.from({ length: 90 }, (_, index) => ({
            id: `info-${index}`,
            position: index + 1,
            kind: 'info',
            description: longText,
          })),
        ],
      }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const firstEdit = await screen.findByLabelText('Betreff');
  fireEvent.change(firstEdit, {
    target: { value: 'Fiktiver Entwurf mit langen Texten' },
  });
  const save = screen.getByRole('button', { name: 'Änderungen speichern' });
  fireEvent.click(save);
  await screen.findByText(
    'Der Entwurf ist zu groß. Bitte kürzen Sie die Texte und speichern Sie erneut.',
  );
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
  expect(firstEdit).toHaveProperty(
    'value',
    'Fiktiver Entwurf mit langen Texten',
  );
  const notes = screen.getAllByRole('textbox', { name: /^Text$/ });
  expect(notes[0]).toHaveProperty('value', longText);
  for (const note of notes.slice(0, 4)) {
    fireEvent.change(note, { target: { value: 'Gekürzter Hinweis' } });
  }
  fireEvent.click(save);
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
});

test('existing and free positions save exactly, removal/addition persist, and row totals refresh without a detail refetch', async () => {
  const primaryLine = {
      ...line,
      productId: '22222222-2222-4222-8222-222222222222',
    },
    secondLine = {
      ...line,
      id: 'line-2',
      position: 1,
      productId: '11111111-1111-4111-8111-111111111111',
      description: 'Fiktive Zusatzleistung',
      unitPriceMinor: 5000,
    },
    savedLines = [
      {
        productId: '22222222-2222-4222-8222-222222222222',
        description: 'Fiktives aktualisiertes Paket',
        quantity: 2,
        unit: 'Pauschale',
        unitPriceMinor: 123456,
        taxBasisPoints: 770,
        discountBasisPoints: 1250,
        discountAmountMinor: null,
        priceBasis: 'gross',
      },
      {
        productId: null,
        description: 'Fiktiver Aufbau',
        quantity: 3,
        unit: 'Stunde',
        unitPriceMinor: 2500,
        taxBasisPoints: 1900,
        discountBasisPoints: 0,
        discountAmountMinor: null,
        priceBasis: 'gross',
      },
    ];
  const { calls } = setup({
    initial: { ...detail(), lines: [primaryLine, secondLine] },
    put: (body) => {
      const returned = {
        ...detail(),
        ...body,
        version: 2,
        netMinor: 23000,
        taxMinor: 4500,
        grossMinor: 27500,
        lines: (body.lines as typeof savedLines).map((entry, position) => ({
          ...entry,
          id: position === 0 ? 'line-1' : 'line-3',
          position,
        })),
      };
      return Response.json(returned);
    },
  });
  const view = render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const first = screen.getByRole('group', { name: 'Position 1' });
  fireEvent.change(within(first).getByLabelText('Beschreibung'), {
    target: { value: 'Fiktives aktualisiertes Paket' },
  });
  fireEvent.change(within(first).getByLabelText('Menge'), {
    target: { value: '2' },
  });
  fireEvent.change(
    within(first).getByLabelText('Einzelpreis (Brutto) in Euro'),
    { target: { value: '1234,56' } },
  );
  fireEvent.change(within(first).getByLabelText('Steuer in Prozent'), {
    target: { value: '7,70' },
  });
  fireEvent.change(within(first).getByLabelText('Rabatt in Prozent'), {
    target: { value: '12,50' },
  });
  removePosition('Position 2');
  expect(document.activeElement).toBe(
    within(first).getByLabelText('Beschreibung'),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Freie Position hinzufügen' }),
  );
  const second = screen.getByRole('group', { name: 'Position 2' });
  expect(document.activeElement).toBe(
    within(second).getByLabelText('Beschreibung'),
  );
  fireEvent.change(within(second).getByLabelText('Beschreibung'), {
    target: { value: 'Fiktiver Aufbau' },
  });
  fireEvent.change(within(second).getByLabelText('Menge'), {
    target: { value: '3' },
  });
  fireEvent.change(within(second).getByLabelText('Einheit'), {
    target: { value: 'Stunde' },
  });
  fireEvent.change(
    within(second).getByLabelText('Einzelpreis (Brutto) in Euro'),
    { target: { value: '25' } },
  );

  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      version: 1,
      ...content,
      // DOC-PRODUCT-01.5: an untouched discount names all three halves as null.
      totalDiscountKind: null,
      totalDiscountValue: null,
      totalDiscountNote: null,
      lines: savedLines,
    }),
  );
  await screen.findByText('Änderungen gespeichert.');
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(document.querySelector('.document-meta')?.textContent).toContain(
    '275,00',
  );
  expect(
    calls.filter((call) => call.url === '/api/v1/documents/doc-1'),
  ).toHaveLength(1);
  expect(
    calls.filter(
      (call) =>
        call.url.startsWith('/api/v1/documents?eventId=') &&
        call.method === 'GET',
    ),
  ).toHaveLength(1);
  view.unmount();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const persistedPosition = await screen.findByRole('group', {
    name: 'Position 2',
  });
  expect(
    within(persistedPosition).getByLabelText('Beschreibung'),
  ).toHaveProperty('value', 'Fiktiver Aufbau');
});

test('the catalog loads on demand and appends a net product converted into the gross document', async () => {
  const archivedReference = 'product-archived';
  const { calls } = setup({
    initial: {
      ...detail(),
      lines: [{ ...line, productId: archivedReference }],
    },
  });
  const view = render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  // DESIGN-65 (Nr. 30): a draft that carries a product position loads the
  // catalog right away for the reservation note; the picker later reuses
  // that single load.
  await waitFor(() =>
    expect(
      calls.filter((call) => call.url === '/api/v1/products'),
    ).toHaveLength(1),
  );
  const original = screen.getByRole('group', { name: 'Position 1' });
  expect(within(original).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    line.description,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  const picker = await screen.findByRole('dialog', {
    name: 'Produkt auswählen',
  });
  expect(calls.filter((call) => call.url === '/api/v1/products')).toHaveLength(
    1,
  );
  // The modal lists the active products as accessible checkboxes; an archived
  // row stays out exactly as the old select did.
  expect(within(picker).getAllByRole('checkbox')).toHaveLength(2);
  expect(
    within(picker).queryByRole('checkbox', { name: /Fiktives Archivprodukt/ }),
  ).toBeNull();

  // Choosing only stages the source; it does not replace or append anything.
  expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(1);
  expect(within(original).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    line.description,
  );
  expect(hasUnsavedChanges()).toBe(false);

  // Closing without the add action discards the choice and keeps the draft.
  fireEvent.click(within(picker).getByRole('button', { name: 'Schließen' }));
  expect(
    screen.queryByRole('dialog', { name: 'Produkt auswählen' }),
  ).toBeNull();
  const reopened = await openProductPicker();
  expect(calls.filter((call) => call.url === '/api/v1/products')).toHaveLength(
    1,
  );
  expect(productOption(reopened, /Fiktives Nettoprodukt/).checked).toBe(false);
  fireEvent.click(productOption(reopened, /Fiktives Nettoprodukt/));
  addChosen(reopened);

  const added = await screen.findByRole('group', { name: 'Position 2' });
  expect(
    screen.queryByRole('dialog', { name: 'Produkt auswählen' }),
  ).toBeNull();
  expect(within(added).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktives Nettoprodukt',
  );
  expect(within(added).getByLabelText('Einheit')).toHaveProperty(
    'value',
    'Paket',
  );
  // UI-BKP-11: 100,00 € net at 19 % joins the gross document as 119,00 €.
  expect(
    within(added).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '119.00');
  expect(basisOf(added)).toBe('gross');
  expect(within(added).getByLabelText('Steuer in Prozent')).toHaveProperty(
    'value',
    '19.00',
  );
  expect(within(added).getByLabelText('Menge')).toHaveProperty('value', '1');
  expect(within(added).getByLabelText('Rabatt in Prozent')).toHaveProperty(
    'value',
    '0.00',
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(added).getByLabelText('Beschreibung'),
    ),
  );

  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const savedBody = calls.find((call) => call.method === 'PUT')?.body as {
    lines: Array<Record<string, unknown>>;
  };
  expect(savedBody.lines).toHaveLength(2);
  expect(savedBody.lines[0]).toMatchObject({
    productId: archivedReference,
    description: line.description,
    unitPriceMinor: line.unitPriceMinor,
  });
  expect(savedBody.lines[1]).toMatchObject({
    productId: 'product-net',
    description: 'Fiktives Nettoprodukt',
    quantity: 1,
    unit: 'Paket',
    unitPriceMinor: 11900,
    taxBasisPoints: 1900,
    discountBasisPoints: 0,
    priceBasis: 'gross',
  });

  view.unmount();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const reloaded = await screen.findByRole('group', { name: 'Position 2' });
  expect(within(reloaded).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktives Nettoprodukt',
  );
  expect(
    within(reloaded).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '119.00');
  expect(basisOf(reloaded)).toBe('gross');
});

test('catalog prices join in the document basis and an impossible conversion adds nothing', async () => {
  setup({
    products: [
      ...catalogProducts,
      {
        id: 'product-overflow',
        name: 'Fiktives Produkt mit Überlauf',
        unit: 'Stück',
        priceMinor: Number.MAX_SAFE_INTEGER,
        priceBasis: 'net',
        taxBasisPoints: 1,
        state: 'active',
      },
    ],
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  const picker = await screen.findByRole('dialog', {
    name: 'Produkt auswählen',
  });
  fireEvent.click(productOption(picker, /Fiktives Bruttoprodukt/));
  addChosen(picker);
  const grossLine = await screen.findByRole('group', { name: 'Position 2' });
  expect(
    within(grossLine).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '123.45');
  expect(basisOf(grossLine)).toBe('gross');
  expect(
    within(grossLine).getByLabelText('Infotext (optional)'),
  ).toHaveProperty('value', '');

  // A net price at the largest safe minor unit cannot become gross: the
  // operator is told and nothing is appended.
  const reopened = await openProductPicker();
  fireEvent.click(productOption(reopened, /Fiktives Produkt mit Überlauf/));
  addChosen(reopened);
  expect(
    await within(reopened).findByText(/lässt sich nicht in die Preisbasis/),
  ).toBeTruthy();
  expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(2);
});

test('the product dialog searches by name and description and discards a closed choice', async () => {
  setup({
    products: [
      {
        ...catalogProducts[0]!,
        description: 'Fiktiver Katalogtext für den Aufbau',
      },
      catalogProducts[1]!,
    ],
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const dialog = await openProductPicker();
  const search = within(dialog).getByLabelText('Produkt suchen');
  expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2);

  // The search narrows the loaded list by name and by description; it never
  // changes the catalog request.
  fireEvent.change(search, { target: { value: 'Aufbau' } });
  expect(within(dialog).getAllByRole('checkbox')).toHaveLength(1);
  expect(
    within(dialog).getByRole('checkbox', { name: /Nettoprodukt/ }),
  ).toBeTruthy();
  fireEvent.change(search, { target: { value: 'bruttoprodukt' } });
  expect(within(dialog).getAllByRole('checkbox')).toHaveLength(1);
  fireEvent.change(search, { target: { value: 'kein solcher Treffer' } });
  expect(within(dialog).getByText('Keine Produkte gefunden.')).toBeTruthy();

  // Escape closes without the add action; the staged choice is gone with it.
  fireEvent.change(search, { target: { value: '' } });
  fireEvent.click(productOption(dialog, /Nettoprodukt/));
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(
    screen.queryByRole('dialog', { name: 'Produkt auswählen' }),
  ).toBeNull();
  expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Produkt hinzufügen' })).toBe(
    document.activeElement,
  );
  const reopened = await openProductPicker();
  expect(productOption(reopened, /Nettoprodukt/).checked).toBe(false);
});

test('the product dialog appends every chosen product in list order and focuses the first new position', async () => {
  const { calls } = setup({
    products: [
      {
        ...catalogProducts[0]!,
        description: 'Fiktiver Nettotext',
      },
      { ...catalogProducts[1]!, description: 'Fiktiver Bruttotext' },
    ],
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const dialog = await openProductPicker();
  // The click order is deliberately reversed; the list order decides.
  fireEvent.click(productOption(dialog, /Fiktives Bruttoprodukt/));
  fireEvent.click(productOption(dialog, /Fiktives Nettoprodukt/));
  addChosen(dialog);

  const first = await screen.findByRole('group', { name: 'Position 2' });
  const second = await screen.findByRole('group', { name: 'Position 3' });
  expect(within(first).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktives Nettoprodukt',
  );
  expect(within(first).getByLabelText('Einheit')).toHaveProperty(
    'value',
    'Paket',
  );
  expect(
    within(first).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '119.00');
  expect(basisOf(first)).toBe('gross');
  expect(within(first).getByLabelText('Steuer in Prozent')).toHaveProperty(
    'value',
    '19.00',
  );
  expect(within(first).getByLabelText('Menge')).toHaveProperty('value', '1');
  expect(within(first).getByLabelText('Rabatt in Prozent')).toHaveProperty(
    'value',
    '0.00',
  );
  expect(within(first).getByLabelText('Infotext (optional)')).toHaveProperty(
    'value',
    'Fiktiver Nettotext',
  );
  expect(within(second).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktives Bruttoprodukt',
  );
  expect(
    within(second).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '123.45');
  expect(basisOf(second)).toBe('gross');
  expect(within(second).getByLabelText('Steuer in Prozent')).toHaveProperty(
    'value',
    '7.00',
  );
  expect(within(second).getByLabelText('Infotext (optional)')).toHaveProperty(
    'value',
    'Fiktiver Bruttotext',
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(first).getByLabelText('Beschreibung'),
    ),
  );
  expect(
    screen.queryByRole('dialog', { name: 'Produkt auswählen' }),
  ).toBeNull();
  expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(3);
  expect(calls.filter((call) => call.url === '/api/v1/products')).toHaveLength(
    1,
  );
  expect(hasUnsavedChanges()).toBe(true);
});

test('a backdrop close keeps the draft and an empty choice cannot be added', async () => {
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const dialog = await openProductPicker();
  const add = within(dialog).getByRole('button', { name: 'Hinzufügen' });
  expect(add).toHaveProperty('disabled', true);
  fireEvent.click(productOption(dialog, /Nettoprodukt/));
  expect(add).toHaveProperty('disabled', false);
  fireEvent.click(productOption(dialog, /Nettoprodukt/));
  expect(add).toHaveProperty('disabled', true);

  fireEvent.mouseDown(dialog, { clientX: -10, clientY: -10 });
  expect(
    screen.queryByRole('dialog', { name: 'Produkt auswählen' }),
  ).toBeNull();
  expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(1);
  // The old single row stays exactly as it was.
  expect(screen.getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    line.description,
  );
});

test('one add activation appends the chosen batch once', async () => {
  setup({ products: [catalogProducts[0]!, catalogProducts[1]!] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const dialog = await openProductPicker();
  fireEvent.click(productOption(dialog, /Nettoprodukt/));
  fireEvent.click(productOption(dialog, /Bruttoprodukt/));
  const add = within(dialog).getByRole('button', { name: 'Hinzufügen' });
  fireEvent.click(add);
  // A second activation of the same action never becomes a second batch.
  fireEvent.click(add);
  expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(3);
});

test('a stored net document loads as Netto and switching converts the prices', async () => {
  const { calls } = setup({
    initial: {
      ...detail(),
      lines: [{ ...line, unitPriceMinor: 10000, priceBasis: 'net' as const }],
    },
  });
  const view = render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const position = screen.getByRole('group', { name: 'Position 1' });
  expect(basisOf(position)).toBe('net');
  expect(
    within(documentBasisSwitch()).getByRole('radio', { name: 'Netto' }),
  ).toHaveProperty('checked', true);
  expect(
    within(position).getByLabelText('Einzelpreis (Netto) in Euro'),
  ).toHaveProperty('value', '100.00');

  // UI-BKP-11: switching the document converts the price, so the sums stay
  // the same instead of silently growing by the tax.
  fireEvent.click(
    within(documentBasisSwitch()).getByRole('radio', { name: 'Brutto' }),
  );
  expect(screen.getByText(/Preise auf Brutto umgerechnet/)).toBeTruthy();
  expect(
    within(position).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '119.00');
  expect(
    within(position).queryByLabelText('Einzelpreis (Netto) in Euro'),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const savedBody = calls.find((call) => call.method === 'PUT')?.body as {
    lines: Array<Record<string, unknown>>;
  };
  expect(savedBody.lines[0]).toMatchObject({
    unitPriceMinor: 11900,
    priceBasis: 'gross',
  });
  expect(basisOf(position)).toBe('gross');

  view.unmount();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const reloaded = await screen.findByRole('group', { name: 'Position 1' });
  expect(basisOf(reloaded)).toBe('gross');
  expect(
    within(reloaded).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '119.00');
});

test('mixed gross and net positions show and send their basis while the server total stays authoritative', async () => {
  const netLine = {
      ...line,
      id: 'line-2',
      position: 1,
      description: 'Fiktives Nettopaket',
      unit: 'Pauschale',
      unitPriceMinor: 10000,
      priceBasis: 'net' as const,
    },
    mixed = {
      ...detail(),
      netMinor: 30924,
      taxMinor: 5876,
      grossMinor: 36800,
      lines: [line, netLine],
    };
  const { calls } = setup({
    initial: mixed as ReturnType<typeof detail>,
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const gross = screen.getByRole('group', { name: 'Position 1' }),
    net = screen.getByRole('group', { name: 'Position 2' });
  expect(basisOf(gross)).toBe('gross');
  expect(basisOf(net)).toBe('net');
  // UI-BKP-11: an older mixed draft says so; the switch names neither basis.
  expect(screen.getByText(/Brutto und Netto gemischt/)).toBeTruthy();
  expect(
    within(documentBasisSwitch()).queryByRole('radio', { checked: true }),
  ).toBeNull();
  expect(
    within(gross).getByLabelText('Einzelpreis (Brutto) in Euro'),
  ).toHaveProperty('value', '249.00');
  expect(
    within(net).getByLabelText('Einzelpreis (Netto) in Euro'),
  ).toHaveProperty('value', '100.00');
  const total = () =>
    screen.getByText(/Gespeicherter Gesamtbetrag/).textContent;
  expect(total()).toContain('368,00');

  // Doubling the quantity is arithmetic only the core owns; the shown total
  // stays the confirmed server amount until the next save response.
  fireEvent.change(within(net).getByLabelText('Menge'), {
    target: { value: '2' },
  });
  expect(total()).toContain('368,00');
  expect(screen.queryByRole('link', { name: 'Vorschau öffnen' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const savedBody = calls.find((call) => call.method === 'PUT')?.body as {
    lines: Array<Record<string, unknown>>;
  };
  expect(savedBody.lines.map((entry) => entry.priceBasis)).toEqual([
    'gross',
    'net',
  ]);
  expect(savedBody.lines[1]).toMatchObject({
    quantity: 2,
    unitPriceMinor: 10000,
  });
  expect(total()).toContain('368,00');
  // Choosing Netto converts the gross position only (249,00 / 1,19).
  fireEvent.click(
    within(documentBasisSwitch()).getByRole('radio', { name: 'Netto' }),
  );
  expect(
    within(gross).getByLabelText('Einzelpreis (Netto) in Euro'),
  ).toHaveProperty('value', '209.24');
  expect(
    within(net).getByLabelText('Einzelpreis (Netto) in Euro'),
  ).toHaveProperty('value', '100.00');
  expect(screen.queryByText(/Brutto und Netto gemischt/)).toBeNull();
});

test('catalog failure can be retried and an empty active catalog has a clear state', async () => {
  let attempts = 0;
  setup({
    productsGet: () => {
      attempts += 1;
      return attempts === 1
        ? Promise.reject(new Error('offline'))
        : Promise.resolve(Response.json(catalogProducts));
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  const failed = await screen.findByRole('dialog', {
    name: 'Produkt auswählen',
  });
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Produktkatalog konnte nicht geladen werden.',
  );
  fireEvent.click(
    within(failed).getByRole('button', { name: 'Katalog erneut laden' }),
  );
  expect(await within(failed).findAllByRole('checkbox')).toHaveLength(2);
  expect(attempts).toBe(2);
  fireEvent.click(within(failed).getByRole('button', { name: 'Schließen' }));

  cleanup();
  setup({ products: [] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  expect(
    await screen.findByText('Keine aktiven Produkte im Katalog.'),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Hinzufügen' })).toHaveProperty(
    'disabled',
    true,
  );
});

test('a delayed catalog response does not replace edits made while it loads', async () => {
  let resolveProducts!: (response: Response) => void;
  setup({
    productsGet: () =>
      new Promise<Response>((resolve) => {
        resolveProducts = resolve;
      }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Produkt auswählen',
  });
  expect(await screen.findByText('Produktkatalog wird geladen.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Beschreibung'), {
    target: { value: 'Fiktive eigene Änderung während des Ladens' },
  });
  resolveProducts(Response.json(catalogProducts));
  await within(dialog).findAllByRole('checkbox');
  expect(screen.getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktive eigene Änderung während des Ladens',
  );
});

test('a delayed catalog failure does not replace an offer version-conflict message', async () => {
  let rejectCatalog!: (response: Response) => void;
  setup({
    productsGet: () =>
      new Promise<Response>((resolve) => {
        rejectCatalog = resolve;
      }),
    put: () => Response.json({ error: 'conflict' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktiver geänderter Betreff' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  const conflict = await screen.findByText(/zwischenzeitlich geändert/);
  rejectCatalog(Response.json({ error: 'offline' }, { status: 503 }));
  await screen.findByText('Produktkatalog konnte nicht geladen werden.');
  expect(conflict.textContent).toContain('zwischenzeitlich geändert');
  expect(conflict.closest('[role="alert"]')).toBeTruthy();
});

test('catalog failure remains local when an offer save succeeds', async () => {
  setup({ productsGet: () => Promise.reject(new Error('offline')) });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  await screen.findByText('Produktkatalog konnte nicht geladen werden.');
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktiver gespeicherter Betreff' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  const saved = await screen.findByText('Änderungen gespeichert.');
  expect(saved.closest('[role="status"]')).toBeTruthy();
  expect(
    screen
      .getByText('Produktkatalog konnte nicht geladen werden.')
      .closest('[role="alert"]'),
  ).toBeTruthy();
});

test('removing the first of three positions focuses the first surviving description', async () => {
  const secondLine = {
      ...line,
      id: 'line-2',
      position: 1,
      description: 'Zweite Leistung',
    },
    thirdLine = {
      ...line,
      id: 'line-3',
      position: 2,
      description: 'Dritte Leistung',
    };
  setup({ initial: { ...detail(), lines: [line, secondLine, thirdLine] } });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByRole('group', { name: 'Position 3' });
  removePosition('Position 1');
  const remaining = screen.getByRole('group', { name: 'Position 1' });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(remaining).getByLabelText('Beschreibung'),
    ),
  );
  expect(within(remaining).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Zweite Leistung',
  );
});

test('removing the middle of three positions focuses the next surviving description', async () => {
  const secondLine = {
      ...line,
      id: 'line-2',
      position: 1,
      description: 'Zweite Leistung',
    },
    thirdLine = {
      ...line,
      id: 'line-3',
      position: 2,
      description: 'Dritte Leistung',
    };
  setup({ initial: { ...detail(), lines: [line, secondLine, thirdLine] } });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByRole('group', { name: 'Position 3' });
  removePosition('Position 2');
  const remaining = screen.getByRole('group', { name: 'Position 2' });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(remaining).getByLabelText('Beschreibung'),
    ),
  );
  expect(within(remaining).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Dritte Leistung',
  );
});

test('saving sends all values with the loaded version, survives reload, and finalizes that version', async () => {
  const { calls } = setup();
  const view = render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktive aktualisierte Betreffzeile' },
  });
  fireEvent.change(screen.getByLabelText('Einleitung'), {
    target: { value: 'Fiktive aktualisierte Einleitung' },
  });
  fireEvent.change(screen.getByLabelText('Schlusstext'), {
    target: { value: 'Fiktiver aktualisierter Schluss' },
  });
  fireEvent.change(screen.getByLabelText('Gültigkeit in Tagen'), {
    target: { value: '30' },
  });
  const saveButton = screen.getByRole('button', {
    name: 'Änderungen speichern',
  });
  saveButton.focus();
  fireEvent.click(saveButton);

  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      version: 1,
      subject: 'Fiktive aktualisierte Betreffzeile',
      introText: 'Fiktive aktualisierte Einleitung',
      outroText: 'Fiktiver aktualisierter Schluss',
      validityDays: 30,
      totalDiscountKind: null,
      totalDiscountValue: null,
      totalDiscountNote: null,
      lines: [
        {
          productId: null,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unitPriceMinor: line.unitPriceMinor,
          taxBasisPoints: line.taxBasisPoints,
          discountBasisPoints: line.discountBasisPoints,
          discountAmountMinor: null,
          priceBasis: 'gross',
        },
      ],
    }),
  );
  expect(await screen.findByText('Änderungen gespeichert.')).toBeTruthy();
  expect(document.activeElement).toBe(saveButton);
  expect(hasUnsavedChanges()).toBe(false);
  expect(
    screen.getByRole('link', { name: 'Vorschau öffnen' }).getAttribute('href'),
  ).toBe('/api/v1/documents/doc-1/preview');

  view.unmount();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  await screen.findByLabelText('Betreff');
  expect(fieldValue('Betreff')).toBe('Fiktive aktualisierte Betreffzeile');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Angebot Entwurf finalisieren',
    }),
  );
  await waitFor(() =>
    expect(calls.find((call) => call.url.endsWith('/finalize'))?.body).toEqual({
      version: 2,
    }),
  );
});

test('the document date is sent only when changed and can be cleared again', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  const field = await screen.findByLabelText('Dokumentdatum (optional)');
  expect(field.getAttribute('type')).toBe('date');
  expect((field as HTMLInputElement).value).toBe('');
  fireEvent.change(field, { target: { value: '2030-10-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.method === 'PUT').at(-1)?.body,
    ).toMatchObject({ documentDate: '2030-10-01' }),
  );
  expect(await screen.findByText('Änderungen gespeichert.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Dokumentdatum (optional)'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(2),
  );
  expect(
    calls.filter((call) => call.method === 'PUT').at(-1)?.body,
  ).toMatchObject({ documentDate: null });
});

test('position fields stay disabled while a save is pending and re-enable after success', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const { calls } = setup({ put: () => pending });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const subject = await screen.findByLabelText('Betreff');
  fireEvent.change(subject, { target: { value: 'Fiktiver neuer Betreff' } });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.some((call) => call.method === 'PUT')).toBe(true),
  );
  expect(screen.getByRole('group', { name: 'Position 1' })).toHaveProperty(
    'disabled',
    true,
  );
  finish(
    Response.json({
      ...detail(),
      subject: 'Fiktiver neuer Betreff',
      version: 2,
    }),
  );
  await screen.findByText('Änderungen gespeichert.');
  expect(screen.getByRole('group', { name: 'Position 1' })).toHaveProperty(
    'disabled',
    false,
  );
});

test('pending finalization locks draft fields, saving and closing until its result', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const { calls } = setup({ finalize: () => pending });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const subject = await screen.findByLabelText('Betreff');
  fireEvent.click(
    screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
  );
  await screen.findByText('Dokument wird finalisiert …');
  const close = screen.getByRole('button', {
    name: 'Dateien – Bearbeitung schließen',
  });
  const save = screen.getByRole('button', { name: 'Änderungen speichern' });
  expect(subject).toHaveProperty('disabled', true);
  expect(screen.getByRole('group', { name: 'Position 1' })).toHaveProperty(
    'disabled',
    true,
  );
  expect(close).toHaveProperty('disabled', true);
  expect(save).toHaveProperty('disabled', true);
  fireEvent.change(subject, {
    target: { value: 'Fiktive Änderung während Finalisierung' },
  });
  fireEvent.keyDown(subject, { key: 'Escape' });
  fireEvent.click(close);
  fireEvent.submit(save.closest('form')!);
  expect(subject.isConnected).toBe(true);
  expect(fieldValue('Betreff')).toBe(content.subject);
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
  finish(Response.json({ error: 'artifact_failed' }, { status: 409 }));
  await screen.findByText(
    'PDF konnte nicht erzeugt werden. Bitte Betreiber informieren.',
  );
  await waitFor(() => expect(subject).toHaveProperty('disabled', false));
  fireEvent.click(close);
  expect(subject.isConnected).toBe(false);
});

test('the document editor guards event removal, closing and browser navigation', async () => {
  let finishRemoval!: (reply: Response) => void;
  const pendingRemoval = new Promise<Response>((resolve) => {
    finishRemoval = resolve;
  });
  const { calls } = setup({
    eventRemove: () => pendingRemoval,
    eventDetail: {
      event: {
        id: 'event-1',
        version: 1,
        name: 'Fiktives Event',
        status: 'inquiry',
        eventDate: null,
        startsAt: null,
        endsAt: null,
        timeZone: 'Europe/Berlin',
        eventTypeId: null,
        packageId: null,
        locationId: null,
        venue: null,
        venueOverride: false,
        primaryContactId: 'contact-1',
        additionalContactIds: [],
        source: '',
        description: '',
        notesHtml: '',
      },
      contacts: [],
      location: null,
      eventType: null,
      package: null,
      activities: [],
    },
  });
  const onClose = vi.fn(),
    onRecordDirtyChange = vi.fn();
  render(
    <EventDetails
      id="event-1"
      csrfToken={props.csrfToken}
      statuses={[]}
      onChanged={async () => {}}
      onClose={onClose}
      onRecordDirtyChange={onRecordDirtyChange}
    />,
  );
  await screen.findByRole('heading', { name: 'Fiktives Event' });
  await openRecordMenu();
  const remove = screen.getByRole('button', { name: 'Event löschen' });
  expect(remove).toHaveProperty('disabled', false);
  fireEvent.click(screen.getByRole('button', { name: 'Dateien' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const subject = await screen.findByLabelText('Betreff');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const close = screen.getByRole('button', { name: 'Zurück' });
  expect(remove).toHaveProperty('disabled', true);
  fireEvent.click(close);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.change(subject, {
    target: { value: 'Fiktive ungespeicherte Eingabe' },
  });
  expect(onRecordDirtyChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(remove);
  expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(close);
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(fieldValue('Betreff')).toBe('Fiktive ungespeicherte Eingabe');
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  const acceptedUrl = window.location.href;
  const removeGuard = installUnsavedNavigationGuard();
  try {
    window.history.replaceState(null, '', '#event-other');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(window.location.href).toBe(acceptedUrl);
  } finally {
    removeGuard();
    window.history.replaceState(null, '', acceptedUrl);
  }
  confirm.mockReturnValue(true);
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(remove).toHaveProperty('disabled', false);
  const edit = screen.getByRole('button', {
    name: 'Angebot Entwurf bearbeiten',
  });
  const create = screen.getByRole('button', { name: 'Dokument anlegen' });
  // DESIGN-64 (Nr. 29): the trigger opens the dialog; the dialog confirms.
  fireEvent.click(remove);
  const dialog = await screen.findByRole('dialog', { name: 'Event löschen' });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Event löschen' }),
  );
  expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
  expect(edit).toHaveProperty('disabled', true);
  expect(create).toHaveProperty('disabled', true);
  fireEvent.click(edit);
  expect(screen.queryByLabelText('Betreff')).toBeNull();
  finishRemoval(Response.json({ error: 'conflict' }, { status: 409 }));
  await waitFor(() => expect(edit).toHaveProperty('disabled', false));
});

test('legacy draft values are initialized from the current template only in the editor and disclosed', async () => {
  const archivedTemplate = { ...template, state: 'archived' };
  const { calls } = setup({
    initial: detail(null),
    template: archivedTemplate,
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  await screen.findByLabelText('Betreff');
  expect(fieldValue('Betreff')).toBe('Fiktives Angebot');
  expect(
    screen.getByText(/Dieser ältere Entwurf enthält keine gespeicherten Texte/),
  ).toBeTruthy();
  expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.some((call) => call.method === 'PUT')).toBe(true),
  );
  expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
    version: 1,
    ...content,
    totalDiscountKind: null,
    totalDiscountValue: null,
    totalDiscountNote: null,
    lines: [
      {
        productId: null,
        description: line.description,
        quantity: line.quantity,
        unit: line.unit,
        unitPriceMinor: line.unitPriceMinor,
        taxBasisPoints: line.taxBasisPoints,
        discountBasisPoints: line.discountBasisPoints,
        discountAmountMinor: null,
        priceBasis: 'gross',
      },
    ],
  });
});

test('malformed detail data is rejected without rendering a blank editor', async () => {
  setup({
    detailGet: () => Response.json({ ...detail(), subject: undefined }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  expect(
    await screen.findByText(/Entwurf konnte nicht geladen werden/),
  ).toBeTruthy();
  expect(screen.queryByLabelText('Betreff')).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Entwurf erneut laden' }),
  ).toBeTruthy();
});

test('an invalid successful PUT response is treated as uncertain and keeps the input', async () => {
  const { calls } = setup({ put: () => Response.json(detail(null)) });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktive Eingabe bleibt sichtbar' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect(await screen.findByText(/Speicherstatus ist unklar/)).toBeTruthy();
  expect(fieldValue('Betreff')).toBe('Fiktive Eingabe bleibt sichtbar');
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
});

test('an unchanged legacy snapshot needs an explicit save and cannot be finalized while open', async () => {
  setup({ initial: detail(null) });
  render(<EventDocuments {...props} />);
  const edit = await screen.findByRole('button', {
    name: 'Angebot Entwurf bearbeiten',
  });
  fireEvent.click(edit);
  await screen.findByLabelText('Betreff');
  expect(
    screen.getByRole('button', { name: 'Änderungen speichern' }),
  ).toHaveProperty('disabled', false);
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
    ).toHaveProperty('disabled', true),
  );

  expect(
    screen.queryByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  ).toBeNull();
});

test('legacy text stays unavailable when its archived template is missing', async () => {
  setup({ initial: detail(null), template: null });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  expect(
    await screen.findByText(/Entwurf konnte nicht geladen werden/),
  ).toBeTruthy();
  expect(screen.queryByLabelText('Betreff')).toBeNull();
  expect(screen.queryByRole('link', { name: 'Vorschau öffnen' })).toBeNull();
});

test('field limits and validity range are explicit and invalid days block saving', async () => {
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  const subject = await screen.findByLabelText('Betreff'),
    intro = screen.getByLabelText('Einleitung'),
    outro = screen.getByLabelText('Schlusstext'),
    validity = screen.getByLabelText('Gültigkeit in Tagen');
  expect(subject).toHaveProperty('maxLength', 200);
  expect(intro).toHaveProperty('maxLength', 4000);
  expect(outro).toHaveProperty('maxLength', 4000);
  // 0 days is an offer without a validity period, named in the description.
  expect(validity).toHaveProperty('min', '0');
  expect(validity).toHaveProperty('max', '365');
  expect(
    document.getElementById(validity.getAttribute('aria-describedby')!)!
      .textContent,
  ).toContain('0 = ohne Gültigkeit');
  // DESIGN-87: the head fieldset gates the two special-value hints behind their
  // fields; the due-date consequence stays as the section's resting hint.
  const head = document.querySelector('.offer-draft-group')!;
  expect(head.querySelectorAll('.document-hint.hint-focus').length).toBe(2);
  const resting = Array.from(head.querySelectorAll('.document-hint')).filter(
    (hint) => !hint.classList.contains('hint-focus'),
  );
  expect(resting.length).toBeLessThanOrEqual(1);
  const save = () =>
    screen.getByRole('button', { name: 'Änderungen speichern' });
  fireEvent.change(validity, { target: { value: '0' } });
  expect(save()).toHaveProperty('disabled', false);
  fireEvent.change(validity, { target: { value: '-1' } });
  expect(save()).toHaveProperty('disabled', true);
  fireEvent.change(validity, { target: { value: '366' } });
  expect(save()).toHaveProperty('disabled', true);
});

test('blank and invalid position values block saving without sending a request', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const position = await screen.findByRole('group', { name: 'Position 1' });
  const edits = [
    ['Beschreibung', ''],
    ['Beschreibung', 'Fiktives Fotobox-Paket'],
    ['Menge', '-1'],
    ['Menge', '1'],
    ['Einzelpreis (Brutto) in Euro', '-0,01'],
    ['Einzelpreis (Brutto) in Euro', '249,00'],
    ['Steuer in Prozent', '100,01'],
    ['Steuer in Prozent', '19'],
    ['Rabatt in Prozent', 'abc'],
    ['Rabatt in Prozent', '0'],
    ['Einheit', ''],
    ['Einheit', 'Pauschale'],
  ] as const;
  for (const [label, value] of edits) {
    fireEvent.change(within(position).getByLabelText(label), {
      target: { value },
    });
    if (
      !value ||
      value.startsWith('-') ||
      value === '100,01' ||
      value === 'abc'
    ) {
      expect(
        screen.getByRole('button', { name: 'Änderungen speichern' }),
      ).toHaveProperty('disabled', true);
      fireEvent.click(
        screen.getByRole('button', { name: 'Änderungen speichern' }),
      );
    }
  }
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
});

test('large stored totals and prices retain every cent in the editor and document row', async () => {
  const large = Number.MAX_SAFE_INTEGER;
  setup({
    initial: {
      ...detail(),
      grossMinor: large,
      lines: [{ ...line, unitPriceMinor: large }],
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  const total = await screen.findByText(/Gesamtbetrag/);
  expect(total.textContent).toContain('90.071.992.547.409,91 €');
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(document.querySelector('.document-meta')?.textContent).toContain(
    '90.071.992.547.409,91 €',
  );
});

test('dirty editor keeps route protection and Escape cancellation until discard is confirmed', async () => {
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  const subject = await screen.findByLabelText('Betreff');
  fireEvent.change(subject, {
    target: { value: 'Fiktiver ungespeicherter Text' },
  });
  expect(hasUnsavedChanges()).toBe(true);

  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.keyDown(subject, { key: 'Escape' });
  expect(screen.getByLabelText('Betreff')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(screen.getByLabelText('Betreff')).toBeTruthy();

  confirm.mockReturnValue(true);
  fireEvent.keyDown(screen.getByLabelText('Betreff'), { key: 'Escape' });
  expect(screen.queryByLabelText('Betreff')).toBeNull();
  expect(hasUnsavedChanges()).toBe(false);
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
});

test('a dirty offer editor blocks finalization and hides the other draft actions', async () => {
  setup({ documents: [draft, { ...draft, id: 'doc-2' }] });
  render(<EventDocuments {...props} />);
  const editButtons = await screen.findAllByRole('button', {
    name: 'Angebot Entwurf bearbeiten',
  });
  fireEvent.click(editButtons[0]!);
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv, noch nicht gespeichert' },
  });
  expect(
    screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
  ).toHaveProperty('disabled', true);
  expect(screen.queryByRole('region', { name: 'Angebote' })).toBeNull();
});

test('a conflict preserves the input and a failed explicit reload never replaces it', async () => {
  let failGet = false;
  const { calls } = setup({
    put: () => Response.json({ error: 'conflict' }, { status: 409 }),
    detailGet: () =>
      failGet ? new Response(null, { status: 503 }) : Response.json(detail()),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  const subject = await screen.findByLabelText('Betreff');
  fireEvent.change(subject, {
    target: { value: 'Eigener Text bleibt erhalten' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect(await screen.findByText(/zwischenzeitlich geändert/)).toBeTruthy();
  expect(fieldValue('Betreff')).toBe('Eigener Text bleibt erhalten');

  failGet = true;
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf neu laden' }));
  expect(
    await screen.findByText(/Entwurf konnte nicht geladen werden/),
  ).toBeTruthy();
  expect(fieldValue('Betreff')).toBe('Eigener Text bleibt erhalten');
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot' },
  });
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
    ).toHaveProperty('disabled', true),
  );
  expect(screen.queryByRole('link', { name: 'Vorschau öffnen' })).toBeNull();
});

test('an uncertain save result offers reload and prevents blind resubmission', async () => {
  let loseReply = true;
  const { calls } = setup({
    put: async () => {
      if (loseReply) {
        loseReply = false;
        throw new Error('connection lost');
      }
      return Response.json(detail());
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv, Antwort verloren' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect(await screen.findByText(/Speicherstatus ist unklar/)).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Änderungen speichern' }),
  ).toHaveProperty('disabled', true);
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot' },
  });
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
    ).toHaveProperty('disabled', true),
  );
  expect(screen.queryByRole('link', { name: 'Vorschau öffnen' })).toBeNull();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf neu laden' }));
  await screen.findByLabelText('Betreff');
  expect(fieldValue('Betreff')).toBe('Fiktives Angebot');
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
});

test('catalog information belongs to the position through saving, reloading and removal', async () => {
  const { calls } = setup({
    products: [
      {
        ...catalogProducts[0]!,
        description: 'Fiktiver Text\nmit zweiter Zeile',
      },
    ],
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  const picker = await screen.findByRole('dialog', {
    name: 'Produkt auswählen',
  });
  fireEvent.click(productOption(picker, /Fiktives Nettoprodukt/));
  addChosen(picker);
  const position = await screen.findByRole('group', { name: 'Position 2' });
  const info = within(position).getByLabelText('Infotext (optional)');
  expect(info).toHaveProperty('value', 'Fiktiver Text\nmit zweiter Zeile');
  expect(screen.queryByRole('group', { name: 'Infotext' })).toBeNull();
  fireEvent.change(info, {
    target: { value: 'Bearbeiteter Text\nZweite Zeile' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const body = calls.find((call) => call.method === 'PUT')?.body as {
    lines: Array<Record<string, unknown>>;
  };
  expect(body.lines).toHaveLength(2);
  expect(body.lines[0]).not.toHaveProperty('infoText');
  expect(body.lines[1]).toMatchObject({
    productId: 'product-net',
    infoText: 'Bearbeiteter Text\nZweite Zeile',
  });

  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const reloadedPosition = await screen.findByRole('group', {
    name: 'Position 2',
  });
  expect(
    within(reloadedPosition).getByLabelText('Infotext (optional)'),
  ).toHaveProperty('value', 'Bearbeiteter Text\nZweite Zeile');
  fireEvent.change(
    within(reloadedPosition).getByLabelText('Infotext (optional)'),
    {
      target: { value: '' },
    },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const cleared = calls.filter((call) => call.method === 'PUT').at(-1)
    ?.body as typeof body;
  expect(cleared.lines[1]).not.toHaveProperty('infoText');

  fireEvent.change(
    within(reloadedPosition).getByLabelText('Infotext (optional)'),
    {
      target: { value: 'Fiktiver Text zum Entfernen' },
    },
  );
  removePosition('Position 2');
  expect(screen.queryByRole('group', { name: 'Position 2' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const removed = calls.filter((call) => call.method === 'PUT').at(-1)
    ?.body as typeof body;
  expect(removed.lines).toHaveLength(1);
  expect(removed.lines[0]).not.toHaveProperty('infoText');
});

test('invalid catalog information does not add a partial product', async () => {
  setup({
    products: [{ ...catalogProducts[0]!, description: 'x'.repeat(4001) }],
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  fireEvent.click(screen.getByRole('button', { name: 'Produkt hinzufügen' }));
  const picker = await screen.findByRole('dialog', {
    name: 'Produkt auswählen',
  });
  fireEvent.click(productOption(picker, /Fiktives Nettoprodukt/));
  addChosen(picker);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Der Infotext eines Produkts ist zu lang',
  );
  expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(1);
  expect(
    screen.getByRole('dialog', { name: 'Produkt auswählen' }),
  ).toBeTruthy();
});

// EDITOR-LAYOUT-01: the form is read as named groups instead of one dense
// grid, so every label keeps its room and a narrow editor can stack the fields.
test('the editor names its field groups with legends and keeps the sum apart', async () => {
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const head = screen.getByRole('group', { name: 'Kopfdaten und Einleitung' });
  for (const label of ['Betreff', 'Einleitung', 'Gültigkeit in Tagen'])
    expect(within(head).getByLabelText(label)).toBeTruthy();
  const positions = screen.getByRole('region', { name: 'Positionen' });
  expect(
    within(positions).getByRole('group', { name: 'Position 1' }),
  ).toBeTruthy();
  // The document discount and the stored sum are their own groups, not part of
  // the position list.
  expect(
    within(positions).queryByRole('group', { name: 'Gesamtrabatt' }),
  ).toBeNull();
  const totalDiscount = screen.getByRole('group', { name: 'Gesamtrabatt' });
  expect(
    within(totalDiscount).getByLabelText('Art des Gesamtrabatts'),
  ).toBeTruthy();
  const summary = screen.getByRole('group', { name: 'Summen und Hinweise' });
  expect(
    within(summary).getByText(/Gespeicherter Gesamtbetrag: 249,00/),
  ).toBeTruthy();
  // Net and tax stand above the gross total, like Bookitup's totals box.
  // UI-BKP-06: the three lines form one totals box.
  const lines = Array.from(
    summary.querySelectorAll('.offer-draft-totals > p'),
  ).map((line) => line.textContent);
  expect(lines[0]).toMatch(/^Netto: [\d.,]+ €$/);
  expect(lines[1]).toMatch(/^Umsatzsteuer: [\d.,]+ €$/);
  expect(lines[2]).toMatch(/^Gespeicherter Gesamtbetrag: 249,00 €$/);
  // The closing text stays a labelled field of its own.
  expect(screen.getByLabelText('Schlusstext')).toHaveProperty(
    'value',
    'Viele Grüße',
  );
});

// DOC-LIVE-TOTALS-01: a change shows its sums before saving; the server
// computes them, the browser only shows them.
test('changed prices and discounts show their sums before saving', async () => {
  const requests: Record<string, unknown>[] = [];
  let answer = () =>
    Response.json({
      netMinor: 41849,
      taxMinor: 7951,
      grossMinor: 49800,
      discountMinor: null,
      payableMinor: null,
    });
  const { calls } = setup({
    totals: (body) => {
      requests.push(body);
      return answer();
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const summary = await screen.findByRole('group', {
    name: 'Summen und Hinweise',
  });
  expect(requests).toHaveLength(0);
  const price = screen.getAllByLabelText(
    'Einzelpreis (Brutto) in Euro',
  )[0] as HTMLInputElement;
  // Typing waits for a pause: three keystrokes ask once.
  for (const value of ['4', '49', '498.00'])
    fireEvent.change(price, { target: { value } });
  expect(
    await within(summary).findByText('Gesamtbetrag: 498,00 €'),
  ).toBeTruthy();
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    lines: [expect.objectContaining({ unitPriceMinor: 49800 })],
    totalDiscountKind: null,
    totalDiscountValue: null,
  });
  expect(within(summary).getByText('Netto: 418,49 €')).toBeTruthy();
  const hint = () => summary.querySelector('.offer-draft-live-hint')!;
  expect(hint().textContent).toMatch(/ungespeicherten Eingaben/);
  // A document discount shows the payable amount as well.
  answer = () =>
    Response.json({
      netMinor: 41849,
      taxMinor: 7951,
      grossMinor: 49800,
      discountMinor: 4980,
      payableMinor: 44820,
    });
  fireEvent.change(screen.getByLabelText('Art des Gesamtrabatts'), {
    target: { value: 'percent' },
  });
  fireEvent.change(screen.getByLabelText('Gesamtrabatt in Prozent'), {
    target: { value: '10' },
  });
  expect(
    await within(summary).findByText('Zu zahlender Betrag: 448,20 €'),
  ).toBeTruthy();
  expect(within(summary).getByText('Gesamtrabatt: −49,80 €')).toBeTruthy();
  expect(requests.at(-1)).toMatchObject({
    totalDiscountKind: 'percent',
    totalDiscountValue: 1000,
  });
  // An unreadable input asks nothing and falls back to the saved sums.
  const before = requests.length;
  fireEvent.change(price, { target: { value: 'abc' } });
  expect(
    await within(summary).findByText(/Gespeicherter Gesamtbetrag: 249,00/),
  ).toBeTruthy();
  expect(hint().textContent).toMatch(/sobald alle Eingaben gültig sind/);
  // A refused or failed answer keeps the saved sums as well.
  answer = () => Response.json({ error: 'invalid_line' }, { status: 400 });
  fireEvent.change(price, { target: { value: '1.00' } });
  await waitFor(() => expect(requests.length).toBe(before + 1));
  expect(within(summary).getByText(/Gespeicherter Gesamtbetrag/)).toBeTruthy();
  await waitFor(() =>
    expect(hint().textContent).toMatch(/ließen sich nicht berechnen/),
  );
  // So does a lost connection.
  answer = () => {
    throw new TypeError('offline');
  };
  fireEvent.change(price, { target: { value: '2.00' } });
  await waitFor(() => expect(requests.length).toBe(before + 2));
  expect(
    await within(summary).findByText(/ließen sich nicht berechnen/),
  ).toBeTruthy();
  expect(calls.some((call) => call.method === 'PUT')).toBe(false);
});

// DOC-PRODUCT-01.4 / EDITOR-LAYOUT-01: one discount per position. The mode
// decides which of the two stored values reaches the core; the mode select
// sits beside the one number field instead of a second, disabled field.
test('a position keeps one discount field whose mode never converts either value', async () => {
  const { calls } = setup({
    initial: {
      ...detail(),
      lines: [{ ...line, discountBasisPoints: 1000 }],
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const position = await screen.findByRole('group', { name: 'Position 1' });
  const mode = within(position).getByLabelText('Rabattart');
  const percent = within(position).getByLabelText('Rabatt in Prozent');
  expect(mode).toHaveProperty('value', 'percent');
  expect(percent).toHaveProperty('value', '10.00');
  // Exactly one number field: no second, permanently disabled euro field.
  expect(within(position).getAllByLabelText(/^Rabatt in /)).toHaveLength(1);
  expect(within(position).queryByLabelText('Rabatt in Euro')).toBeNull();

  fireEvent.change(percent, { target: { value: '12,50' } });
  fireEvent.change(mode, { target: { value: 'amount' } });
  // The surviving field renames itself to the unit it now holds.
  expect(within(position).queryByLabelText('Rabatt in Prozent')).toBeNull();
  expect(within(position).getAllByLabelText(/^Rabatt in /)).toHaveLength(1);
  const amount = within(position).getByLabelText('Rabatt in Euro');
  // Neither side is derived from the other: no conversion, no reset.
  expect(amount).toHaveProperty('value', '0.00');

  fireEvent.change(amount, { target: { value: '7,25' } });
  fireEvent.change(mode, { target: { value: 'percent' } });
  // The percentage typed before the euro phase was kept, not dropped.
  expect(within(position).getByLabelText('Rabatt in Prozent')).toHaveProperty(
    'value',
    '12,50',
  );
  fireEvent.change(mode, { target: { value: 'amount' } });
  expect(within(position).getByLabelText('Rabatt in Euro')).toHaveProperty(
    'value',
    '7,25',
  );

  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    lines: [{ discountBasisPoints: 1250, discountAmountMinor: 725 }],
  });
});

test('a stored fixed discount loads in euro mode while a percentage position sends a null amount', async () => {
  const amountLine = {
    ...line,
    discountBasisPoints: 1000,
    discountAmountMinor: 2500,
  };
  const percentLine = {
    ...line,
    id: 'line-2',
    position: 1,
    description: 'Fiktive Prozentposition',
    discountBasisPoints: 500,
  };
  const { calls } = setup({
    initial: { ...detail(), lines: [amountLine, percentLine] },
  });
  const view = render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const fixed = screen.getByRole('group', { name: 'Position 1' });
  const percentage = screen.getByRole('group', { name: 'Position 2' });
  expect(within(fixed).getByLabelText('Rabattart')).toHaveProperty(
    'value',
    'amount',
  );
  expect(within(fixed).getByLabelText('Rabatt in Euro')).toHaveProperty(
    'value',
    '25.00',
  );
  // The stored percentage survives beside the amount it no longer drives and
  // appears again as soon as its own mode is chosen.
  expect(within(fixed).queryByLabelText('Rabatt in Prozent')).toBeNull();
  fireEvent.change(within(fixed).getByLabelText('Rabattart'), {
    target: { value: 'percent' },
  });
  expect(within(fixed).getByLabelText('Rabatt in Prozent')).toHaveProperty(
    'value',
    '10.00',
  );
  fireEvent.change(within(fixed).getByLabelText('Rabattart'), {
    target: { value: 'amount' },
  });
  expect(within(fixed).getByLabelText('Rabatt in Euro')).toHaveProperty(
    'value',
    '25.00',
  );
  expect(within(percentage).getByLabelText('Rabattart')).toHaveProperty(
    'value',
    'percent',
  );
  expect(within(percentage).queryByLabelText('Rabatt in Euro')).toBeNull();

  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot mit Festbetrag' },
  });
  fireEvent.change(within(percentage).getByLabelText('Rabatt in Prozent'), {
    target: { value: '0' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const saved = calls.find((call) => call.method === 'PUT')?.body as {
    lines: Array<Record<string, unknown>>;
  };
  expect(saved.lines[0]).toMatchObject({
    discountBasisPoints: 1000,
    discountAmountMinor: 2500,
  });
  // A percentage mode always names null, so a zero rate never prints "Rabatt
  // 0,00 €".
  expect(saved.lines[1]).toMatchObject({
    discountBasisPoints: 0,
    discountAmountMinor: null,
  });
  expect(Object.keys(saved.lines[1]!)).toContain('discountAmountMinor');

  view.unmount();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const reloaded = await screen.findByRole('group', { name: 'Position 1' });
  expect(within(reloaded).getByLabelText('Rabattart')).toHaveProperty(
    'value',
    'amount',
  );
  expect(within(reloaded).getByLabelText('Rabatt in Euro')).toHaveProperty(
    'value',
    '25.00',
  );
  expect(
    within(
      await screen.findByRole('group', { name: 'Position 2' }),
    ).getByLabelText('Rabattart'),
  ).toHaveProperty('value', 'percent');
});

test('a fixed discount above the line sum stays a visible server refusal', async () => {
  const { calls } = setup({
    put: () => Response.json({ error: 'invalid_line' }, { status: 400 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const position = await screen.findByRole('group', { name: 'Position 1' });
  fireEvent.change(within(position).getByLabelText('Rabattart'), {
    target: { value: 'amount' },
  });
  fireEvent.change(within(position).getByLabelText('Rabatt in Euro'), {
    target: { value: '249,01' },
  });
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot mit zu hohem Rabatt' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Rabattbetrag',
  );
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
  expect(within(position).getByLabelText('Rabatt in Euro')).toHaveProperty(
    'value',
    '249,01',
  );
});

// DOC-PRODUCT-01.5: one discount for the whole document. The group names the
// deliberate "no discount" state, keeps the two values apart and never computes
// a second total in the browser.
test('a draft without a total discount offers the deliberate "Kein" state and sends nulls', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const group = screen.getByRole('group', { name: 'Gesamtrabatt' });
  const kind = within(group).getByLabelText('Art des Gesamtrabatts');
  expect(kind).toHaveProperty('value', '');
  expect(
    within(kind).getByRole('option', { name: 'Kein Gesamtrabatt' }),
  ).toBeTruthy();
  expect(within(group).queryByLabelText('Gesamtrabatt in Prozent')).toBeNull();
  expect(within(group).queryByLabelText('Gesamtrabatt in Euro')).toBeNull();
  expect(
    within(group).getByText(
      'Der Gesamtrabatt mindert den Zahlbetrag und wird anteilig auf die Steuersätze verteilt; das PDF zeigt Netto und Umsatzsteuer nach Rabatt.',
    ),
  ).toBeTruthy();
  expect(screen.getByText(/Gespeicherter Gesamtbetrag: 249,00/)).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot ohne Gesamtrabatt' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    totalDiscountKind: null,
    totalDiscountValue: null,
    totalDiscountNote: null,
  });
});

test('a percent total discount sends basis points and its note, euro sends the exact minor amount', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const group = screen.getByRole('group', { name: 'Gesamtrabatt' });
  fireEvent.change(within(group).getByLabelText('Art des Gesamtrabatts'), {
    target: { value: 'percent' },
  });
  const percent = within(group).getByLabelText('Gesamtrabatt in Prozent');
  // The percentage field carries basis points as percent, like a position.
  expect(percent).toHaveProperty('value', '0.00');
  expect(within(group).queryByLabelText('Gesamtrabatt in Euro')).toBeNull();
  fireEvent.change(percent, { target: { value: '12,50' } });
  fireEvent.change(
    within(group).getByLabelText('Anmerkung zum Gesamtrabatt (optional)'),
    { target: { value: 'Fiktive Aktion\nzweite Zeile' } },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    totalDiscountKind: 'percent',
    totalDiscountValue: 1250,
    totalDiscountNote: 'Fiktive Aktion\nzweite Zeile',
  });

  fireEvent.change(within(group).getByLabelText('Art des Gesamtrabatts'), {
    target: { value: 'amount' },
  });
  expect(within(group).queryByLabelText('Gesamtrabatt in Prozent')).toBeNull();
  const amount = within(group).getByLabelText(/^Gesamtrabatt in Euro/);
  // Euro mode never reinterprets the percentage as an amount.
  expect(amount).toHaveProperty('value', '0.00');
  fireEvent.change(amount, { target: { value: '25' } });
  // A blank note clears it instead of sending an empty string.
  fireEvent.change(
    within(group).getByLabelText('Anmerkung zum Gesamtrabatt (optional)'),
    { target: { value: '   ' } },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(2),
  );
  expect(calls.filter((call) => call.method === 'PUT')[1]?.body).toMatchObject({
    totalDiscountKind: 'amount',
    totalDiscountValue: 2500,
    totalDiscountNote: null,
  });
});

// DOC-DISCOUNT-NET-01: on net prices the euro discount is a net amount - named
// so at the field, sent as `net_amount` and summed like the PDF.
test('a euro discount on net prices is sent and shown as a net amount', async () => {
  const { calls } = setup({
    initial: {
      ...detail(content, 1, {
        totalDiscountKind: 'net_amount',
        totalDiscountValue: 5000,
      }),
      netMinor: 40000,
      taxMinor: 7600,
      grossMinor: 47600,
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const summary = screen.getByRole('group', { name: 'Summen und Hinweise' });
  expect(
    within(summary).getByText('Gesamtrabatt netto: −50,00 €'),
  ).toBeTruthy();
  expect(
    within(summary).getByText('Zu zahlender Betrag: 416,50 €'),
  ).toBeTruthy();
  const group = screen.getByRole('group', { name: 'Gesamtrabatt' });
  expect(within(group).getByLabelText('Art des Gesamtrabatts')).toHaveProperty(
    'value',
    'amount',
  );
  // The fixture line is gross, so the amount reads and travels as gross.
  expect(
    within(group).getByLabelText('Gesamtrabatt in Euro (brutto)'),
  ).toHaveProperty('value', '50.00');
  fireEvent.click(screen.getByRole('radio', { name: 'Netto' }));
  const amount = within(group).getByLabelText('Gesamtrabatt in Euro (netto)');
  fireEvent.change(amount, { target: { value: '60' } });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
      totalDiscountKind: 'net_amount',
      totalDiscountValue: 6000,
    }),
  );
});

// EDITOR-LAYOUT-01: the kind and its one number field form a single block; a
// kind switch keeps both typed values instead of resetting the other one.
test('the total discount keeps its percentage and its amount across kind switches', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const group = screen.getByRole('group', { name: 'Gesamtrabatt' });
  const kind = within(group).getByLabelText('Art des Gesamtrabatts');
  fireEvent.change(kind, { target: { value: 'percent' } });
  fireEvent.change(within(group).getByLabelText('Gesamtrabatt in Prozent'), {
    target: { value: '12,50' },
  });
  fireEvent.change(kind, { target: { value: 'amount' } });
  fireEvent.change(within(group).getByLabelText(/^Gesamtrabatt in Euro/), {
    target: { value: '25' },
  });
  // One number field at a time, named by the kind beside it.
  expect(within(group).queryByLabelText('Gesamtrabatt in Prozent')).toBeNull();
  fireEvent.change(kind, { target: { value: 'percent' } });
  expect(
    within(group).getByLabelText('Gesamtrabatt in Prozent'),
  ).toHaveProperty('value', '12,50');
  expect(within(group).queryByLabelText('Gesamtrabatt in Euro')).toBeNull();
  fireEvent.change(kind, { target: { value: 'amount' } });
  expect(within(group).getByLabelText(/^Gesamtrabatt in Euro/)).toHaveProperty(
    'value',
    '25',
  );

  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot mit Gesamtrabattart' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    totalDiscountKind: 'amount',
    totalDiscountValue: 2500,
  });
});

test('a stored total discount loads into the controls and "Kein Gesamtrabatt" clears all three', async () => {
  const initial = detail(content, 1, {
    totalDiscountKind: 'amount',
    totalDiscountValue: 2500,
    totalDiscountNote: 'Fiktiver Hinweis',
  });
  const { calls } = setup({ initial });
  const view = render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const group = screen.getByRole('group', { name: 'Gesamtrabatt' });
  expect(within(group).getByLabelText('Art des Gesamtrabatts')).toHaveProperty(
    'value',
    'amount',
  );
  expect(within(group).getByLabelText(/^Gesamtrabatt in Euro/)).toHaveProperty(
    'value',
    '25.00',
  );
  expect(
    within(group).getByLabelText('Anmerkung zum Gesamtrabatt (optional)'),
  ).toHaveProperty('value', 'Fiktiver Hinweis');
  // The discount lowers only the payable amount; the stored position sums stay.
  expect(screen.getByText(/Gespeicherter Gesamtbetrag: 249,00/)).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot mit Gesamtrabatt' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    totalDiscountKind: 'amount',
    totalDiscountValue: 2500,
    totalDiscountNote: 'Fiktiver Hinweis',
  });

  fireEvent.change(within(group).getByLabelText('Art des Gesamtrabatts'), {
    target: { value: '' },
  });
  expect(within(group).queryByLabelText('Gesamtrabatt in Euro')).toBeNull();
  expect(
    within(group).queryByLabelText('Anmerkung zum Gesamtrabatt (optional)'),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(2),
  );
  expect(calls.filter((call) => call.method === 'PUT')[1]?.body).toMatchObject({
    totalDiscountKind: null,
    totalDiscountValue: null,
    totalDiscountNote: null,
  });

  // Switching back never revives what "Kein Gesamtrabatt" dropped.
  fireEvent.change(within(group).getByLabelText('Art des Gesamtrabatts'), {
    target: { value: 'percent' },
  });
  expect(
    within(group).getByLabelText('Gesamtrabatt in Prozent'),
  ).toHaveProperty('value', '0.00');
  expect(
    within(group).getByLabelText('Anmerkung zum Gesamtrabatt (optional)'),
  ).toHaveProperty('value', '');

  view.unmount();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  expect(
    within(screen.getByRole('group', { name: 'Gesamtrabatt' })).getByLabelText(
      'Art des Gesamtrabatts',
    ),
  ).toHaveProperty('value', '');
});

test('a rejected total discount stays a visible hint error without losing the input', async () => {
  const { calls } = setup({
    put: () => Response.json({ error: 'invalid_content' }, { status: 400 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const group = screen.getByRole('group', { name: 'Gesamtrabatt' });
  fireEvent.change(within(group).getByLabelText('Art des Gesamtrabatts'), {
    target: { value: 'amount' },
  });
  fireEvent.change(within(group).getByLabelText(/^Gesamtrabatt in Euro/), {
    target: { value: '249,01' },
  });
  fireEvent.change(
    within(group).getByLabelText('Anmerkung zum Gesamtrabatt (optional)'),
    { target: { value: 'Fiktiver zu hoher Abzug' } },
  );
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot mit zu hohem Gesamtrabatt' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Gesamtrabatt',
  );
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
  expect(within(group).getByLabelText(/^Gesamtrabatt in Euro/)).toHaveProperty(
    'value',
    '249,01',
  );
  expect(
    within(group).getByLabelText('Anmerkung zum Gesamtrabatt (optional)'),
  ).toHaveProperty('value', 'Fiktiver zu hoher Abzug');
  expect(
    within(group)
      .getByLabelText(/^Gesamtrabatt in Euro/)
      .getAttribute('aria-invalid'),
  ).toBe('true');
});

test('a total discount percentage above 100 % blocks the save before any request', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const group = screen.getByRole('group', { name: 'Gesamtrabatt' });
  fireEvent.change(within(group).getByLabelText('Art des Gesamtrabatts'), {
    target: { value: 'percent' },
  });
  const percent = within(group).getByLabelText('Gesamtrabatt in Prozent');
  fireEvent.change(percent, { target: { value: '100,01' } });
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktives Angebot mit zu hohem Prozentsatz' },
  });
  expect(percent.getAttribute('aria-invalid')).toBe('true');
  const save = screen.getByRole('button', { name: 'Änderungen speichern' });
  expect(save).toHaveProperty('disabled', true);
  fireEvent.click(save);
  expect(calls.some((call) => call.method === 'PUT')).toBe(false);

  fireEvent.change(percent, { target: { value: '100' } });
  expect(save).toHaveProperty('disabled', false);
});

// DOC-PRODUCT-01.6: a position can become a product master record from the
// row. The draft itself is never saved, remounted or remitted by that action.
test('a position becomes a product with its exact values while the draft stays untouched', async () => {
  const withInformation = {
    ...line,
    infoText: 'Fiktiver Infotext zur Position',
  };
  const { calls } = setup({
    initial: { ...detail(), lines: [withInformation] },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await screen.findByLabelText('Betreff');
  const first = screen.getByRole('group', { name: 'Position 1' });
  // EDITOR-VISUAL-02: the product action is one entry of the row menu.
  rowAction(first, 'Position 1 als Produkt speichern');

  await screen.findByText('Als Produkt gespeichert: Fiktives Fotobox-Paket.');
  expect(calls.filter((call) => call.url === '/api/v1/products')).toEqual([
    {
      url: '/api/v1/products',
      method: 'POST',
      body: {
        name: 'Fiktives Fotobox-Paket',
        description: 'Fiktiver Infotext zur Position',
        unit: 'Pauschale',
        priceMinor: 24900,
        priceBasis: 'gross',
        taxBasisPoints: 1900,
        state: 'active',
        position: 0,
      },
    },
  ]);
  expect(within(first).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktives Fotobox-Paket',
  );
  expect(within(first).getByLabelText('Menge')).toHaveProperty('value', '1');
  expect(within(first).getByLabelText('Infotext (optional)')).toHaveProperty(
    'value',
    'Fiktiver Infotext zur Position',
  );
  expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  expect(screen.getByRole('link', { name: 'Vorschau öffnen' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Änderungen speichern' }),
  ).toHaveProperty('disabled', true);
  expect(hasUnsavedChanges()).toBe(false);
});

// EDITOR-VISUAL-02: the product entry of the row menu keeps the protection of
// the former icon. A fast double activation is one gesture: the second click
// lands on the same running attempt and sends no second request.
test('a fast double activation of the product entry sends one request', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  const menu = openRowActions(first);
  const entry = within(menu).getByRole('button', {
    name: 'Position 1 als Produkt speichern',
  });
  fireEvent.click(entry);
  fireEvent.click(entry);
  await within(first).findByText(
    'Als Produkt gespeichert: Fiktives Fotobox-Paket.',
  );
  expect(
    calls.filter(
      (call) => call.url === '/api/v1/products' && call.method === 'POST',
    ),
  ).toHaveLength(1);
  // The menu closed with the gesture; the status line stays readable in the row.
  expect(menu.hidden).toBe(true);
  expect(within(first).getByRole('status').textContent).toBe(
    'Als Produkt gespeichert: Fiktives Fotobox-Paket.',
  );
});

test('an unclear product answer requires the stock check before another attempt', async () => {
  let posts = 0;
  const created = {
    id: 'created-product',
    version: 1,
    name: 'Fiktives Fotobox-Paket',
    description: '',
    unit: 'Pauschale',
    priceMinor: 24900,
    priceBasis: 'gross',
    taxBasisPoints: 1900,
    state: 'active',
    position: 0,
  };
  setup({
    productPost: () => {
      posts += 1;
      return Promise.reject(new Error('network'));
    },
    productsGet: () => Response.json([created]),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  // EDITOR-VISUAL-02: the product action is one entry of the row menu. Its
  // status line stays in the row, outside the closed menu.
  rowAction(first, 'Position 1 als Produkt speichern');
  expect(await within(first).findByRole('alert')).toHaveProperty(
    'textContent',
    'Ausgang unklar. Das Produkt kann angelegt worden sein. Prüfen Sie den Bestand, bevor Sie erneut anlegen.',
  );
  const menu = openRowActions(first);
  expect(
    within(menu).getByRole('button', {
      name: 'Position 1 als Produkt speichern',
    }),
  ).toHaveProperty('disabled', true);
  expect(posts).toBe(1);

  fireEvent.click(
    within(first).getByRole('button', { name: 'Bestand prüfen' }),
  );
  expect(
    (await within(first).findByText(/Bereits vorhanden/)).textContent,
  ).toContain('Fiktives Fotobox-Paket');
  expect(posts).toBe(1);
  expect(within(first).getByLabelText('Beschreibung')).toHaveProperty(
    'value',
    'Fiktives Fotobox-Paket',
  );
});

// EDITOR-VISUAL-02 (Bookitup parity, B37 deviation 1): the four row actions of a
// position are ONE menu at the end of its header. The toggle is the only visible
// row action; the entries carry the ticket's wording, keep their names and the
// former behaviour: a chosen entry closes the menu and returns the focus to the
// toggle, removal still asks first and the product status stays in the row.
test('the position header carries one action menu with four named entries', async () => {
  const second = {
    ...line,
    id: 'line-2',
    position: 1,
    description: 'Fiktiver Aufbau',
  };
  setup({ initial: { ...detail(), lines: [line, second] } });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });

  // Exactly one toggle per position, named after its row: no visible icon stands
  // beside it any more.
  const toggles = within(first).getAllByRole('button', {
    name: /^Aktionen für Position \d+$/,
  });
  expect(toggles).toHaveLength(1);
  const toggle = toggles[0]!;
  expect(toggle.getAttribute('aria-label')).toBe('Aktionen für Position 1');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(toggle.getAttribute('class')).toContain('tier-quiet-icon');
  expect(toggle.textContent).toBe('');
  const menuId = toggle.getAttribute('aria-controls')!;
  expect(menuId).toBeTruthy();

  // The group starts closed and hidden; it is not an extra stop in the tab ring.
  const menu = first.querySelector<HTMLElement>(`[id="${menuId}"]`)!;
  expect(menu.getAttribute('role')).toBe('group');
  expect(menu.hidden).toBe(true);

  // Opening shows the four entries in the ticket's order with visible labels.
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(menu.hidden).toBe(false);
  const entries = within(menu).getAllByRole('button') as HTMLButtonElement[];
  expect(entries.map((entry) => entry.getAttribute('aria-label'))).toEqual([
    'Position 1 nach oben schieben',
    'Position 1 nach unten schieben',
    'Position 1 als Produkt speichern',
    'Position 1: Position entfernen',
  ]);
  expect(entries.map((entry) => entry.textContent)).toEqual([
    'Nach oben schieben',
    'Nach unten schieben',
    'Als Produkt speichern',
    'Position entfernen',
  ]);
  // The row is named in every accessible name, and the visible text is part of
  // it (axe rule label-content-name-mismatch).
  for (const entry of entries) {
    const name = entry.getAttribute('aria-label')!;
    expect(name.startsWith('Position 1')).toBe(true);
    expect(
      name.toLowerCase().includes(entry.textContent!.toLowerCase().trim()),
    ).toBe(true);
  }
  // At the top the upward entry names the boundary but keeps its name.
  expect(entries[0]!.getAttribute('aria-disabled')).toBe('true');
  expect(entries[1]!.getAttribute('aria-disabled')).toBe('false');

  // The menu sits in the row header before the first field; the toggle is the
  // tab stop in front of the fields. No basis switch is left in the row.
  const header = first.querySelector('.offer-draft-position-head')!;
  expect(header.contains(menu)).toBe(true);
  expect(within(first).queryByRole('radiogroup')).toBeNull();
  expect(
    toggle.compareDocumentPosition(
      within(first).getByLabelText('Beschreibung'),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();

  // Escape from the open menu closes it and returns the focus to the toggle.
  expect(menu.hidden).toBe(false);
  fireEvent.keyDown(menu, { key: 'Escape' });
  expect(menu.hidden).toBe(true);
  expect(document.activeElement).toBe(toggles[0]!);

  // Removal is still one deliberate two-step action: cancelling keeps the row
  // and returns the focus to the same row toggle.
  rowAction(first, 'Position 1: Position entfernen');
  const dialog = screen.getByRole('dialog', { name: 'Position 1 entfernen?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getAllByLabelText('Beschreibung')).toHaveLength(2);
  expect(document.activeElement).toBe(toggles[0]!);

  // The product entry keeps its status line in the row, outside the menu.
  rowAction(first, 'Position 1 als Produkt speichern');
  expect(
    await within(first).findByText(
      'Als Produkt gespeichert: Fiktives Fotobox-Paket.',
    ),
  ).toBeTruthy();
  expect(menu.hidden).toBe(true);

  // A chosen entry closes the menu and returns the focus to the toggle. The
  // downward move renumbers the row, so it runs last.
  rowAction(first, 'Position 1 nach unten schieben');
  expect(menu.hidden).toBe(true);
  expect(toggles[0]!.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(toggles[0]!);
  expect(toggles[0]!.getAttribute('aria-label')).toBe(
    'Aktionen für Position 2',
  );
});

// EDITOR-VISUAL-01 (Bookitup parity, B37 deviation 2): the price basis is one
// compact Brutto/Netto switch on top of the row, between the title and the row
// actions. Switching renames the price field only; the storage model and every
// typed or saved value stay exactly as they were.
// UI-BKP-11: like Bookitup one Brutto/Netto switch for the whole document,
// in the positions bar; new positions follow it.
test('the document has one Brutto/Netto switch that converts every position', async () => {
  const second = {
    ...line,
    id: 'line-2',
    position: 1,
    description: 'Fiktiver Aufbau',
    unitPriceMinor: 1000,
    taxBasisPoints: 700,
    discountBasisPoints: 0,
    discountAmountMinor: 119,
  };
  const { calls } = setup({
    initial: {
      ...detail(),
      lines: [{ ...line, unitPriceMinor: 11900 }, second],
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  const other = screen.getByRole('group', { name: 'Position 2' });
  const basis = documentBasisSwitch();
  // One switch, in the positions bar, none in the rows.
  expect(
    screen
      .getByRole('heading', { name: 'Positionen' })
      .parentElement!.contains(basis),
  ).toBe(true);
  expect(within(first).queryByRole('radiogroup')).toBeNull();
  const radios = within(basis).getAllByRole('radio') as HTMLInputElement[];
  expect(radios.map((radio) => radio.value)).toEqual(['gross', 'net']);
  expect(radios[0]!.checked).toBe(true);

  fireEvent.click(within(basis).getByRole('radio', { name: 'Netto' }));
  expect(basisOf(first)).toBe('net');
  expect(
    within(first).getByLabelText('Einzelpreis (Netto) in Euro'),
  ).toHaveProperty('value', '100.00');
  // 10,00 € gross at 7 % is 9,35 € net; a euro discount converts with it.
  expect(
    within(other).getByLabelText('Einzelpreis (Netto) in Euro'),
  ).toHaveProperty('value', '9.35');
  expect(within(other).getByLabelText('Rabatt in Euro')).toHaveProperty(
    'value',
    '1.11',
  );
  // A new free position starts in the document's basis.
  fireEvent.click(
    screen.getByRole('button', { name: 'Freie Position hinzufügen' }),
  );
  const added = await screen.findByRole('group', { name: 'Position 3' });
  expect(basisOf(added)).toBe('net');

  fireEvent.change(within(added).getByLabelText('Beschreibung'), {
    target: { value: 'Fiktive Zusatzleistung' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  const savedBody = calls.find((call) => call.method === 'PUT')?.body as {
    lines: Array<Record<string, unknown>>;
  };
  expect(savedBody.lines.map((entry) => entry.priceBasis)).toEqual([
    'net',
    'net',
    'net',
  ]);
  expect(savedBody.lines[0]).toMatchObject({ unitPriceMinor: 10000 });
  expect(savedBody.lines[1]).toMatchObject({
    unitPriceMinor: 935,
    discountAmountMinor: 111,
  });
});

// EDITOR-ACTIONS-01 / EDITOR-VISUAL-02: removal asks first. Cancel, Escape and
// the backdrop keep the position, leave the editor open and return the focus to
// the row toggle – the entry itself is hidden once the menu has closed.
test('removing a position asks first and cancelling keeps it', async () => {
  const second = {
    ...line,
    id: 'line-2',
    position: 1,
    description: 'Fiktiver Aufbau',
  };
  setup({ initial: { ...detail(), lines: [line, second] } });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  const toggle = actionsToggle(first);

  rowAction(first, 'Position 1: Position entfernen');
  const dialog = screen.getByRole('dialog', {
    name: 'Position 1 entfernen?',
  });
  // DESIGN-64 (Nr. 29): removing a draft position stays inside the event –
  // the product catalogue is untouched and archives or deletes products
  // there, not here.
  expect(dialog.textContent).toMatch(
    /erst beim Speichern aus dem Dokument entfernt/,
  );
  expect(dialog.textContent).toMatch(/Produktkatalog bleibt unberührt/);
  expect(screen.getAllByLabelText('Beschreibung')).toHaveLength(2);
  expect(document.activeElement).toBe(
    within(dialog).getByRole('button', { name: 'Abbrechen' }),
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getAllByLabelText('Beschreibung')).toHaveLength(2);
  expect(document.activeElement).toBe(toggle);

  rowAction(first, 'Position 1: Position entfernen');
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  // Escape cancelled the question, not the whole editor.
  expect(screen.getByLabelText('Betreff')).toBeTruthy();
  expect(screen.getAllByLabelText('Beschreibung')).toHaveLength(2);
  expect(document.activeElement).toBe(toggle);

  rowAction(first, 'Position 1: Position entfernen');
  // A press on the native backdrop lands on the dialog outside its box.
  fireEvent.mouseDown(screen.getByRole('dialog'), {
    clientX: -10,
    clientY: -10,
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getAllByLabelText('Beschreibung')).toHaveLength(2);
  expect(document.activeElement).toBe(toggle);

  rowAction(first, 'Position 1: Position entfernen');
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Entfernen',
    }),
  );
  expect(screen.getAllByLabelText('Beschreibung')).toHaveLength(1);
});

// EDITOR-MOBILE-02: on a phone a position is one line with its name, quantity
// and price. One tap opens every field of it.
test('a narrow position is one line that opens all of its fields', async () => {
  const { position, fold } = await openCompactDraft();
  expect(fold.getAttribute('aria-expanded')).toBe('false');
  expect(fold.textContent).toMatch(
    /^Position 1.+1 Pauschale · 249,00\s€ · 19\s%\sUSt\.$/,
  );
  const quantity = within(position).getByLabelText<HTMLInputElement>('Menge');
  const body = document.getElementById(fold.getAttribute('aria-controls')!)!;
  expect(body.hidden).toBe(true);
  for (const label of [
    'Beschreibung',
    'Menge',
    'Einheit',
    'Einzelpreis (Brutto) in Euro',
    'Steuer in Prozent',
    'Rabatt in Prozent',
    'Optionale Position',
    'Infotext (optional)',
  ])
    expect(body.contains(within(position).getByLabelText(label))).toBe(true);

  fireEvent.click(fold);
  expect(body.hidden).toBe(false);
  expect(fold.textContent).toBe('Position 1');
  fireEvent.change(quantity, { target: { value: '2' } });
  fireEvent.change(within(position).getByLabelText('Rabatt in Prozent'), {
    target: { value: '10.00' },
  });
  fireEvent.click(within(position).getByLabelText('Optionale Position'));
  fireEvent.click(fold);
  // The same nodes survive the folded state with their typed values.
  expect(body.hidden).toBe(true);
  expect(within(position).getByLabelText('Menge')).toBe(quantity);
  expect(quantity.value).toBe('2');
  expect(fold.textContent!.replaceAll('\u00a0', ' ')).toContain(
    '2 Pauschale · 249,00 € · 19 % USt. · Rabatt 10 % · Optional',
  );
  expect(hasUnsavedChanges()).toBe(true);
});

test('an invalid value keeps the narrow position open while it is corrected', async () => {
  const { position, fold } = await openCompactDraft();
  fireEvent.click(fold);
  const quantity = within(position).getByLabelText('Menge');
  fireEvent.change(quantity, { target: { value: '0' } });
  fireEvent.click(fold);
  expect(fold.getAttribute('aria-expanded')).toBe('true');
  expect(fold.getAttribute('aria-disabled')).toBe('true');
  // Correcting the value never folds the position under the cursor.
  fireEvent.change(quantity, { target: { value: '3' } });
  expect(fold.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(fold);
  expect(fold.getAttribute('aria-expanded')).toBe('false');
});

test('a new narrow position opens and a removal leads to the next line', async () => {
  await openCompactDraft();
  fireEvent.click(
    screen.getByRole('button', { name: 'Freie Position hinzufügen' }),
  );
  const added = await screen.findByRole('group', { name: 'Position 2' });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(added).getByLabelText('Beschreibung'),
    ),
  );
  fireEvent.click(
    within(added).getByRole('button', { name: 'Aktionen für Position 2' }),
  );
  fireEvent.click(
    within(added).getByRole('button', {
      name: 'Position 2: Position entfernen',
    }),
  );
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', {
      name: /^(Löschen|Entfernen)$/,
    }),
  );
  await waitFor(() =>
    expect(document.activeElement?.className).toBe('offer-draft-position-fold'),
  );
});

// EDITOR-MOBILE-02: the sum, the preview and the save share one bar in view.
test('the narrow action bar shows the sum and answers a save', async () => {
  await openCompactDraft();
  const bar = document.querySelector<HTMLElement>('[data-bar]')!;
  expect(bar.textContent).toMatch(/Gesamt[\d.]+,\d\d €/);
  // One place to save: the head offers no second pair of buttons.
  expect(screen.getAllByRole('button', { name: 'Speichern' })).toHaveLength(1);
  expect(
    within(bar).getByRole('link', { name: 'Vorschau öffnen' }),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktiver neuer Betreff' },
  });
  // The old sum is named as the stored one until the new one is known.
  expect(bar.textContent).toContain('Gespeichert');
  expect(
    within(bar).getByRole('button', { name: 'Speichern und Vorschau' })
      .textContent,
  ).toBe('Vorschau');
  fireEvent.click(within(bar).getByRole('button', { name: 'Speichern' }));
  expect(await within(bar).findByText('Änderungen gespeichert.')).toBeTruthy();
  expect(screen.getAllByText('Änderungen gespeichert.')).toHaveLength(1);
});

test('a wide view keeps every field open without a folded line', async () => {
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const position = await screen.findByRole('group', { name: 'Position 1' });
  expect(
    within(position).queryByRole('button', { name: /^Position 1/ }),
  ).toBeNull();
  expect(position.querySelector('[hidden] input')).toBeNull();
  expect(document.querySelector('[data-bar]')).toBeNull();
  expect(
    Array.from(
      position.querySelectorAll('.offer-draft-position-price-fields label'),
    ).map((label) => label.firstChild?.textContent?.trim()),
  ).toEqual([
    'Menge',
    'Einheit',
    'Einzelpreis (Brutto) in Euro',
    'Steuer in Prozent',
    'Rabattart',
    'Rabatt in Prozent',
  ]);
});

// KU-02: the document editor follows the layout's § 19 switch.
function smallBusinessLayout(on: boolean | 'fail') {
  const inner = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) =>
      url === '/api/v1/vat-settings'
        ? on === 'fail'
          ? Response.json({ error: 'unavailable' }, { status: 503 })
          : Response.json({ smallBusiness: on })
        : inner(url, init),
    ),
  );
}

test('under the small business rule the editor hides basis and rate and shows only the total', async () => {
  const untaxed = {
    ...detail(),
    netMinor: 24900,
    taxMinor: 0,
    grossMinor: 24900,
    lines: [{ ...line, taxBasisPoints: 0 }],
  };
  const { calls } = setup({ initial: untaxed });
  smallBusinessLayout(true);
  render(
    <SmallBusinessProvider>
      <EventDocuments {...props} />
    </SmallBusinessProvider>,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  await waitFor(() =>
    expect(within(first).queryByLabelText('Steuer in Prozent')).toBeNull(),
  );
  expect(within(first).getByLabelText('Einzelpreis in Euro')).toBeTruthy();
  expect(
    screen.queryByRole('radiogroup', { name: 'Preise des Dokuments' }),
  ).toBeNull();
  expect(screen.queryByText(/^Umsatzsteuer:/)).toBeNull();
  expect(screen.queryByText(/^Netto:/)).toBeNull();
  expect(screen.getByText(/Gespeicherter Gesamtbetrag/)).toBeTruthy();

  // A new free position starts at 0 % and is saved like that.
  fireEvent.click(
    screen.getByRole('button', { name: 'Freie Position hinzufügen' }),
  );
  const second = await screen.findByRole('group', { name: 'Position 2' });
  expect(within(second).queryByLabelText('Steuer in Prozent')).toBeNull();
  fireEvent.change(within(second).getByLabelText('Beschreibung'), {
    target: { value: 'Fiktiver Zusatz' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    lines: [
      { taxBasisPoints: 0 },
      { description: 'Fiktiver Zusatz', taxBasisPoints: 0 },
    ],
  });
});

test('a taxed position keeps its rate and the full sums visible under the rule', async () => {
  setup();
  smallBusinessLayout(true);
  render(
    <SmallBusinessProvider>
      <EventDocuments {...props} />
    </SmallBusinessProvider>,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  expect(within(first).getByLabelText('Steuer in Prozent')).toBeTruthy();
  expect(
    screen.getByRole('radiogroup', { name: 'Preise des Dokuments' }),
  ).toBeTruthy();
  expect(screen.getByText(/^Umsatzsteuer:/)).toBeTruthy();
});

test('an unreadable layout keeps every tax field visible', async () => {
  setup({
    initial: { ...detail(), lines: [{ ...line, taxBasisPoints: 0 }] },
  });
  smallBusinessLayout('fail');
  render(
    <SmallBusinessProvider>
      <EventDocuments {...props} />
    </SmallBusinessProvider>,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const first = await screen.findByRole('group', { name: 'Position 1' });
  expect(within(first).getByLabelText('Steuer in Prozent')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Freie Position hinzufügen' }),
  );
  const second = await screen.findByRole('group', { name: 'Position 2' });
  expect(
    within(second).getByLabelText<HTMLInputElement>('Steuer in Prozent').value,
  ).toBe('19.00');
});

// VA-02: Bookitup's Lieferschein and Packliste list quantities only.
test('a delivery note edits quantities without price, discount or totals', async () => {
  const note = {
    ...draft,
    kind: 'delivery_note',
    netMinor: 0,
    taxMinor: 0,
    grossMinor: 0,
  };
  setup({
    documents: [note],
    initial: {
      ...detail(),
      ...note,
      lines: [{ ...line, unitPriceMinor: 0, taxBasisPoints: 0 }],
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Lieferschein Entwurf bearbeiten',
    }),
  );
  const position = await screen.findByRole('group', { name: 'Position 1' });
  expect(within(position).getByLabelText('Menge')).toBeTruthy();
  expect(within(position).queryByLabelText(/Einzelpreis/)).toBeNull();
  expect(within(position).queryByLabelText(/Steuer/)).toBeNull();
  expect(within(position).queryByLabelText(/Rabatt/)).toBeNull();
  expect(
    screen.queryByRole('radiogroup', { name: 'Preise des Dokuments' }),
  ).toBeNull();
  expect(screen.queryByRole('group', { name: /Gesamtrabatt/ })).toBeNull();
  expect(screen.queryByRole('group', { name: /Summen/ })).toBeNull();
});

test('changed drafts offer save and preview at both editor actions', async () => {
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiver neuer Betreff' },
  });
  expect(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' }),
  ).toHaveLength(2);
});

function mockPreviewWindow() {
  const popup = {
    opener: {},
    closed: false,
    location: { href: '' },
    close: vi.fn(),
  };
  vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: vi.fn(() => 'blob:fictional-preview'),
      revokeObjectURL: vi.fn(),
    }),
  );
  return popup;
}

test('preview waits for save and verifies the version before opening', async () => {
  const popup = mockPreviewWindow();
  let confirm!: (response: Response) => void;
  const { calls } = setup({
    put: () =>
      new Promise((resolve) => {
        confirm = resolve;
      }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv geändert' },
  });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' })[0]!,
  );
  expect(calls.some((c) => c.url.endsWith('/preview'))).toBe(false);
  confirm(
    Response.json({ ...detail(), subject: 'Fiktiv geändert', version: 2 }),
  );
  await waitFor(() =>
    expect(popup.location.href).toBe('blob:fictional-preview'),
  );
  expect(calls.slice(-2).map((c) => c.url)).toEqual([
    '/api/v1/documents/doc-1/preview',
    '/api/v1/documents/doc-1',
  ]);
});

test('a conflict closes the preview window and preserves the draft', async () => {
  const popup = mockPreviewWindow();
  const { calls } = setup({ put: () => Response.json({}, { status: 409 }) });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv geändert' },
  });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' })[1]!,
  );
  await screen.findByText(/zwischenzeitlich geändert/);
  expect(fieldValue('Betreff')).toBe('Fiktiv geändert');
  expect(popup.close).toHaveBeenCalled();
  expect(calls.some((c) => c.url.endsWith('/preview'))).toBe(false);
});

test('preview failure retries without a second write', async () => {
  const popup = mockPreviewWindow();
  let attempt = 0;
  const { calls } = setup({
    preview: () =>
      ++attempt === 1
        ? new Response(null, { status: 503 })
        : new Response('%PDF-fictional', {
            headers: { 'content-type': 'application/pdf' },
          }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv geändert' },
  });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' })[1]!,
  );
  await screen.findAllByRole('button', { name: 'Vorschau erneut versuchen' });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Vorschau erneut versuchen' })[0]!,
  );
  await waitFor(() =>
    expect(popup.location.href).toBe('blob:fictional-preview'),
  );
  expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
});

test('a changed server version never opens the preview', async () => {
  const popup = mockPreviewWindow();
  let reads = 0;
  setup({
    detailGet: () =>
      Response.json({ ...detail(), version: ++reads === 1 ? 1 : 9 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv geändert' },
  });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' })[0]!,
  );
  await screen.findAllByRole('button', { name: 'Vorschau erneut versuchen' });
  expect(popup.close).toHaveBeenCalled();
  expect(popup.location.href).toBe('');
});

test('blocked popups offer a verified PDF link', async () => {
  mockPreviewWindow();
  vi.spyOn(window, 'open').mockReturnValue(null);
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv geändert' },
  });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' })[0]!,
  );
  expect(
    (
      await screen.findByRole('link', { name: 'PDF-Vorschau öffnen' })
    ).getAttribute('href'),
  ).toBe('blob:fictional-preview');
});

test.each([
  [
    'HTML',
    () =>
      new Response('<script>fictional</script>', {
        headers: { 'content-type': 'text/html' },
      }),
  ],
  [
    'empty PDF',
    () => new Response('', { headers: { 'content-type': 'application/pdf' } }),
  ],
])('rejects %s preview responses', async (_label, preview) => {
  const popup = mockPreviewWindow();
  setup({ preview });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiv geändert' },
  });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' })[0]!,
  );
  await screen.findAllByRole('button', { name: 'Vorschau erneut versuchen' });
  expect(popup.close).toHaveBeenCalled();
  expect(popup.location.href).toBe('');
  expect(screen.queryByRole('link', { name: /Vorschau/ })).toBeNull();
});

test('editing and saving again removes the old fallback preview', async () => {
  mockPreviewWindow();
  vi.spyOn(window, 'open').mockReturnValue(null);
  setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const subject = await screen.findByLabelText('Betreff');
  fireEvent.change(subject, { target: { value: 'Fiktiv geändert' } });
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Speichern und Vorschau' })[0]!,
  );
  await screen.findByRole('link', { name: 'PDF-Vorschau öffnen' });
  fireEvent.change(subject, { target: { value: 'Fiktiv erneut geändert' } });
  expect(
    screen.queryByRole('link', { name: 'PDF-Vorschau öffnen' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(
    screen.queryByRole('link', { name: 'PDF-Vorschau öffnen' }),
  ).toBeNull();
});

test('linked products name the resources a position would reserve', async () => {
  // DESIGN-65 (Nr. 30): each product position shows what it would reserve,
  // an optional position says it stays optional, and a product without a
  // resource link shows no reservation note.
  const { calls } = setup({
    documents: [draft],
    products: [
      {
        ...catalogProducts[0],
        resources: [
          { id: 'res-box', name: 'Fiktive Box' },
          { id: 'res-printer', name: 'Fiktiver Drucker' },
        ],
      },
      catalogProducts[1],
    ],
    initial: {
      ...detail(),
      lines: [
        { ...line, productId: 'product-net', quantity: 2, unit: 'Paket' },
        {
          ...line,
          id: 'line-2',
          position: 1,
          productId: 'product-net',
          optional: true,
        },
        { ...line, id: 'line-3', position: 2, productId: 'product-gross' },
      ],
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  await waitFor(() =>
    expect(
      calls.some(
        (call) => call.url === '/api/v1/products' && call.method === 'GET',
      ),
    ).toBe(true),
  );
  expect(
    await screen.findByText(
      'Reserviert bei: Fiktive Box, Fiktiver Drucker · je 2 Paket',
    ),
  ).toBeTruthy();
  expect(
    screen.getByText(
      'Reserviert bei: Fiktive Box, Fiktiver Drucker · je 1 Pauschale – bleibt optional',
    ),
  ).toBeTruthy();
  // The unlinked product and the info text carry no reservation note.
  expect(screen.getAllByText(/^Reserviert bei: /)).toHaveLength(2);
});

test('the example dialog reports what the saved draft would reserve', async () => {
  // DESIGN-65 (Nr. 30): "Beispiel prüfen" simulates the saved draft without
  // booking and names shortage, optional positions and open decisions.
  const { calls } = setup({
    documents: [draft],
    products: [
      {
        ...catalogProducts[0],
        resources: [{ id: 'res-box', name: 'Fiktive Box' }],
      },
      catalogProducts[1],
    ],
    initial: {
      ...detail(),
      lines: [{ ...line, productId: 'product-net', quantity: 2 }],
    },
    simulation: () =>
      Response.json({
        reason: 'ok',
        period: {
          startsAt: '2031-04-29T22:00:00Z',
          endsAt: '2031-04-30T22:00:00Z',
        },
        rows: [
          {
            resourceId: 'res-box',
            name: 'Fiktive Box',
            needed: 2,
            free: 1,
            missing: 1,
            startsAt: '2031-04-28T22:00:00Z',
            endsAt: '2031-05-01T22:00:00Z',
          },
        ],
        optional: [
          { productId: 'p-2', name: 'Fiktive Extra-Box', quantity: 1 },
        ],
        unlinked: [{ productId: 'p-3', name: 'Fiktives Druckpaket' }],
      }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Beispiel prüfen' }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Beispiel prüfen' });
  expect(dialog.textContent).toContain(
    'Fiktive Box: 2 nötig, 1 frei – 1 fehlt',
  );
  expect(dialog.textContent).toContain(
    'Fiktive Extra-Box (1 ×) bleibt optional',
  );
  expect(dialog.textContent).toContain(
    'Fiktives Druckpaket hat keine verknüpfte Ressource.',
  );
  expect(
    calls.some(
      (call) =>
        call.url === '/api/v1/documents/doc-1/reservation-simulation' &&
        call.method === 'GET',
    ),
  ).toBe(true);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
  expect(screen.queryByRole('dialog', { name: 'Beispiel prüfen' })).toBeNull();
});

test('the example button waits for unsaved changes', async () => {
  // The simulation reads the saved document, so untyped changes disable the
  // button with a visible reason instead of simulating a stale state.
  setup({
    documents: [draft],
    initial: { ...detail(), lines: [{ ...line, productId: 'product-net' }] },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  const button = await screen.findByRole('button', { name: 'Beispiel prüfen' });
  expect(button).toHaveProperty('disabled', false);
  fireEvent.change(screen.getByLabelText('Betreff'), {
    target: { value: 'Fiktiv geändert' },
  });
  expect(button).toHaveProperty('disabled', true);
  expect(button).toHaveProperty('title', 'Änderungen zuerst speichern');
});

test('the example dialog explains a missing event date and an empty draft', async () => {
  setup({
    documents: [draft],
    initial: { ...detail(), lines: [{ ...line, productId: 'product-net' }] },
    simulation: () =>
      Response.json({
        reason: 'event_date_missing',
        period: null,
        rows: [],
        optional: [],
        unlinked: [],
      }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Beispiel prüfen' }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Beispiel prüfen' });
  expect(dialog.textContent).toContain(
    'Dem Event fehlt ein Datum. Ohne Datum reserviert nichts automatisch.',
  );
});

test('a draft without linked positions says it reserves nothing', async () => {
  setup({
    documents: [draft],
    initial: { ...detail(), lines: [{ ...line, productId: 'product-net' }] },
    simulation: () =>
      Response.json({
        reason: 'ok',
        period: {
          startsAt: '2031-04-29T22:00:00Z',
          endsAt: '2031-04-30T22:00:00Z',
        },
        rows: [],
        optional: [],
        unlinked: [],
      }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Beispiel prüfen' }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Beispiel prüfen' });
  expect(dialog.textContent).toContain('Diese Positionen reservieren nichts.');
});

test('a failed example check says so in the dialog', async () => {
  setup({
    documents: [draft],
    initial: { ...detail(), lines: [{ ...line, productId: 'product-net' }] },
    simulation: () => Response.json({ error: 'unavailable' }, { status: 500 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Beispiel prüfen' }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Beispiel prüfen' });
  expect(dialog.textContent).toContain(
    'Die Beispielprüfung ist fehlgeschlagen.',
  );
});
