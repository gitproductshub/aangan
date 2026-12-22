const two = (n: number) => String(n).padStart(2, '0');

/** Every date in the product, in all three languages: "17/12/2026" (owner rule 22/12/2026, CLAUDE.md section 3). */
export function dateText(iso: string): string {
  const at = new Date(iso);
  return `${two(at.getDate())}/${two(at.getMonth() + 1)}/${at.getFullYear()}`;
}

/** "09:42", 24 hours. */
export function timeText(iso: string): string {
  const at = new Date(iso);
  return `${two(at.getHours())}:${two(at.getMinutes())}`;
}
