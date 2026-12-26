import { cleanText, isIndianMobile, LIMITS } from '@aangan/validation';

/**
 * Contacts out of a file of the member, and his own data into an Excel file (P4 "contacts import", "Apna data Excel me download"; Phase 5.5). All of
 * it happens in the browser: the file itself is never sent to us.
 */
type Cell = string | number | null;
export interface Sheet {
  name: string;
  rows: Cell[][];
}
export interface Person {
  name: string;
  phone: string | null;
}

/** Opened, a sheet may be this big; more is no list of contacts. */
const MOST_BYTES = 30_000_000;
const MOST_ROWS = 20_000;
export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The people in an Excel file, a CSV or a contact file of a phone; null = the file cannot be read. */
export async function peopleIn(file: Blob): Promise<Person[] | null> {
  try {
    if (file.size > MOST_BYTES) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    // "PK": a zip, which an .xlsx is. "D0 CF 11 E0": the old .xls, which no browser reads.
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return peopleOf(await rowsOfBook(bytes));
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return null;
    const text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes);
    return /^\s*BEGIN:VCARD/i.test(text) ? peopleOfCards(text) : peopleOf(rowsOfText(text));
  } catch {
    return null;
  }
}

async function rowsOfBook(bytes: Uint8Array): Promise<string[][]> {
  const { strFromU8, unzipSync } = await import('fflate');
  let room = MOST_BYTES;
  const parts = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (!/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)) return false;
      room -= originalSize;
      return room >= 0;
    },
  });
  const read = (name: string) => (parts[name] ? new DOMParser().parseFromString(strFromU8(parts[name]), 'application/xml') : null);
  const all = (from: Document | Element, tag: string) => [...from.getElementsByTagNameNS('*', tag)];
  /** Without the small letters over Japanese words (`rPh`). */
  const words = (e: Element) => all(e, 't').filter((x) => x.parentElement?.localName !== 'rPh').map((x) => x.textContent ?? '').join('');
  const book = read('xl/sharedStrings.xml');
  const shared = book ? all(book, 'si').map(words) : [];
  const first = Object.keys(parts).filter((name) => name.includes('worksheets/')).sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
  const sheet = first ? read(first) : null;
  if (!sheet) return [];
  return all(sheet, 'row').slice(0, MOST_ROWS).map((row) => {
    const cells: string[] = [];
    for (const cell of all(row, 'c')) {
      const value = all(cell, 'v')[0]?.textContent ?? '';
      const type = cell.getAttribute('t');
      const text = type === 's' ? (shared[Number(value)] ?? '') : type === 'inlineStr' ? words(cell) : value;
      // A number may stand there as 9.8250111110000000E9.
      const at = columnOf(cell.getAttribute('r') ?? '') ?? cells.length;
      if (at < 100) cells[at] = !type || type === 'n' ? (text === '' ? '' : String(Number(text))) : text;
    }
    return Array.from(cells, (c) => c ?? '');
  });
}
/** "B7" = 1. */
function columnOf(place: string): number | null {
  const letters = /^[A-Z]+/.exec(place)?.[0];
  return letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : null;
}

/** CSV: comma, semicolon or tab; "a ""quoted"" cell, with a comma". */
export function rowsOfText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const head = clean.slice(0, clean.indexOf('\n') < 0 ? undefined : clean.indexOf('\n'));
  const by = ['\t', ';', ','].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const end = () => {
    row.push(cell);
    cell = '';
  };
  for (let i = 0; i < clean.length && rows.length < MOST_ROWS; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') cell += clean[++i];
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === by) end();
    else if (c === '\n') {
      end();
      rows.push(row);
      row = [];
    } else if (c !== '\r') cell += c;
  }
  end();
  rows.push(row);
  return rows;
}

/** The 10 digits, also of "+91 98250 11111", "098250-11111" or two numbers in one cell; null = no mobile number. */
export function mobileIn(text: string): string | null {
  for (const part of text.split(/[,;/|\n]|:::/)) {
    const digits = part.replace(/\D/g, '').replace(/^0+/, '');
    const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    if (isIndianMobile(ten)) return ten;
  }
  return null;
}
const nameFrom = (text: string): string => [...cleanText(text)].slice(0, LIMITS.fullName).join('').trim();
/** Without a name the number is the name; with neither it is nobody. */
const person = (name: string, phone: string | null): Person[] => (nameFrom(name) || phone ? [{ name: /[\p{L}\d]/u.test(name) ? nameFrom(name) : (phone ?? ''), phone }] : []).filter((p) => p.name !== '');

