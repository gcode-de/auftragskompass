import { fireEvent, screen } from '@testing-library/react';

/**
 * Opens an event card's ⋯ menu (a native popover; in jsdom its `hidden`
 * fallback) so its actions are reachable. An open menu stays open.
 */
export async function openRowMenu(name: string) {
  const toggle = await screen.findByRole('button', {
    name: 'Weitere Aktionen: ' + name,
  });
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
}

/**
 * Opens the event record's ⋯ menu (DESIGN-90). It is the single bare
 * "Weitere Aktionen" toggle in the record head; the row and contact menus
 * carry a name suffix, so the exact match is unique. In jsdom the panel is
 * rendered hidden and only becomes reachable once the toggle is clicked.
 */
export async function openRecordMenu() {
  const toggle = await screen.findByRole('button', {
    name: 'Weitere Aktionen',
  });
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
}
