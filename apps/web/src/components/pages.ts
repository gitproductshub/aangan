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

export type PagerItem = 'gap' | { page: number; wideOnly: boolean };

/**
 * Page buttons of a panel list (design-reference/superadmin-members): 1 2 3 … 22; in the middle 1 … 9 10 11 … 22. Never
 * more than 5 places on a phone: there the far neighbour (`wideOnly`) is left out.
 */
export function pagerItems(page: number, pages: number): PagerItem[] {
  const show = (...list: number[]): PagerItem[] => list.map((n) => ({ page: n, wideOnly: false }));
  if (pages <= 5) return show(...Array.from({ length: pages }, (_, i) => i + 1));
  if (page <= 2) return [...show(1, 2, 3), 'gap', ...show(pages)];
  if (page >= pages - 1) return [...show(1), 'gap', ...show(pages - 2, pages - 1, pages)];
  const before: PagerItem = { page: page - 1, wideOnly: page !== 3 };
  const after: PagerItem = { page: page + 1, wideOnly: page !== pages - 2 };
  return [...show(1), ...(page > 3 ? (['gap'] as const) : []), before, ...show(page), after, ...(page < pages - 2 ? (['gap'] as const) : []), ...show(pages)];
}
