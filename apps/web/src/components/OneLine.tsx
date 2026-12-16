'use client';

import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from 'react';

/** Smallest text size an error may shrink to on a very narrow screen (it never wraps). */
const MIN_PX = 10;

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
  }, [children]);

  return (
    <p ref={ref} role={role} className={className} style={{ whiteSpace: 'nowrap', overflow: 'hidden', ...style }}>
      {children}
    </p>
  );
}
