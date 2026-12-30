/**
 * The backup codes as a file on the member's own device (owner, 23/12/2026). Made here in the browser at the one moment the
 * codes are shown: nothing is sent or stored on the server.
 */
export interface CodesFile {
  title: string;
  /** Lines under the title: what the codes are for, the date. */
  notes: string[];
  codes: string[];
}

/** The PDF is in English for everybody (see `codesPdf`). Here and not from en.ts: the login page must not load all of it. */
export const pdfTexts = (date: string, name: string) => ({
  title: `${name} backup codes`,
  notes: ['For login when your phone is lost. Each code works once.', `Made on ${date}. Do not show them to anyone.`],
});

export function codesText({ title, notes, codes }: CodesFile): string {
  // Windows line ends: every text program shows them right.
  return [title, ...notes, '', ...codes.map((c, i) => `${i + 1}. ${c}`), ''].join('\r\n');
}

const pdfText = (s: string) => `(${s.replace(/[\\()]/g, '\\$&')})`;

/**
 * One A5 page with the fonts every PDF reader has, so no PDF library is loaded. These fonts know only Latin letters: the
 * texts must be English (any other sign is left out).
 */
export function codesPdf({ title, notes, codes }: CodesFile): string {
  const latin = (s: string) => pdfText(s.replace(/[^\x20-\x7e]/g, ''));
  const page = [
    'BT',
    `/F2 18 Tf 40 545 Td ${latin(title)} Tj`,
    '/F1 10 Tf 0 -8 Td',
    ...notes.map((n) => `0 -16 Td ${latin(n)} Tj`),
    '/F3 15 Tf 0 -20 Td',
    ...codes.map((c, i) => `0 -28 Td ${latin(`${String(i + 1).padStart(2)}.  ${c}`)} Tj`),
    'ET',
  ].join('\n');
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> >>',
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`,
    font('Helvetica'),
    font('Helvetica-Bold'),
    font('Courier-Bold'),
  ];
  let pdf = '%PDF-1.4\n';
  const at = objects.map((o, i) => {
    const start = pdf.length;
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return start;
  });
  const xref = pdf.length;
  const table = at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('');
  return `${pdf}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

/** Hands a file to the browser's own download. */
export function saveFile(name: string, type: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once: some phones read the file a moment later.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
