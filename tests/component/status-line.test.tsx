import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusLine } from '../../apps/admin/src/StatusLine.js';

// DESIGN-79: the shared line keeps the ARIA contract of every panel status:
// a flow state stays polite, a failure becomes an alert.
test('a normal state reports politely and a failed state alerts', () => {
  const { rerender } = render(<StatusLine message="Gespeichert." />);
  expect(screen.getByRole('status').textContent).toBe('Gespeichert.');
  expect(screen.queryByRole('alert')).toBeNull();
  rerender(<StatusLine message="Speichern nicht bestätigt." error />);
  expect(screen.getByRole('alert').textContent).toBe(
    'Speichern nicht bestätigt.',
  );
  expect(screen.queryByRole('status')).toBeNull();
});
