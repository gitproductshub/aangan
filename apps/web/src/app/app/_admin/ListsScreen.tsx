'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { cleanText, isEntryName, LIMITS, type ListKind } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Badge, Chip } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import settings from '../Settings.module.css';
import admin from './Admin.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import { AddButton, type Column, ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import type { ListEntry } from './control-types';
import demo from './Demo.module.css';
import members from './Members.module.css';
import { ReasonDialog } from './ReasonDialog';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

const KINDS = ['PROPERTY', 'VENDOR', 'CITY'] as const;
const LANGUAGES = ['en', 'hi', 'gu'] as const;

/** The name in the three languages; Hindi and Gujarati may stay empty (then the English name is shown there). */
function EntryDialog({ entry, kind, city, onClose, onDone }: { entry?: ListEntry; kind: ListKind; city?: string; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.lists;
  const [names, setNames] = useState({ en: entry?.en ?? '', hi: entry?.hi ?? '', gu: entry?.gu ?? '' });
  const [touched, setTouched] = useState({ en: false, hi: false, gu: false });
  const ok = (l: (typeof LANGUAGES)[number]) => (l !== 'en' && cleanText(names[l]) === '') || isEntryName(names[l]);
  const changed = LANGUAGES.some((l) => cleanText(names[l]) !== (entry?.[l] ?? ''));
  return (
    <ReasonDialog
      title={entry ? t.editTitle : t.addTitle[kind]}
      sub={t.nameSub}
      button={messages.staff.save}
      noReason
      blocked={!LANGUAGES.every(ok) || !changed}
      send={() =>
        api(entry ? `/admin/lists/${entry.id}` : '/admin/lists', {
          method: 'POST',
          body: {
            en: names.en,
            ...(cleanText(names.hi) ? { hi: names.hi } : {}),
            ...(cleanText(names.gu) ? { gu: names.gu } : {}),
            ...(entry ? {} : { kind, ...(city ? { parentId: city } : {}) }),
          },
        })
      }
      onClose={onClose}
      onDone={onDone}
    >
      {LANGUAGES.map((l) => (
        <TextField
          key={l}
          label={t.language[l]}
          value={names[l]}
          maxLength={LIMITS.listName}
          autoComplete="off"
          onChange={(e) => setNames({ ...names, [l]: e.target.value })}
          onBlur={() => setTouched({ ...touched, [l]: true })}
          error={touched[l] && names[l] !== '' && !ok(l) ? messages.staff.nameHint : undefined}
        />
      ))}
    </ReasonDialog>
  );
}

const LIST = 'M9 6h11M9 12h11M9 18h11M5 6v.01M5 12v.01M5 18v.01';

/** The names of one list. `head`: what a computer shows on top of its card (tabs, or the name of the city). */
function Entries({ kind, city, head }: { kind: ListKind; city?: string; head: ReactNode }) {
  const { messages, locale } = usePreferences();
  const wide = useControlTable();
  const t = messages.lists;
  const toast = useToast();
  const [place, setPlace] = useState<Place>(FIRST);
  const [open, setOpen] = useState<{ entry?: ListEntry; what: 'edit' | 'show' } | null>(null);
  const list = useList<ListEntry>(`/admin/lists?kind=${kind}${city ? `&parentId=${city}` : ''}`, place, setPlace);
  const done = () => {
    setOpen(null);
    toast(messages.settings.saved);
    void list.load();
  };
  const nameOf = (e: ListEntry) => e[locale] ?? e.en;
  const dialogs = (
    <>
      {open?.what === 'edit' ? <EntryDialog entry={open.entry} kind={kind} city={city} onClose={() => setOpen(null)} onDone={done} /> : null}
      {open?.what === 'show' && open.entry ? (
        <ReasonDialog
          title={fill(open.entry.shown ? t.removeTitle : t.bringTitle, { name: nameOf(open.entry) })}
          sub={open.entry.shown ? t.removeSub : t.bringSub}
          button={open.entry.shown ? t.remove : t.bring}
          noReason
          danger={open.entry.shown}
          send={() => api(`/admin/lists/${open.entry?.id}/${open.entry?.shown ? 'remove' : 'back'}`, { method: 'POST' })}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      ) : null}
    </>
  );
  if (wide) {
    const c = messages.tables;
    const hasAreas = kind === 'CITY';
    const language = (l: (typeof LANGUAGES)[number], width: number): Column<ListEntry> => ({ label: c[l], width, cell: (e) => <span className={control.other}>{e[l] ?? '—'}</span> });
    const others = LANGUAGES.filter((l) => l !== locale);
    return (
      <>
        <ControlCard head={head} right={<AddButton text={t.addTitle[kind]} onClick={() => setOpen({ what: 'edit' })} />}>
          <ControlTable
            list={list}
            low
            empty={{ icon: LIST, title: t.none, sub: t.noneSub }}
            columns={[
              {
                label: c.kind[kind],
                cell: (e) => (
                  <NameCell
                    mark={initials(nameOf(e)).slice(0, 1)}
                    name={
                      <>
                        {nameOf(e)}
                        {e.shown ? null : (
                          <Badge tone="bad" className={members.dotted}>
                            {t.out}
                          </Badge>
                        )}
                      </>
                    }
                  />
                ),
              },
              ...others.map((l, i) => language(l, hasAreas ? 232 : i === 0 ? 320 : 312)),
              ...(hasAreas
                ? [
                    {
                      label: c.areas,
                      width: 160,
                      cell: (e: ListEntry) => (
                        <Link href={`/app/settings/lists/${e.id}`} className={control.link} aria-label={`${nameOf(e)}: ${fill(t.areas, { n: e.areas })}`}>
                          {fill(t.areas, { n: e.areas })}
                          <Icon path={ICON.chevronRight} size={14} strokeWidth={2.4} />
                        </Link>
                      ),
                    },
                  ]
                : []),
            ]}
            action={{
              label: messages.admin.action,
              width: 184,
              cell: (e) => (
                <>
                  <RowButton text={t.edit} name={nameOf(e)} onClick={() => setOpen({ entry: e, what: 'edit' })} />
                  <RowButton text={e.shown ? t.remove : t.bring} name={nameOf(e)} onClick={() => setOpen({ entry: e, what: 'show' })} />
                </>
              ),
            }}
          />
        </ControlCard>
        {dialogs}
      </>
    );
  }
  return (
    <>
      <Button className={demo.new} onClick={() => setOpen({ what: 'edit' })}>
        {t.addTitle[kind]}
      </Button>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={5} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <EmptyState title={t.none} sub={t.noneSub} />
      ) : (
        <>
          <ul className={`${settings.card} ${styles.entries}`}>
            {list.items.map((e) => {
              const text = (
                <span className={styles.entryText}>
                  <span className={styles.entryName}>
                    {nameOf(e)}
                    {e.shown ? null : <Badge tone="bad">{t.out}</Badge>}
                  </span>
                  <span className={demo.inviteSub}>
                    {LANGUAGES.filter((l) => l !== locale && e[l]).map((l) => e[l]).join(' · ')}
                    {kind === 'CITY' ? (
                      <span className={styles.entryAreas}>
                        {fill(t.areas, { n: e.areas })}
                        <Icon path={ICON.chevronRight} size={14} />
                      </span>
                    ) : null}
                  </span>
                </span>
              );
              return (
                <li key={e.id} className={styles.entry}>
                  {kind === 'CITY' ? (
                    <Link href={`/app/settings/lists/${e.id}`} className={styles.entryLink}>
                      {text}
                    </Link>
                  ) : (
                    text
                  )}
                  <span className={admin.smalls}>
                    <button type="button" className={admin.small} aria-label={`${t.edit}: ${nameOf(e)}`} onClick={() => setOpen({ entry: e, what: 'edit' })}>
                      {t.edit}
                    </button>
                    <button type="button" className={admin.small} aria-label={`${e.shown ? t.remove : t.bring}: ${nameOf(e)}`} onClick={() => setOpen({ entry: e, what: 'show' })}>
                      {e.shown ? t.remove : t.bring}
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <ListFooter {...list.pager} />
        </>
      )}
      {dialogs}
    </>
  );
}

/** Super Admin > Settings > Categories and cities (P1 Master data, V3-1; Phase 2.6). A city opens its areas. */
export function ListsScreen({ start }: { start: ListKind }) {
  const { messages } = usePreferences();
  const t = messages.lists;
  const [kind, setKind] = useState<ListKind>(start);
  const wide = useControlTable();
  const tabs = <OptionGroup compact label={t.title} value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: t.kinds[k] }))} />;
  if (wide) {
    return (
      <div className={`${members.page} ${control.page}`}>
        <BackToSettings />
        <Entries key={kind} kind={kind} head={tabs} />
      </div>
    );
  }
  return (
    <div className={demo.page}>
      <BackToSettings />
      <div role="group" aria-label={t.title} className={styles.kinds}>
        {KINDS.map((k) => (
          <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>
            {t.kinds[k]}
          </Chip>
        ))}
      </div>
      <Entries key={kind} kind={kind} head={null} />
    </div>
  );
}