/** Which column holds the numbers is seen from what stands in it; the name is the first other column with words (first and last name go together). */
export function peopleOf(rows: string[][]): Person[] {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => i);
  const count = (i: number, test: (text: string) => boolean) => rows.filter((r) => test(r[i] ?? '')).length;
  const numbers = columns.map((i) => count(i, (text) => mobileIn(text) !== null));
  const phoneAt = numbers.indexOf(Math.max(...numbers));
  const phones = columns.filter((i) => (numbers[i] ?? 0) > 0);
  const isHead = (r: string[] | undefined) => r !== undefined && r.some((c) => /name|naam|नाम|નામ/i.test(c)) && r.every((c) => mobileIn(c) === null);
  const head = isHead(rows[0]) ? (rows[0] ?? []) : null;
  const named = (pattern: RegExp) => (head ? head.findIndex((c) => pattern.test(c.trim())) : -1);
  const one = named(/^(full |display |customer |contact )?name$|^naam$|^नाम$|^નામ$/i);
  const both = [named(/^(first|given) name$/i), named(/^(last|family) name$|^surname$/i)].filter((i) => i >= 0);
  const guess = columns.find((i) => !phones.includes(i) && count(i, (text) => /\p{L}{2}/u.test(text)) > rows.length / 2) ?? columns.find((i) => i !== phoneAt) ?? 0;
  const from = one >= 0 ? [one] : both.length > 0 ? both : [guess];
  return rows.slice(head ? 1 : 0).flatMap((r) => person(from.map((i) => r[i] ?? '').join(' '), phones.map((i) => mobileIn(r[i] ?? '')).find(Boolean) ?? null));
}

/** The contact file of a phone (vCard 2.1, 3 and 4). */
export function peopleOfCards(text: string): Person[] {
  // A long line goes on in the next one, after a space, or after "=" where it is quoted.
  const lines = text.replace(/\r\n/g, '\n').replace(/=\n(?=[^\n:;]*(=|\n))/g, '').replace(/\n[ \t]/g, '').split('\n');
  const people: Person[] = [];
  let card: { full: string; parts: string; phone: string | null } | null = null;
  for (const line of lines) {
    const at = line.indexOf(':');
    const [field = '', ...how] = line.slice(0, at).toUpperCase().split(';');
    const tag = field.replace(/^.*\./, '');
    const value = at < 0 ? '' : opened(line.slice(at + 1), how);
    if (tag === 'BEGIN') card = { full: '', parts: '', phone: null };
    if (!card) continue;
    if (tag === 'FN') card.full = value;
    // "Last;First;Middle;;"
    if (tag === 'N') card.parts = [1, 2, 0].map((i) => value.split(';')[i] ?? '').join(' ');
    if (tag === 'TEL') card.phone ??= mobileIn(value);
    if (tag === 'END') {
      people.push(...person(card.full || card.parts, card.phone));
      card = null;
    }
  }
  return people;
}
function opened(value: string, how: string[]): string {
  const plain = value.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
  if (!how.some((h) => h.includes('QUOTED-PRINTABLE'))) return plain;
  const bytes = [...value.matchAll(/=([0-9A-F]{2})|([^=])/gi)].flatMap(([, hex, letter]) => (hex ? [Number.parseInt(hex, 16)] : [...new TextEncoder().encode(letter)]));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

const xml = (text: string) =>
  text
    // Signs that no XML file may hold.
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
/** An Excel file. Words go in as words: "=1+1" that somebody wrote is never worked out. */
export async function bookOf(sheets: Sheet[]): Promise<Blob> {
  const { strToU8, zipSync } = await import('fflate');
  const start = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const kind = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const each = (text: (sheet: Sheet, n: number) => string) => sheets.map((sheet, i) => text(sheet, i + 1)).join('');
  const cell = (c: Cell, head: boolean) => (c === null || c === '' ? '<c/>' : typeof c === 'number' ? `<c><v>${c}</v></c>` : `<c t="inlineStr" s="${head ? 1 : 2}"><is><t xml:space="preserve">${xml(c)}</t></is></c>`);
  const files: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${kind}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${kind}.styles+xml"/>${each((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${kind}.worksheet+xml"/>`)}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${rels}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${office}"><sheets>${each((s, n) => `<sheet name="${xml(s.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31))}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${rels}">${each((_, n) => `<Relationship Id="rId${n}" Type="${office}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`,
  };
  sheets.forEach(({ rows }, i) => {
    const width = Math.max(1, ...rows.map((r) => r.length));
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${width}" width="24" customWidth="1"/></cols><sheetData>${rows.map((r, at) => `<row>${r.map((c) => cell(c, at === 0)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  const made = zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(start + text)])));
  return new Blob([made as Uint8Array<ArrayBuffer>], { type: XLSX });
}
/** Saves it on the phone or the computer. */
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
