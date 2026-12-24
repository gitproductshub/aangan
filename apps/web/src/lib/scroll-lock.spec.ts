import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useScrollLock } from './useScrollLock';

// Owner rule 24/12/2026: the page behind an open card never scrolls, in the whole product.

const root = path.join(__dirname, '..');
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sources(full);
    return e.name.endsWith('.tsx') && !e.name.endsWith('.spec.tsx') ? [full] : [];
  });

describe('the page behind an open card does not scroll (owner rule 24/12/2026)', () => {
  it('every component with a dialog has aria-modal and calls useScrollLock', () => {
    const dialogs = sources(root)
      .map((file) => ({ file: path.relative(root, file), text: readFileSync(file, 'utf8') }))
      .filter(({ text }) => /role="(alert)?dialog"|aria-modal|\.backdrop\b|<dialog\b/.test(text));
    expect(dialogs.length).toBeGreaterThan(5);
    expect(dialogs.filter(({ text }) => !/aria-modal="true"/.test(text) || !/\buseScrollLock\(/.test(text)).map(({ file }) => file)).toEqual([]);
  });

  it('two open at once: it scrolls again only when both are closed', () => {
    const { style } = document.documentElement;
    const card = renderHook(() => useScrollLock());
    const question = renderHook(({ on }) => useScrollLock(on), { initialProps: { on: true } });
    expect(style.overflow).toBe('hidden');
    card.unmount();
    expect(style.overflow).toBe('hidden');
    question.rerender({ on: false });
    expect(style.overflow).toBe('');
    expect(style.paddingRight).toBe('');
  });
});
