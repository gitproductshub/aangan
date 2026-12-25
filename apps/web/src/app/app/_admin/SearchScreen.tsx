'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { ListKind } from '@aangan/validation';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import type { Locale } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { useMember } from '../member-context';
import { ListingLines } from './ListingsScreen';
import type { AdminListingLine } from './listing-types';
import { INVITE_TONE, type InviteRow, inviteText } from './demo-types';
import { MemberSearch, SearchHelp } from './ListTools';
import { MemberLines, PIN } from './MemberRows';
import members from './Members.module.css';
import { type MemberListRow, stateLabel, STATE_TONE } from './member-types';
import styles from './Search.module.css';
import { keepSearch, keptSearch, SEARCH_KINDS, type SearchKind, type SearchView } from './search-kept';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

interface Names {
  en: string;
  hi: string | null;
  gu: string | null;
}
interface TeamHit {
  id: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'STAFF';
  email: string;
  open: boolean;
}
interface ListHit extends Names {
  id: string;
  kind: ListKind;
  shown: boolean;
  city: ({ id: string } & Names) | null;
}

const TICKET = 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z';
const TAG = 'M4 6h7l9 9l-6 6l-9-9zM8 9v.01';
const nameIn = (locale: Locale, n: Names) => n[locale] ?? n.en;

/** One result: what it is at the left, its name, what kind and a short note; the whole line opens it. */
function Hit({ href, sign, name, kind, note, state }: { href: string; sign: ReactNode; name: string; kind: string; note?: string | null; state?: ReactNode }) {
  return (
    <li>
      <Link href={href} className={`${members.line} ${styles.hit}`}>
        <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
          {sign}
        </span>
        <span className={members.whoText}>
          <span className={members.lineName}>{name}</span>
          <span className={members.lineSub}>
            <span className={members.lineRole}>{kind}</span>
            {note ? <span className={styles.note}>{note}</span> : null}
          </span>
          {state ? <span className={styles.state}>{state}</span> : null}
        </span>
        <span className={members.go}>
          <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
        </span>
      </Link>
    </li>
  );
}

/** One page of one kind of result. */
function Results<T extends { id: string }>({ kind, q, children }: { kind: SearchKind; q: string; children: (items: T[]) => ReactNode }) {
  const { messages } = usePreferences();
  const [place, setPlace] = useState<Place>(FIRST);
  const list = useList<T>(`/admin/search/${kind}?q=${encodeURIComponent(q)}`, place, setPlace);
  if (!list.items) return list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  if (list.items.length === 0) return <EmptyState title={messages.search.none} sub={messages.search.noneSub} />;
  return (
    <>
      {children(list.items)}
      <ListFooter {...list.pager} />
    </>
  );
}

