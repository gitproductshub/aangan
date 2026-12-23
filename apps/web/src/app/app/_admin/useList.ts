'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ListPager } from '../../../components/ListFooter';
import { api } from '../../../lib/api';
import { useRowsPerPage } from '../useRowsPerPage';
import { useRefresh } from './useRefresh';

interface ListPage<T> {
  items: T[];
  total: number;
}
/** Where the list stands: the page number, and how the server finds that page (see apps/api/src/common/list-page.ts). */
export interface Place {
  page: number;
  at: string;
}
export const FIRST: Place = { page: 1, at: '' };

/** One page of a panel list: loads it, keeps it fresh, and gives <ListFooter> its page numbers and records per page. */
export function useList<T extends { id: string }>(path: string, place: Place, setPlace: (next: Place) => void) {
  const { rows, choices, setRows } = useRowsPerPage();
  const list = `${path}${path.includes('?') ? '&' : '?'}limit=${rows}`;
  const [shown, setShown] = useState<{ list: string; page: number; at: string; data: ListPage<T> } | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const { page, at } = place;
  const load = useCallback(async () => {
    const mine = ++latest.current;
    const res = await api<ListPage<T>>(at ? `${list}&${at}` : list);
    // A slower, older answer (typed on meanwhile) never replaces a newer one.
    if (mine !== latest.current) return;
    setFailed(!res.ok);
    if (!res.ok) return;
    // Everything on this page is gone meanwhile (decided, deleted): back to the start.
    if (res.data.items.length === 0 && page > 1) setPlace(FIRST);
    else setShown({ list, page, at, data: res.data });
    // setPlace only writes state, so it is left out here.
  }, [list, page, at]);
  useRefresh(load);
  // A question that was open while the search started keeps an older `load`: it must read the list that is on screen now.
  const newest = useRef(load);
  useEffect(() => {
    newest.current = load;
  }, [load]);

  const items = shown?.data.items ?? null;
  const total = shown?.data.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / rows));
  // The last page stays the last page when new rows come in while it is open.
  const pageOf = (p: Place) => (p.at === 'end=1' ? pages : Math.min(p.page, pages));
  const shownPage = shown ? pageOf(shown) : 1;
  const from = (shownPage - 1) * rows + 1;

  const onPage = (next: number) => {
    // Right after a new filter the old rows are still on screen: their place means nothing in the new list.
    if (!shown || shown.list !== list) return;
    const first = shown.data.items[0]?.id;
    const last = shown.data.items.at(-1)?.id;
    if (next <= 1) setPlace(FIRST);
    else if (next >= pages) setPlace({ page: pages, at: 'end=1' });
    else if (next > shownPage && last && next - shownPage <= 4) setPlace({ page: next, at: `cursor=${last}&skip=${next - shownPage - 1}` });
    else if (next < shownPage && first && shownPage - next <= 4) setPlace({ page: next, at: `cursor=${first}&back=1&skip=${shownPage - next - 1}` });
  };
  const pager: ListPager = {
    page: pageOf(place),
    pages,
    from,
    to: Math.min(total, from + (items?.length ?? 1) - 1),
    total,
    onPage,
    rows,
    choices,
    onRows: (n) => {
      setPlace(FIRST);
      setRows(n);
    },
  };
  return { items, total, failed, load: () => newest.current(), pager };
}
