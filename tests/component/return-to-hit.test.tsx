import { afterEach, expect, test, vi } from 'vitest';
import {
  rememberHit,
  returnToHit,
} from '../../apps/admin/src/return-to-hit.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function hit() {
  const link = document.createElement('a');
  link.href = '#event-fictional';
  link.append(document.createElement('span'));
  document.body.append(link);
  link.scrollIntoView = vi.fn();
  return link;
}
const frame = () =>
  new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

test('the clicked hit returns to the place it had at the click', async () => {
  const scrollBy = vi.fn();
  vi.stubGlobal('scrollBy', scrollBy);
  const link = hit();
  const box = vi.spyOn(link, 'getBoundingClientRect');
  box.mockReturnValue({ top: 300 } as DOMRect);
  link.firstElementChild!.dispatchEvent(
    new MouseEvent('click', { bubbles: true }),
  );
  // The list is hidden by the time the record is remembered.
  box.mockReturnValue({ top: 0 } as DOMRect);
  const opened = rememberHit(link);
  box.mockReturnValue({ top: 2782 } as DOMRect);
  returnToHit(opened);
  await frame();
  expect(document.activeElement).toBe(link);
  expect(scrollBy).toHaveBeenCalledWith({ top: 2482, behavior: 'instant' });
});

test('a hit opened from elsewhere only comes into sight', async () => {
  const scrollBy = vi.fn();
  vi.stubGlobal('scrollBy', scrollBy);
  const link = hit();
  returnToHit(rememberHit(link));
  await frame();
  expect(scrollBy).not.toHaveBeenCalled();
  expect(link.scrollIntoView).toHaveBeenCalledOnce();
});

test('a removed or missing hit moves nothing', async () => {
  const link = hit();
  const opened = rememberHit(link);
  link.remove();
  returnToHit(opened);
  returnToHit(rememberHit(null));
  await frame();
  expect(document.activeElement).toBe(document.body);
  expect(link.scrollIntoView).not.toHaveBeenCalled();
});
