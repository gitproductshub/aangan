import { describe, expect, it } from 'vitest';
import { codesPdf, codesText, pdfTexts } from './save-codes';

const codes = Array.from({ length: 10 }, (_, i) => `1234${i} 6789${i}`);

describe('backup codes as a file', () => {
  it('TXT: title, notes, the 10 numbered codes', () => {
    const text = codesText({ title: 'बैकअप कोड', notes: ['एक बार'], codes });
    expect(text.split('\r\n')).toEqual(['बैकअप कोड', 'एक बार', '', ...codes.map((c, i) => `${i + 1}. ${c}`), '']);
  });

  it('PDF: the places in its table are right, all codes and the date are in it, brackets are safe', () => {
    const pdf = codesPdf({ ...pdfTexts('23/12/2026', 'Aangan'), codes });
    const start = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(start, start + 4)).toBe('xref');
    const places = [...pdf.matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    expect(places).toHaveLength(7);
    places.forEach((at, i) => expect(pdf.slice(at, at + 7)).toBe(`${i + 1} 0 obj`));
    const [, length, stream] = /Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(pdf) ?? [];
    expect(stream).toHaveLength(Number(length));
    for (const c of codes) expect(stream).toContain(c);
    expect(stream).toContain('Made on 23/12/2026');
    expect(codesPdf({ title: 'a(b)', notes: [], codes: [] })).toContain('(a\\(b\\)) Tj');
  });
});
