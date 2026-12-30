import { cleanText } from '@aangan/validation';
import type { TargetLanguage } from './translation.types.js';

/** Our name as the locked texts write it. */
const NAME: Record<TargetLanguage, string> = { hi: 'आंगन', gu: 'આંગણ' };
/** Never translated: our name (put in by us afterwards), the places that are filled in later ({n}), email addresses and links. The part before the @ has an end (64 signs, as in every address), so that a long line of "+++" costs no time. */
const KEEP = /\bAangan\b|\{\w+\}|[\w.+-]{1,64}@[\w-]+\.[\w-]+(?:\.[\w-]+)*|https?:\/\/\S+/g;

const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Plain text -> HTML for the translator, with the parts to keep marked. */
export function toHtml(text: string): string {
  let html = '';
  let from = 0;
  for (const hit of text.matchAll(KEEP)) {
    html += `${escape(text.slice(from, hit.index))}<span translate="no">${escape(hit[0])}</span>`;
    from = hit.index + hit[0].length;
  }
  return html + escape(text.slice(from));
}

/** The translator's HTML -> plain text in our own spelling of the name. */
export function toText(html: string, target: TargetLanguage): string {
  // Cut at every "<", so no tag can be left over, however broken the answer is.
  const [start = '', ...rest] = html.split('<');
  const plain = [start, ...rest.map((part) => part.slice(part.indexOf('>') + 1))]
    .join('')
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]+));/gi, (all, dec?: string, hex?: string, name?: string) =>
      dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (SIGNS[(name ?? '').toLowerCase()] ?? all),
    );
  return cleanText(plain.replace(/\bAangan\b/g, NAME[target]));
}
