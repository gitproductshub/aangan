/** Things in a PDF that can run something or carry another file; no paper of a property needs them. */
const ACTIVE = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA)\b/;

/** A PDF, whole, and without anything that runs (V5-24 "Files"). */
export function pdfIsSafe(file: Buffer): boolean {
  // A name may be written in code ("/J#61vaScript").
  const text = file.toString('latin1').replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return text.startsWith('%PDF-') && text.slice(-2048).includes('%%EOF') && !ACTIVE.test(text);
}
