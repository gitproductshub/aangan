'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { cleanText, isEntryName, LIMITS, type ListKind } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Badge, Chip } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import settings from '../Settings.module.css';
import admin from './Admin.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import type { ListEntry } from './control-types';
import demo from './Demo.module.css';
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

function Entries({ kind, city }: { kind: ListKind; city?: string }) {
  const { messages, locale } = usePreferences();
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
}

/** Super Admin > Settings > Categories and cities (P1 Master data, V3-1; Phase 2.6). A city opens its areas. */
export function ListsScreen({ start }: { start: ListKind }) {
  const { messages } = usePreferences();
  const t = messages.lists;
  const [kind, setKind] = useState<ListKind>(start);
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
      <Entries key={kind} kind={kind} />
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
  return (
    <div className={demo.page}>
      <Link href="/app/settings/lists?show=cities" className={admin.back}>
        <Icon path={ICON.chevronLeft} size={18} />
        {t.kinds.CITY}
      </Link>
      {entry ? (
        <>
          <h2 className={admin.headName}>{fill(t.areasOf, { name: entry[locale] ?? entry.en })}</h2>
          <Entries kind="AREA" city={entry.id} />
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
