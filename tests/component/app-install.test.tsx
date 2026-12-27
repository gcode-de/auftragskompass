import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { AppInstallSettings } from '../../apps/admin/src/AppInstallSettings.js';
import { fileName, showFile } from '../../apps/admin/src/file-view.js';
import { Navigation } from '../../apps/admin/src/Navigation.js';
import { Snackbar } from '../../apps/admin/src/Snackbar.js';
import { registerUnsavedChanges } from '../../apps/admin/src/unsaved-changes.js';

const pdf = vi.hoisted(() => ({
  pages: 2,
  broken: false,
  stopped: 0,
}));
vi.mock('../../apps/admin/src/pdf-library.js', () => ({
  PdfWorkerThread: class {
    terminate() {
      pdf.stopped++;
    }
  },
  PDFWorker: { create: () => ({ destroy() {} }) },
  getDocument: () => ({
    promise: pdf.broken
      ? Promise.reject(Error('broken'))
      : Promise.resolve({
          numPages: pdf.pages,
          getPage: async (number: number) => ({
            getViewport: ({ scale }: { scale: number }) => ({
              width: 700 * scale,
              height: 990 * scale,
            }),
            getTextContent: async () => ({
              items: [{ str: 'Fiktive Seite' }, { str: String(number) }, {}],
            }),
            render: () => ({ promise: Promise.resolve() }),
          }),
        }),
    destroy: async () => {},
  }),
}));

const standalone = (value: boolean) =>
  Object.defineProperty(navigator, 'standalone', {
    configurable: true,
    value,
  });
const share = vi.fn<(data: ShareData) => Promise<void>>(async () => {});
beforeEach(() => {
  pdf.pages = 2;
  pdf.broken = false;
  pdf.stopped = 0;
  share.mockReset().mockResolvedValue(undefined);
  Object.assign(navigator, { canShare: () => true, share });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  standalone(false);
  document.head.innerHTML = '';
});
const files: Record<string, () => Response> = {
  '/api/v1/documents/fictional/pdf': () =>
    new Response('%PDF-fictional', {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': 'inline; filename="AN-2031-0001.pdf"',
      },
    }),
  '/api/v1/files/picture': () =>
    new Response('fictional', { headers: { 'content-type': 'image/png' } }),
  '/api/v1/files/gone': () => new Response('', { status: 404 }),
};
const page = () => {
  vi.stubGlobal('fetch', async (input: string) => {
    const path = new URL(input, window.location.href).pathname;
    return files[path]?.() ?? Response.json([]);
  });
  render(
    <>
      <Navigation />
      <a href="/api/v1/documents/fictional/pdf" target="_blank">
        PDF
      </a>
      <a href="/api/v1/files/picture" download="Bild.png">
        Bild
      </a>
      <a href="/api/v1/files/gone" target="_blank">
        Weg
      </a>
      <a href="https://example.invalid/" target="_blank">
        Fremd
      </a>
      <a href="#events">Events hier</a>
    </>,
  );
};
// jsdom follows no link; the return value tells who handles it.
const leftToBrowser = (name: string) => {
  const stop = (event: Event) => event.preventDefault();
  let handled = false;
  const last = (event: Event) => {
    handled = event.defaultPrevented;
    stop(event);
  };
  window.addEventListener('click', last);
  fireEvent.click(screen.getByText(name));
  window.removeEventListener('click', last);
  return !handled;
};

// APP-INSTALL-01: a PDF must not replace the app without a way back.
test('the installed app shows a PDF itself and hands it on', async () => {
  page();
  expect(leftToBrowser('PDF')).toBe(true);
  standalone(true);
  expect(leftToBrowser('Fremd')).toBe(true);
  expect(leftToBrowser('Events hier')).toBe(true);
  expect(leftToBrowser('PDF')).toBe(false);
  await screen.findByRole('dialog', { name: 'AN-2031-0001.pdf' });
  await screen.findByRole('img', { name: 'Seite 2 von 2' });
  expect(screen.getByText(/Fiktive Seite 1/)).toBeTruthy();
  await waitFor(() => expect(pdf.stopped).toBe(1));
  const send = screen.getByRole('button', { name: 'Teilen oder sichern' });
  fireEvent.click(send);
  expect(share.mock.calls[0]![0].files![0]!.name).toBe('AN-2031-0001.pdf');
  // Leaving the share sheet is no error, a refusal is one.
  share.mockRejectedValueOnce(new DOMException('', 'AbortError'));
  fireEvent.click(send);
  await act(async () => {});
  expect(screen.queryByText('Teilen war nicht möglich.')).toBeNull();
  share.mockRejectedValueOnce(Error('refused'));
  fireEvent.click(send);
  await screen.findByText('Teilen war nicht möglich.');
  fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
  expect(screen.queryByRole('dialog', { name: /AN-2031/ })).toBeNull();
});

