/**
 * Removes personal data and secrets from text that goes to logs or error reports (V5-24, CLAUDE.md section 20 point 3):
 * email addresses, phone numbers, one-time codes, long tokens and connection strings. The text stays readable enough
 * to find the bug.
 */
const RULES: [RegExp, string][] = [
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, '<url>'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>'],
  // Indian mobile numbers, also written with a space or dash in the middle ("98765 43210").
  [/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, '<phone>'],
  // Long random strings (tokens, keys, hashes): 24+ letters / digits / _ - in a row with at least one digit.
  [/\b(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}\b/g, '<token>'],
  [/\b\d{6}\b/g, '<code>'],
];

export function scrub(text: string): string {
  let out = text;
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  return out;
}
