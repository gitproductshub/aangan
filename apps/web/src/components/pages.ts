export type PageItem = number | 'gap';

/**
 * Which page buttons to show. Up to 5 pages: all of them. More: first, the current one with its neighbours, last
 * (the neighbours are hidden on a phone by CSS, so the row always fits 360px).
 */
export function pageItems(current: number, total: number): PageItem[] {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  const items: PageItem[] = [1];
  const from = Math.max(2, current - 1);
  const to = Math.min(total - 1, current + 1);
  if (from > 2) items.push('gap');
  for (let n = from; n <= to; n++) items.push(n);
  if (to < total - 1) items.push('gap');
  items.push(total);
  return items;
}
