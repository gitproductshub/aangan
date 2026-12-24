import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Owner rule 15 Dec (CHANGES.md): one input focus style for the whole product, from global.css [data-field].

const root = path.join(__dirname, '..');
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sources(full);
    return /\.tsx$/.test(e.name) && !/\.spec\.tsx$/.test(e.name) ? [full] : [];
  });
}

describe('input focus (owner rule 15 Dec)', () => {
  it('global.css gives the [data-field] shape the brand border and removes the inner square', () => {
    const css = readFileSync(path.join(__dirname, 'global.css'), 'utf8');
    expect(css).toContain('[data-field]:focus-within {\n  border-color: var(--fieldFocusLine);\n  box-shadow: var(--fieldFocusRing);');
    expect(css).toMatch(/\[data-field\] :is\(input, textarea, select\):focus \{\n {2}outline: none;/);
    expect(readFileSync(path.join(__dirname, 'tokens.css'), 'utf8')).toContain('--fieldFocusLine: var(--brand);');
  });

  it('browser autofill keeps the field colours (no coloured block behind the text, Light and Dark)', () => {
    const css = readFileSync(path.join(__dirname, 'global.css'), 'utf8');
    for (const pseudo of [':-webkit-autofill', ':autofill']) {
      expect(css).toContain(`[data-field] :is(input, textarea, select)${pseudo}`);
    }
    expect(css.match(/-webkit-text-fill-color: var\(--ink\);\n {2}caret-color: var\(--ink\);\n {2}transition: background-color 0s 600000s/g)).toHaveLength(2);
  });

  it('every input, textarea and select is a [data-field] itself or sits inside a FieldBox', () => {
    const offenders: string[] = [];
    for (const source of sources(root)) {
      const text = readFileSync(source, 'utf8');
      for (const m of text.matchAll(/<(input|textarea|select)\b[\s\S]*?(?:\/>|<\/(?:textarea|select)>)/g)) {
        const before = text.slice(0, m.index);
        const insideBox = before.lastIndexOf('<FieldBox') > before.lastIndexOf('</FieldBox>');
        // A hidden file input behind a button has no box of its own.
        const file = /type="file"[\s\S]*\bhidden\b/.test(m[0]);
        if (!/\bdata-field\b/.test(m[0]) && !insideBox && !file) offenders.push(`${path.relative(root, source)}: ${m[0].slice(0, 40)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
