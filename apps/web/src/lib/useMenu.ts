import { type KeyboardEvent, type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react';

interface Menu {
  open: boolean;
  /** Around the button and its menu. */
  wrap: RefObject<HTMLDivElement | null>;
  button: RefObject<HTMLButtonElement | null>;
  toggle: (e: MouseEvent) => void;
  onKey: (e: KeyboardEvent<HTMLDivElement>) => void;
  /** After a choice: closes, the button has the focus again. */
  done: () => void;
}

/** A small menu under its button (language, theme): a tap beside it, a scroll, Escape and Tab close it; the arrow keys go through it. */
export function useMenu(): Menu {
  const [open, setOpen] = useState(false);
  // Opened with the keyboard (Enter / Space): move focus into the menu. With a tap: no focus ring, as in the locked UI.
  const [byKeyboard, setByKeyboard] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    if (byKeyboard) wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onScroll);
    };
  }, [open, byKeyboard]);

  const done = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') done();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') setOpen(false);
  };
  const toggle = (e: MouseEvent) => {
    setByKeyboard(e.detail === 0);
    setOpen((v) => !v);
  };
  return { open, wrap, button, toggle, onKey, done };
}
