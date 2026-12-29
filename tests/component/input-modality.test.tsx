// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { trackInputModality } from '../../apps/admin/src/input-modality.js';

let stop: () => void;
const keyboard = () => document.documentElement.hasAttribute('data-keyboard');
beforeEach(() => {
  document.body.innerHTML =
    '<button>Los</button><input type="text" /><input type="checkbox" />';
  stop = trackInputModality();
});
afterEach(() => {
  stop();
  document.documentElement.removeAttribute('data-keyboard');
});

test('FOCUS-01: moving keys switch the rings on, a pointer switches them off', () => {
  const button = document.querySelector('button')!;
  expect(keyboard()).toBe(false);
  fireEvent.keyDown(button, { key: 'Tab' });
  expect(keyboard()).toBe(true);
  fireEvent.pointerDown(button);
  expect(keyboard()).toBe(false);
  fireEvent.keyDown(button, { key: 'Enter' });
  expect(keyboard()).toBe(true);
});

test('FOCUS-01: writing, sending a form, Escape and shortcuts are no navigation', () => {
  const field = document.querySelector('input[type=text]')!;
  for (const key of ['a', ' ', 'Enter', 'Escape'])
    fireEvent.keyDown(field, { key });
  fireEvent.keyDown(document.body, { key: 'Escape' });
  fireEvent.keyDown(document.body, { key: 'ArrowLeft', metaKey: true });
  expect(keyboard()).toBe(false);
  fireEvent.keyDown(document.querySelector('input[type=checkbox]')!, {
    key: ' ',
  });
  expect(keyboard()).toBe(true);
});

test('FOCUS-01: stops listening on request', () => {
  stop();
  fireEvent.keyDown(document.body, { key: 'Tab' });
  expect(keyboard()).toBe(false);
});
