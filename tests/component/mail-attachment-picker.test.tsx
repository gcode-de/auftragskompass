import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MailAttachmentPicker } from '../../apps/admin/src/MailAttachmentPicker.js';

afterEach(cleanup);

test('searches and adds several attachments together without losing hidden selections', () => {
  const add = vi.fn();
  render(
    <MailAttachmentPicker
      groups={[
        {
          label: 'Dieses Event',
          items: [{ id: 'a', label: 'Bild.pdf', detail: '01.12.2030 · 12 B' }],
        },
        {
          label: 'Bibliothek',
          items: [{ id: 'b', label: 'Bild.pdf', detail: '02.12.2030 · 20 B' }],
        },
      ]}
      onAdd={add}
      onCancel={vi.fn()}
      onUpload={vi.fn()}
    />,
  );
  const event = screen.getByRole('group', { name: 'Dieses Event' });
  fireEvent.click(within(event).getByRole('checkbox'));
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '02.12' },
  });
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Bibliothek' })).getByRole(
      'checkbox',
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '2 Anhänge hinzufügen' }));
  expect(add).toHaveBeenCalledWith(['a', 'b']);
});

test('offers direct selection, cancellation and upload without committing a selection', () => {
  const add = vi.fn(),
    cancel = vi.fn(),
    upload = vi.fn();
  render(
    <MailAttachmentPicker
      groups={[
        {
          label: 'Dieses Event',
          items: [{ id: 'a', label: 'Datei.pdf', detail: '12 B' }],
        },
        { label: 'Bibliothek', items: [], unavailable: true },
      ]}
      onAdd={add}
      onCancel={cancel}
      onUpload={upload}
    />,
  );
  expect(screen.getByRole('status').textContent).toContain('nicht geladen');
  expect(
    (
      screen.getByRole('button', {
        name: '0 Anhänge hinzufügen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(
    screen.getByRole('button', { name: 'Datei.pdf direkt anhängen' }),
  );
  expect(add).toHaveBeenCalledWith(['a']);
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  fireEvent.click(
    screen.getByRole('button', { name: 'Vom Computer hochladen …' }),
  );
  expect(cancel).toHaveBeenCalledOnce();
  expect(upload).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'unbekannt' },
  });
  expect(screen.getByText('Keine Treffer')).toBeTruthy();
});

test('protects marked files from shortcuts and prevents submitting the mail with Enter', () => {
  const add = vi.fn(),
    upload = vi.fn();
  render(
    <MailAttachmentPicker
      groups={[
        {
          label: 'Dieses Event',
          items: [{ id: 'a', label: 'Datei.pdf', detail: '12 B' }],
        },
      ]}
      onAdd={add}
      onCancel={vi.fn()}
      onUpload={upload}
    />,
  );
  fireEvent.click(screen.getByRole('checkbox'));
  expect(
    screen.queryByRole('button', { name: 'Datei.pdf direkt anhängen' }),
  ).toBeNull();
  expect(
    (
      screen.getByRole('button', {
        name: 'Vom Computer hochladen …',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' }),
  ).toBe(false);
  expect(
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'ArrowDown' }),
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '1 Anhang hinzufügen' }));
  expect(add).toHaveBeenCalledWith(['a']);
  expect(upload).not.toHaveBeenCalled();
});