test('every other outcome is named and the way back stays', async () => {
  page();
  standalone(true);
  const close = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
  leftToBrowser('Bild');
  await screen.findByRole('img', { name: 'Bild.png' });
  close();
  leftToBrowser('Weg');
  await screen.findByText('Die Datei konnte nicht geladen werden.');
  close();
  pdf.broken = true;
  leftToBrowser('PDF');
  await screen.findByText(/Vorschau klappt gerade nicht/);
  close();
  pdf.broken = false;
  pdf.pages = 31;
  leftToBrowser('PDF');
  await screen.findByText(/die ersten 30 von 31 Seiten/);
  close();
  act(() => {
    showFile({
      blob: new Blob(['a;b'], { type: 'text/csv' }),
      name: 'fiktiv.csv',
    });
  });
  await screen.findByText(/keine Vorschau/);
  expect(screen.getByRole('dialog', { name: 'fiktiv.csv' })).toBeTruthy();
});

test('a file keeps the name the server gave it', () => {
  expect(fileName("inline; filename*=UTF-8''f%C3%BCr.pdf", '', '')).toBe(
    'für.pdf',
  );
  expect(fileName("inline; filename*=UTF-8''%E0%A4%A", 'a.pdf', '')).toBe(
    'a.pdf',
  );
  expect(fileName(null, '', 'application/pdf')).toBe('Dokument.pdf');
  expect(fileName(null, '', 'text/plain')).toBe('Datei');
});

test('a newer release is offered on return and waits for unsaved input', async () => {
  document.head.innerHTML =
    '<script type="module" src="/assets/a.js"></script>';
  let served = '/assets/a.js',
    down = false;
  vi.stubGlobal('fetch', async (input: string) => {
    if (input !== '/') return Response.json([]);
    if (down) throw Error('offline');
    return new Response(
      `<script type="module" crossorigin src="${served}"></script>`,
    );
  });
  const now = vi.spyOn(Date, 'now');
  let minutes = 0;
  now.mockImplementation(() => minutes * 60_000);
  render(<Navigation />);
  const comeBack = async (later: number) => {
    minutes += later;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  await comeBack(6);
  served = '/assets/b.js';
  await comeBack(1);
  down = true;
  await comeBack(6);
  expect(screen.queryByText('Neue Version verfügbar')).toBeNull();
  down = false;
  await comeBack(6);
  expect(screen.getByText('Neue Version verfügbar')).toBeTruthy();
  const forget = registerUnsavedChanges(() => true),
    ask = vi.fn(() => false);
  vi.stubGlobal('confirm', ask);
  fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
  expect(ask).toHaveBeenCalledTimes(1);
  forget();
});

test('a lasting message stays, a plain one goes', () => {
  vi.useFakeTimers();
  render(
    <>
      <Snackbar message="Bleibt" lasting />
      <Snackbar message="Geht" />
    </>,
  );
  act(() => {
    vi.advanceTimersByTime(9000);
  });
  expect(screen.getByText('Bleibt')).toBeTruthy();
  expect(screen.queryByText('Geht')).toBeNull();
});

test('the settings install where the browser can and explain the rest', () => {
  const view = render(<AppInstallSettings />);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByText(/Zum Home-Bildschirm/)).toBeTruthy();
  const prompt = vi.fn(async () => {
      throw Error('dismissed');
    }),
    offer = () =>
      act(() => {
        window.dispatchEvent(
          Object.assign(new Event('beforeinstallprompt'), { prompt }),
        );
      });
  offer();
  fireEvent.click(screen.getByRole('button', { name: 'App installieren' }));
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button')).toBeNull();
  offer();
  act(() => {
    window.dispatchEvent(new Event('appinstalled'));
  });
  expect(screen.queryByRole('button')).toBeNull();
  view.unmount();
  standalone(true);
  render(<AppInstallSettings />);
  expect(
    screen.getByText('Du nutzt gerade die installierte App.'),
  ).toBeTruthy();
});
