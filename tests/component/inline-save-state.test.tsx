import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InlineSaveState } from '../../apps/admin/src/InlineSaveState.js';

test('shows local save feedback accessibly', () => {
  const view = render(<InlineSaveState state="pending" />);
  expect(screen.getByText('Noch offen')).toBeTruthy();
  view.rerender(<InlineSaveState state="saving" />);
  expect(screen.getByText('Wird gespeichert')).toBeTruthy();
  view.rerender(<InlineSaveState state="saved" />);
  expect(screen.getByText('Gespeichert')).toBeTruthy();
  view.rerender(<InlineSaveState state="error" />);
  expect(screen.getByText('Prüfung erforderlich')).toBeTruthy();
});
