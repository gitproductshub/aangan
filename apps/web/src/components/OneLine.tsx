'use client';

import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';

/** Smallest text size a line may shrink to on a very narrow screen (it never wraps). */
const MIN_PX = 10;

/** Makes the text of `ref` smaller, step by step, until it fits on its one line. */
function useFit(ref: RefObject<HTMLElement | null>, content: ReactNode): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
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
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, content]);
}

/**
 * Any other text that must stay on ONE line, however long (the email under the name in the side menu, owner 22 Dec): a
 * little smaller when needed, and "…" only when even the smallest size is too wide. `title` shows the whole text.
 */
export function OneLineText({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFit(ref, children);
  return (
    <span ref={ref} title={children} className={className} style={{ display: 'block', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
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