function Found({ kind, q }: { kind: SearchKind; q: string }) {
  const { messages, locale } = usePreferences();
  const router = useRouter();
  const t = messages.admin;
  const lines = (items: ReactNode) => <ul className={members.lines}>{items}</ul>;
  if (kind === 'members') {
    return (
      <Results<MemberListRow> kind={kind} q={q}>
        {(items) => (
          <MemberLines
            members={items}
            third={(m) => (
              <span className={`${members.dot} ${members[`${STATE_TONE[m.status]}Text`]}`}>{stateLabel(t, m, locale)}</span>
            )}
            onOpen={(m) => router.push(`/app/members/${m.id}`)}
          />
        )}
      </Results>
    );
  }
  if (kind === 'listings') {
    return (
      <Results<AdminListingLine> kind={kind} q={q}>
        {(items) => <ListingLines listings={items} />}
      </Results>
    );
  }
  if (kind === 'team') {
    return (
      <Results<TeamHit> kind={kind} q={q}>
        {(items) =>
          lines(
            items.map((p) => (
              <Hit
                key={p.id}
                href={p.role === 'STAFF' ? '/app/settings/staff' : '/app/settings/team'}
                sign={initials(p.fullName)}
                name={p.fullName}
                kind={messages.panel.role[p.role]}
                note={p.email}
                state={p.open ? null : <Badge tone="bad">{messages.team.closed}</Badge>}
              />
            )),
          )
        }
      </Results>
    );
  }
  if (kind === 'invites') {
    return (
      <Results<InviteRow> kind={kind} q={q}>
        {(items) =>
          lines(
            items.map((i) => (
              <Hit
                key={i.id}
                href="/app/settings/demo?tab=invites"
                sign={<Icon path={TICKET} size={20} />}
                name={inviteText(i.code)}
                kind={messages.panel.role[i.role]}
                note={i.note}
                state={<Badge tone={INVITE_TONE[i.state]}>{messages.demo.inviteState[i.state]}</Badge>}
              />
            )),
          )
        }
      </Results>
    );
  }
  const place: Record<ListKind, (e: ListHit) => string> = {
    PROPERTY: () => '/app/settings/lists',
    VENDOR: () => '/app/settings/lists?show=vendors',
    CITY: (e) => `/app/settings/lists/${e.id}`,
    AREA: (e) => `/app/settings/lists/${e.city?.id ?? ''}`,
  };
  return (
    <Results<ListHit> kind={kind} q={q}>
      {(items) =>
        lines(
          items.map((e) => (
            <Hit
              key={e.id}
              href={place[e.kind](e)}
              sign={<Icon path={e.kind === 'CITY' || e.kind === 'AREA' ? PIN : TAG} size={20} />}
              name={nameIn(locale, e)}
              kind={messages.search.listKind[e.kind]}
              note={e.city ? nameIn(locale, e.city) : null}
              state={e.shown ? null : <Badge tone="bad">{messages.lists.out}</Badge>}
            />
          )),
        )
      }
    </Results>
  );
}

/**
 * Super Admin's global search (P1 Dashboard; Phase 2.7): one box for members (name, email, full phone, RERA number),
 * their listings (type, area, owner), Super Admins and staff, demo invites, categories and cities. The kinds that found something stand as tabs with their
 * number; the first one is open.
 */
export function SearchScreen() {
  const { messages } = usePreferences();
  const t = messages.search;
  const adminId = useMember().id;
  const [view, setView] = useState<SearchView>(() => keptSearch(adminId));
  const [fresh] = useState(view.text === '');
  const [counts, setCounts] = useState<{ q: string; found: Record<SearchKind, number> } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => keepSearch(adminId, view), [adminId, view]);

  const { q } = view;
  const load = useCallback(async () => {
    if (!q) return;
    const res = await api<Record<SearchKind, number>>(`/admin/search?q=${encodeURIComponent(q)}`);
    setFailed(!res.ok);
    // Typed on meanwhile: an older answer has another `q` and is not shown.
    if (res.ok) setCounts((now) => (now?.q === q && SEARCH_KINDS.every((k) => now.found[k] === res.data[k]) ? now : { q, found: res.data }));
  }, [q]);
  useRefresh(load);

  const found = counts?.q === q ? counts.found : null;
  const kind = view.kind ?? SEARCH_KINDS.find((k) => (found?.[k] ?? 0) > 0) ?? null;
  return (
    <div className={styles.page}>
      <MemberSearch text={view.text} q={q} label={t.title} placeholder={t.placeholder} autoFocus={fresh} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => setView((v) => ({ ...v, q: next, kind: null }))} />
      <SearchHelp text={view.text} />
      {!q ? (
        <EmptyState title={t.startTitle} sub={t.startSub} />
      ) : !found ? (
        failed ? (
          <LoadFailed onRetry={() => void load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : kind === null ? (
        <EmptyState title={t.none} sub={t.noneSub} />
      ) : (
        <>
          <div role="group" aria-label={t.title} className={members.tabs}>
            {SEARCH_KINDS.filter((k) => found[k] > 0 || k === kind).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} className={members.tab} onClick={() => setView((v) => ({ ...v, kind: k }))}>
                {t.kinds[k]}
                <span className={members.tabCount}>{found[k]}</span>
              </button>
            ))}
          </div>
          <div className={styles.results}>
            <Found key={`${kind} ${q}`} kind={kind} q={q} />
          </div>
        </>
      )}
    </div>
  );
}
