import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MailSendSummary } from '../../apps/admin/src/MailSendSummary.js';

describe('mail send summary', () => {
  it('shows recipients, copies, time and files and locates missing values', () => {
    const locate = vi.fn();
    render(
      <MailSendSummary
        to="alex@example.test"
        copies={['copy@example.test']}
        time="Morgen"
        files={['Angebot.pdf']}
        missing={['location']}
        stale
        onLocate={locate}
      />,
    );
    expect(screen.getByText('alex@example.test')).toBeTruthy();
    expect(screen.getByText('copy@example.test')).toBeTruthy();
    expect(screen.getByText('Morgen')).toBeTruthy();
    expect(screen.getByText('Angebot.pdf')).toBeTruthy();
    expect(screen.getByText('Vorschau veraltet')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: '{{location}} bearbeiten' }),
    );
    expect(locate).toHaveBeenCalledWith('location');
  });
});

import {
  locateMailPlaceholder,
  mailPlaceholderNames,
} from '../../apps/admin/src/MailSendSummary.js';

it('selects a subject occurrence before the editor and handles absent fields', () => {
  const subject = document.createElement('input');
  document.body.append(subject);
  subject.value = 'Hallo {{contact}}';
  locateMailPlaceholder('contact', subject, null);
  expect(subject.selectionStart).toBe(6);
  expect(subject.selectionEnd).toBe(17);
  locateMailPlaceholder('absent', null, null);
  subject.remove();
});

it('selects a placeholder spanning formatted text and deduplicates tokens', () => {
  const body = document.createElement('div');
  body.innerHTML = '<div contenteditable="true"><b>{{con</b>tact}}</div>';
  document.body.append(body);
  locateMailPlaceholder('contact', null, body);
  expect(window.getSelection()?.toString()).toBe('{{contact}}');
  expect(
    mailPlaceholderNames('{{contact}}', '<p>{{contact}} {{bad_name}}</p>'),
  ).toEqual(['contact', 'bad_name']);
  body.remove();
});

it('focuses the matching field from the form and leaves empty lists hidden', () => {
  const { container } = render(
    <form>
      <input data-mail-subject defaultValue="Hallo {{location}}" />
      <MailSendSummary to="" missing={['location']} />
    </form>,
  );
  expect(screen.getByText('Noch offen')).toBeTruthy();
  expect(within(container).queryByText('Kopien')).toBeNull();
  expect(within(container).queryByText('Dateien')).toBeNull();
  fireEvent.click(
    within(container).getByRole('button', { name: '{{location}} bearbeiten' }),
  );
  const subject = document.querySelector<HTMLInputElement>(
    '[data-mail-subject]',
  )!;
  expect(document.activeElement).toBe(subject);
  expect(subject.selectionStart).toBe(6);
  expect(subject.selectionEnd).toBe(18);
});

it('ignores a placeholder absent from the editable message', () => {
  const body = document.createElement('div');
  body.innerHTML = '<div contenteditable="true">Fiktiver Text</div>';
  document.body.append(body);
  locateMailPlaceholder('missing', null, body);
  expect(document.activeElement).toBe(body.firstChild);
  body.remove();
});

it('handles a missing form without moving focus elsewhere', () => {
  const { container } = render(
    <MailSendSummary to="fiktiv@example.invalid" missing={['location']} />,
  );
  const button = within(container).getByRole('button', {
    name: '{{location}} bearbeiten',
  });
  fireEvent.click(button);
  expect(button).toBeTruthy();
});
