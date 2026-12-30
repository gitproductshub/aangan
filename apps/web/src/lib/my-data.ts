import { fill } from '../i18n/config';
import type { Messages } from '../i18n/messages';
import { dateText } from './date';

/** Answer of `GET account/data-copy` (apps/api/src/account/my-data.service.ts). */
export interface MyData {
  sections: { what: string; rows: Record<string, string | number | boolean | null>[] }[];
}
const DAY = /^\d{4}-\d{2}-\d{2}T/;
const CODE = /^[A-Z][A-Z_]+$/;
const SIGNS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const safe = (text: string) => text.replace(/[&<>"']/g, (sign) => SIGNS[sign] ?? '');

function valueOf(m: Messages, value: string | number | boolean): string {
  if (typeof value === 'boolean') return value ? m.myData.yes : m.myData.no;
  if (typeof value === 'number') return new Intl.NumberFormat('en-IN').format(value);
  if (DAY.test(value)) return dateText(value);
  const role = (m.panel.role as Record<string, string>)[value];
  // A state as the program writes it: "DEMO_EXPIRED" reads "Demo expired".
  return role ?? (CODE.test(value) ? value[0] + value.slice(1).toLowerCase().replaceAll('_', ' ') : value);
}

/** A member's own data as one page that opens in every browser, on a phone too, and can be printed (V3-2; Phase 10.7). */
export function dataPage(m: Messages, data: MyData, locale: string, now: Date): string {
  const t = m.myData;
  const word = (list: Record<string, string>, key: string) => safe(list[key] ?? key);
  const lines = (row: MyData['sections'][number]['rows'][number]) =>
    Object.entries(row).flatMap(([key, value]) => (value === null || value === '' ? [] : [`<tr><th>${word(t.fields, key)}</th><td>${safe(valueOf(m, value))}</td></tr>`]));
  const parts = data.sections.map(({ what, rows }) => `<h2>${word(t.parts, what)} (${rows.length})</h2>${rows.map((row) => `<table>${lines(row).join('')}</table>`).join('')}`);
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(t.title)}</title><style>body{font-family:system-ui,sans-serif;color:#111827;max-width:760px;margin:0 auto;padding:24px 16px;line-height:1.5}h1{font-size:24px;margin:0}h2{font-size:18px;margin:32px 0 8px}p{color:#6b7280;margin:4px 0}table{width:100%;border-collapse:collapse;border:1px solid #e5e7eb;margin:0 0 12px}th,td{text-align:left;vertical-align:top;padding:8px 12px;border-top:1px solid #f1f3f5;font-size:14px;overflow-wrap:anywhere;white-space:pre-line}th{width:34%;color:#6b7280;font-weight:500}</style></head><body><h1>${safe(t.title)}</h1><p>${safe(fill(t.made, { d: dateText(now.toISOString()) }))}</p>${parts.join('')}</body></html>`;
}
