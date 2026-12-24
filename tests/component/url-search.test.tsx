import { afterEach, expect, test } from 'vitest';
import { useLayoutEffect } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { useUrlSearch } from '../../apps/admin/src/url-state.js';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

test('a history step between render and subscription is not lost', async () => {
  window.history.replaceState(null, '', '/?df_kind=offer');
  function Probe() {
    const search = useUrlSearch();
    // Runs after the first render and before passive effects subscribe.
    useLayoutEffect(() => {
      window.history.replaceState(null, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, []);
    return <output>{search || 'leer'}</output>;
  }
  render(<Probe />);
  expect(await screen.findByText('leer')).toBeTruthy();
});
