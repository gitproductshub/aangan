import { useEffect } from 'react';

/** The keyboard of a phone takes more than this; the address bar of a browser that comes and goes takes less. */
const LEAST = 150;
/** Fields that open no keyboard: a tick, a photo, the day of a calendar. */
const NO_KEYS = ['button', 'checkbox', 'color', 'date', 'datetime-local', 'file', 'hidden', 'image', 'month', 'radio', 'range', 'reset', 'submit', 'time', 'week'];

export function typesHere(at: Element | null): boolean {
  if (at instanceof HTMLInputElement) return !at.readOnly && at.inputMode !== 'none' && !NO_KEYS.includes(at.type);
  return at instanceof HTMLTextAreaElement ? !at.readOnly : at instanceof HTMLElement && at.isContentEditable === true;
}

/**
 * `<html data-keyboard>` while the keyboard of the phone is open (owner rule 28/12/2026): the bar at the end of the screen is not there then, in every
 * panel and on the website. A browser does not tell it; the part of the screen that can be seen gets much lower while somebody is in a field to type in.
 * Set on the page itself, not through React: the bar is gone in the same picture.
 */
export function useKeyboard(): void {
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const root = document.documentElement;
    const height = () => seen.height * seen.scale;
    let width = window.innerWidth;
    let whole = height();
    const look = () => {
      const now = height();
      const typing = typesHere(document.activeElement);
      const open = root.hasAttribute('data-keyboard');
      // Turned round, or made smaller while nobody types: this is the whole screen now.
      if (window.innerWidth !== width || now > whole || (!typing && !open)) {
        width = window.innerWidth;
        whole = now;
      }
      root.toggleAttribute('data-keyboard', whole - now > LEAST && (typing || open));
    };
    seen.addEventListener('resize', look);
    return () => {
      seen.removeEventListener('resize', look);
      root.removeAttribute('data-keyboard');
    };
  }, []);
}
