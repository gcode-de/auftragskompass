import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  installSwipeNavigation,
  nextTrail,
} from '../../apps/admin/src/swipe-navigation.js';

const openMenu = vi.fn(),
  closeMenu = vi.fn();
let remove = () => {};
function page(html: string, hash = '') {
  window.history.replaceState(null, '', '/' + hash);
  document.body.innerHTML =
    '<button id="menu">Menü</button><div id="mark" hidden></div><main id="page">Text</main>' +
    html;
  remove = installSwipeNavigation({
    menuTrigger: () => document.querySelector('#menu'),
    openMenu,
    closeMenu,
    indicator: () => document.querySelector('#mark'),
  });
}
function touch(
  type: string,
  target: Element,
  x: number,
  y: number,
  fingers = 1,
) {
  const event = new Event(type, { bubbles: true });
  const points = Array.from({ length: fingers }, () => ({
    clientX: x,
    clientY: y,
  }));
  Object.assign(event, {
    touches: type === 'touchend' ? [] : points,
    changedTouches: points,
  });
  target.dispatchEvent(event);
}
function swipe(from: number, to: number, down = 0, selector = '#page') {
  const target = document.querySelector(selector)!;
  touch('touchstart', target, from, 300);
  touch('touchmove', target, (from + to) / 2, 300 + down / 2);
  touch('touchmove', target, to, 300 + down);
  touch('touchend', target, to, 300 + down);
}
function go(hash: string) {
  window.history.pushState(null, '', '/' + hash);
  window.dispatchEvent(new Event('hashchange'));
}

beforeEach(() => {
  // jsdom lays nothing out; every element counts as shown unless hidden.
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (
    this: Element,
  ) {
    return (this.closest('[hidden]') ? [] : [1]) as unknown as DOMRectList;
  });
});
afterEach(() => {
  remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
});

test('the way back shortens when the place before is reached again', () => {
  expect(nextTrail([], '')).toEqual(['#events']);
  expect(nextTrail(['#events'], '#event-a')).toEqual(['#events', '#event-a']);
  expect(nextTrail(['#events', '#event-a'], '#events')).toEqual(['#events']);
  expect(nextTrail(['#postfach'], '#postfach?message=x')).toEqual([
    '#postfach',
  ]);
});

test('an edge swipe opens the menu, a swipe to the left closes it', () => {
  page('<dialog class="mobile-menu"><nav id="nav">Menü</nav></dialog>');
  swipe(4, 120);
  swipe(50, 140);
  expect(openMenu).toHaveBeenCalledTimes(2);
  document.querySelector('dialog')!.setAttribute('open', '');
  swipe(200, 80, 0, '#nav');
  expect(closeMenu).toHaveBeenCalledTimes(1);
  swipe(80, 200, 0, '#nav');
  expect(closeMenu).toHaveBeenCalledTimes(1);
});

test('a swipe leads back over the places visited and never in circles', () => {
  page('', '#contacts');
  go('#contact-fiktiv');
  go('#event-fiktiv');
  swipe(150, 260);
  expect(window.location.hash).toBe('#contact-fiktiv');
  window.dispatchEvent(new Event('hashchange'));
  swipe(150, 260);
  expect(window.location.hash).toBe('#contacts');
  window.dispatchEvent(new Event('hashchange'));
  swipe(150, 260);
  expect(window.location.hash).toBe('#contacts');
});

test('a view without its own address closes first, a record opened by link too', () => {
  page('<button data-back="view" id="mail">Zurück</button>', '#events');
  const closed = vi.fn();
  const button = document.querySelector<HTMLButtonElement>('#mail')!;
  button.addEventListener('click', closed);
  go('#postfach');
  swipe(150, 260);
  expect(closed).toHaveBeenCalledTimes(1);
  expect(window.location.hash).toBe('#postfach');
  button.disabled = true;
  swipe(150, 260);
  expect(closed).toHaveBeenCalledTimes(1);
  remove();

  page('<button data-back="record" id="rec">Zurück</button>', '#event-x');
  document.querySelector('#rec')!.addEventListener('click', closed);
  swipe(150, 260);
  expect(closed).toHaveBeenCalledTimes(2);
});

test('a box closes like with Escape, but not once something was typed', () => {
  page('<dialog open><p id="box">Box</p><input id="field"></dialog>');
  const box = document.querySelector('dialog')!;
  const cancelled = vi.fn((event: Event) => event.preventDefault());
  box.addEventListener('cancel', cancelled);
  swipe(20, 140, 0, '#box');
  expect(cancelled).toHaveBeenCalledTimes(1);
  expect(openMenu).not.toHaveBeenCalled();
  document
    .querySelector('#field')!
    .dispatchEvent(new Event('input', { bubbles: true }));
  swipe(20, 140, 0, '#box');
  expect(cancelled).toHaveBeenCalledTimes(1);
});

test('scrolling, short, returned, two-finger and foreign gestures do nothing', () => {
  page(
    '<input id="field"><div id="strip" style="overflow-x:auto"><b id="chip">x</b></div>',
    '#events',
  );
  go('#tasks');
  const strip = document.querySelector('#strip')!;
  Object.defineProperty(strip, 'scrollWidth', { value: 500 });
  swipe(150, 260, 200);
  swipe(150, 200);
  swipe(150, 260, 0, '#field');
  swipe(150, 260, 0, '#chip');
  const text = document.querySelector('#page')!;
  touch('touchstart', text, 150, 300);
  touch('touchmove', text, 260, 300);
  expect(document.querySelector<HTMLElement>('#mark')!.dataset.ready).toBe(
    'true',
  );
  touch('touchmove', text, 170, 300);
  touch('touchend', text, 170, 300);
  touch('touchstart', text, 150, 300, 2);
  touch('touchmove', text, 260, 300, 2);
  touch('touchend', text, 260, 300);
  expect(window.location.hash).toBe('#tasks');
  expect(document.querySelector<HTMLElement>('#mark')!.hidden).toBe(true);
});