/** The areas (vistar) of one city. */
export function AreasScreen({ city }: { city: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.lists;
  const [entry, setEntry] = useState<ListEntry | null>(null);
  const [state, setState] = useState<'ok' | 'failed' | 'gone'>('ok');
  const load = useCallback(async () => {
    const res = await api<ListEntry>(`/admin/lists/${encodeURIComponent(city)}`);
    if (res.ok) setEntry(res.data);
    setState(res.ok ? 'ok' : res.status === 404 || res.status === 400 ? 'gone' : 'failed');
  }, [city]);
  useRefresh(load);
  const wide = useControlTable();
  const title = entry ? fill(t.areasOf, { name: entry[locale] ?? entry.en }) : '';
  return (
    <div className={wide ? `${members.page} ${control.page}` : demo.page}>
      <Link href="/app/settings/lists?show=cities" className={admin.back}>
        <Icon path={ICON.chevronLeft} size={18} />
        {t.kinds.CITY}
      </Link>
      {entry ? (
        <>
          {wide ? null : <h2 className={admin.headName}>{title}</h2>}
          <Entries kind="AREA" city={entry.id} head={<h2 className={control.title}>{title}</h2>} />
        </>
      ) : state === 'failed' ? (
        <LoadFailed onRetry={() => void load()} />
      ) : state === 'gone' ? (
        <EmptyState title={t.gone} />
      ) : (
        <SkeletonList rows={5} label={messages.common.loading} />
      )}
    </div>
  );
}
