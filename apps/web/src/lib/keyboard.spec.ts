import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { typesHere, useKeyboard } from './keyboard';

const seen = Object.assign(new EventTarget(), { height: 800, scale: 1 });
const low = (height: number) => {
  seen.height = height;
  seen.dispatchEvent(new Event('resize'));
};
const open = () => document.documentElement.hasAttribute('data-keyboard');
const put = (html: string) => {
  document.body.innerHTML = html;
  (document.body.firstElementChild as HTMLElement).focus();
};

describe('the keyboard of a phone (owner rule 28/12/2026)', () => {
  beforeEach(() => {
    seen.height = 800;
    vi.stubGlobal('visualViewport', seen);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('open while somebody types and the screen got low; closed again when it is high, also with the field still chosen', () => {
    const { unmount } = renderHook(() => useKeyboard());
    put('<input type="text">');
    expect(open()).toBe(false);
    low(744); // Only the address bar of the browser.
    expect(open()).toBe(false);
    low(480);
    expect(open()).toBe(true);
    // Left the field: open until the keyboard is really gone, so that no bar comes under the finger.
    (document.activeElement as HTMLElement).blur();
    low(470);
    expect(open()).toBe(true);
    low(800);
    expect(open()).toBe(false);
    low(480);
    expect(open()).toBe(false);
    unmount();
  });

  it('zoomed in with two fingers is no keyboard; leaving the page clears it', () => {
    const { unmount } = renderHook(() => useKeyboard());
    put('<textarea></textarea>');
    Object.assign(seen, { scale: 2 });
    low(400);
    expect(open()).toBe(false);
    Object.assign(seen, { scale: 1 });
    low(400);
    expect(open()).toBe(true);
    unmount();
    expect(open()).toBe(false);
  });

  it('a tick, a day, a file and a button open none', () => {
    for (const type of ['checkbox', 'radio', 'date', 'file']) {
      put(`<input type="${type}">`);
      expect(typesHere(document.activeElement), type).toBe(false);
    }
    put('<button>x</button>');
    expect(typesHere(document.activeElement)).toBe(false);
    for (const html of ['<input type="email">', '<input type="tel">', '<input type="search">', '<textarea></textarea>']) {
      put(html);
      expect(typesHere(document.activeElement), html).toBe(true);
    }
  });
});
