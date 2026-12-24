'use client';

import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';

/** Smallest text size a line may shrink to on a very narrow screen (it never wraps). */
const MIN_PX = 10;

/** Makes the text of `ref` smaller, step by step, until it fits on its one line. */
function useFit(ref: RefObject<HTMLElement | null>, content: ReactNode): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // "Reduce motion" gives everything a tiny transition (global.css): a new size would be measured too early, again and again.
    el.style.setProperty('transition', 'none', 'important');
    const fit = () => {
      el.style.fontSize = '';
      let size = parseFloat(getComputedStyle(el).fontSize) || 13;
      while (el.scrollWidth > el.clientWidth && size > MIN_PX) {
        size = Math.max(MIN_PX, size - 0.5);
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    void document.fonts?.ready.then(fit);
    // A font that comes later makes the text wider without changing the size of the line: measure again.
    document.fonts?.addEventListener?.('loadingdone', fit);
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    watch?.observe(el);
    return () => {
      document.fonts?.removeEventListener?.('loadingdone', fit);
      watch?.disconnect();
    };
  }, [ref, content]);
}

/**
 * Any other text that must stay on ONE line, however long (the email under the name in the side menu, owner 22 Dec): a
 * little smaller when needed, and "…" only when even the smallest size is too wide. `title` shows the whole text. Beside an icon it takes all the room that
 * is left (flexGrow): a box as wide as its own text would shrink with it, down to the smallest size.
 */
export function OneLineText({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFit(ref, children);
  return (
    <span ref={ref} title={children} className={className} style={{ display: 'block', flexGrow: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
      {children}
    </span>
  );
}

/**
 * An error line that always stays on ONE line, on phone and web (owner rule 16 Dec). The texts are kept short so they
 * fit at their normal size; if one is still too wide (a narrow phone, a long language, a big text size), the text gets
 * a little smaller until it fits, instead of going to a second line.
 */
export function OneLine({
  children,
  className,
  style,
  role = 'alert',
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  role?: 'alert' | 'status';
}) {
  const ref = useRef<HTMLParagraphElement>(null);

  useFit(ref, children);
  return (
    <p ref={ref} role={role} className={className} style={{ whiteSpace: 'nowrap', overflow: 'hidden', ...style }}>
      {children}
    </p>
  );
}
