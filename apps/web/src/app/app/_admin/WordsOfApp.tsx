'use client';

import { LIMITS } from '@aangan/validation';
import { useCallback, useRef, useState } from 'react';
import { Chip } from '../../../components/Chip';
import { FieldBox } from '../../../components/FieldBox';
import { Icon } from '../../../components/icons';
import type { ListPager } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { fill, LOCALE_NAMES, LOCALES } from '../../../i18n/config';
import { NOTE, PEN, SEARCH } from '../../../lib/page-icons';
import content from '../_content/Content.module.css';
import { useRowsPerPage } from '../useRowsPerPage';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { type Column, ControlCard, ControlTable, RowButton, useControlTable } from './ControlTable';
import members from './Members.module.css';
import { isChanged, type OwnText, TEXT_GROUPS, type TextGroupId, type WordsFound } from './own-texts';
import styles from './OwnTexts.module.css';
import { TextDialog } from './TextDialog';
import { useRefresh } from './useRefresh';

type Row = OwnText & { id: string };

/** Aangan control > Words of the app (P1 "Translations edit (en / hi / gu)"; Phase 10.11): every word of the website and the panels, found by searching. */
export function WordsOfApp() {
  const { messages, locale } = usePreferences();
  const t = messages.ownTexts;
  const wide = useControlTable();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<TextGroupId | ''>('');
  const [only, setOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [found, setFound] = useState<WordsFound | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const { rows, choices, setRows } = useRowsPerPage();
  const latest = useRef(0);
  const asked = new URLSearchParams({ q: q.trim(), group, page: String(page), rows: String(rows), ...(only && { only: '1' }) }).toString();
  const load = useCallback(async () => {
    const mine = ++latest.current;
    // From the website itself: its words stand there, not on the server.
    const next = await fetch(`/app/settings/texts/words?${asked}`, { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<WordsFound>) : null))
      .catch(() => null);
    // Typed on meanwhile: a slower, older answer never replaces a newer one.
    if (mine !== latest.current) return;
    setFailed(!next);
    if (next) setFound(next);
  }, [asked]);
  useRefresh(load);
  const first = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const total = found?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / rows));
  const pager: ListPager = { page: Math.min(page, pages), pages, from: (page - 1) * rows + 1, to: Math.min(total, page * rows), total, onPage: setPage, rows, choices, onRows: first(setRows) };
  const items = found ? found.items.map((x) => ({ ...x, id: x.keys[0] ?? '' })) : null;
  const list = { items, failed, load, pager };
  const groups = [{ value: '', label: t.allGroups }, ...TEXT_GROUPS.map((value) => ({ value, label: t.groups[value] }))];
  const search = (
    <FieldBox className={`${members.search} ${styles.search}`}>
      <Icon path={SEARCH} size={17} />
      <input type="search" aria-label={t.search} placeholder={t.search} value={q} maxLength={LIMITS.search} autoComplete="off" enterKeyHint="search" onChange={(e) => first(setQ)(e.target.value)} />
    </FieldBox>
  );
  const filters = (
    <div className={content.filters}>
      <SelectBox className={content.select} label={t.group} text={groups.find((g) => g.value === group)?.label ?? ''} value={group} options={groups} onChange={(v) => first(setGroup)(v as TextGroupId | '')} />
      <Chip selected={only} onClick={() => first(setOnly)(!only)}>
        {found?.changed ? fill(t.onlyChangedN, { n: found.changed }) : t.onlyChanged}
      </Chip>
    </div>
  );
  const empty = { icon: only ? NOTE : SEARCH, title: only && !q ? t.noneChanged : t.nothing, sub: only && !q ? t.noneChangedSub : t.nothingSub };
  const badge = (x: Row) => (isChanged(x) ? <span className={styles.changed}>{t.changed}</span> : null);
  const columns: Column<Row>[] = LOCALES.map((l, i) => ({
    label: LOCALE_NAMES[l].label,
    ...(i > 0 && { width: 330 }),
    cell: (x: Row) => (
      <p lang={l} className={styles.cell}>
        {i === 0 ? badge(x) : null}
        {x.now[l]}
      </p>
    ),
  }));
  return (
    <>
      {wide ? (
        <ControlCard head={search} right={filters}>
          <ControlTable list={list} columns={columns} empty={empty} action={{ label: messages.admin.action, width: 120, cell: (x) => <RowButton text={t.change} name={x.now.en ?? ''} onClick={() => setEditing(x)} /> }} />
        </ControlCard>
      ) : (
        <ControlLines
          list={list}
          strip={
            <div className={styles.notes}>
              {search}
              {filters}
            </div>
          }
          empty={empty}
          onOpen={setEditing}
          line={(x) => ({
            mark: <Icon path={PEN} size={18} />,
            name: x.now[locale] ?? x.now.en ?? '',
            badge: isChanged(x) ? { tone: 'warn', text: t.changed } : undefined,
            // "Save" stands there more than once: the other languages say which one it is.
            sub: <p className={lines.small}>{LOCALES.filter((l) => l !== locale).map((l) => x.now[l]).join(' · ')}</p>,
          })}
        />
      )}
      {editing ? (
        <TextDialog
          area="APP"
          title={t.changeWords}
          line={{ id: editing.id, texts: [editing] }}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}
