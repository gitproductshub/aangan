'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { dateLine, feeText, propertyText, STATE_TONE } from '../_agreement/agreement-types';
import { PAPER } from '../_agreement/AgreementsScreen';
import enquiry from '../_enquiry/Enquiry.module.css';
import { useMember } from '../member-context';
import { Picture } from '../_property/Preview';
import { type Column, ControlCard, ControlTable, ControlTabs, NameCell, Nothing, useControlTable } from './ControlTable';
import look from './Listings.module.css';
import { MemberSearch, SearchHelp } from './ListTools';
import members from './Members.module.css';
import { type RecordLine, type RecordNumbers, type Stand, STANDS } from './record-types';
import styles from './Records.module.css';
import { FIRST, type Place, useList } from './useList';
import { useRefresh } from './useRefresh';

interface View {
  stand: Stand | null;
  text: string;
  q: string;
  /** Those of the test accounts instead of the real ones. */
  test: boolean;
  place: Place;
}
const START: View = { stand: null, text: '', q: '', test: false, place: FIRST };
/** Coming back from one record shows the same list (this tab of the browser, this login). */
let kept: { key: string; view: View } | null = null;

/** Super Admin > Agreements (V4-6; owner, 25/12/2026): every record for good, also when the property is deleted; found by its number, a name, email or phone. */
export function RecordsScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.records;
  const a = messages.agreement;
  const wide = useControlTable();
  const { id: key } = useMember();
  const [view, setView] = useState<View>(() => (kept?.key === key ? kept.view : START));
  useEffect(() => {
    kept = { key, view };
  }, [key, view]);
  const { stand, q, test } = view;
  const pick = (next: Partial<View>) => setView((v) => ({ ...v, place: FIRST, ...next }));
  const [numbers, setNumbers] = useState<RecordNumbers | null>(null);
  const load = useCallback(async () => {
    const res = await api<RecordNumbers>(`/admin/agreements/numbers${test ? '?test=1' : ''}`);
    if (res.ok) setNumbers(res.data);
  }, [test]);
  useRefresh(load);
  const filters = new URLSearchParams({ ...(stand && { stand }), ...(q && { q }), ...(test && { test: '1' }) }).toString();
  const list = useList<RecordLine>(`/admin/agreements${filters ? `?${filters}` : ''}`, view.place, (place) => setView((v) => ({ ...v, place })));

  const count = (value: Stand | 'all') => (numbers ? ` (${value === 'all' ? numbers.total : numbers[value]})` : '');
  const tabs = <ControlTabs label={a.which} value={stand ?? 'all'} options={(['all', ...STANDS] as const).map((value) => ({ value, label: `${t.stands[value]}${count(value)}` }))} onChange={(next) => pick({ stand: next === 'all' ? null : next })} />;
  const tests = (
    <button type="button" className={styles.tests} aria-pressed={test} onClick={() => pick({ test: !test })}>
      {t.tests}
    </button>
  );
  const search = <MemberSearch text={view.text} q={q} paper label={t.search} placeholder={t.search} className={wide ? styles.search : undefined} onText={(text) => setView((v) => ({ ...v, text }))} onSearch={(next) => pick({ q: next })} />;
  const help = <SearchHelp text={view.text} paper />;
  const state = (r: RecordLine) => <Badge tone={STATE_TONE[r.state]}>{a.states[r.state]}</Badge>;
  const empty = { icon: PAPER, title: t.none, sub: t.noneSub };

  if (wide) {
    const columns: Column<RecordLine>[] = [
      {
        label: a.glimpse,
        cell: (r) => (
          <NameCell
            square
            mark={
              <span className={enquiry.fill}>
                <Picture listing={{ ...r.property, typeId: null }} />
              </span>
            }
            name={propertyText(r.property, messages, locale)}
            sub={r.number}
          />
        ),
      },
      { label: t.from, width: 170, cell: (r) => <p className={styles.name}>{r.from}</p> },
      { label: t.to, width: 170, cell: (r) => <p className={styles.name}>{r.other}</p> },
      { label: a.fee, width: 130, cell: (r) => (r.terms ? feeText(r.terms, r.kind, a) : '—') },
      { label: messages.admin.status, width: 125, cell: state },
      { label: a.until, width: 140, cell: (r) => dateLine(r, a) },
    ];
    return (
      <ControlCard
        head={tabs}
        right={
          <div className={look.right}>
            {tests}
            {search}
          </div>
        }
      >
        {help}
        <ControlTable
          list={list}
          columns={columns}
          empty={empty}
          action={{
            label: messages.admin.action,
            width: 100,
            cell: (r) => (
              <Link href={`/app/agreements/${r.id}`} prefetch={false} className={`${members.open} ${look.openLink}`} aria-label={`${messages.admin.view}: ${r.number}`}>
                {messages.admin.view}
              </Link>
            ),
          }}
        />
      </ControlCard>
    );
  }
  return (
    <div className={members.page}>
      <div className={members.panel}>
        <div className={members.tools}>
          {tabs}
          {search}
          {help}
          {tests}
        </div>
        {!list.items ? (
          <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}</div>
        ) : list.items.length === 0 ? (
          <div className={look.empty}>
            <Nothing {...empty} />
          </div>
        ) : (
          <>
            <ul className={members.lines}>
              {list.items.map((r) => (
                <li key={r.id}>
                  <Link href={`/app/agreements/${r.id}`} prefetch={false} className={members.line}>
                    <span className={`${members.avatar} ${members.square}`} aria-hidden="true">
                      <span className={enquiry.fill}>
                        <Picture listing={{ ...r.property, typeId: null }} />
                      </span>
                    </span>
                    <span className={members.whoText}>
                      <span className={look.top}>
                        <span className={members.lineName}>{r.from}</span>
                        {state(r)}
                      </span>
                      <span className={styles.two}>
                        <Icon path={ICON.chevronRight} size={13} strokeWidth={2.4} />
                        <b>{r.other}</b>
                      </span>
                      <span className={look.where}>{propertyText(r.property, messages, locale)}</span>
                      <span className={look.where}>{[r.number, dateLine(r, a)].join('  ·  ')}</span>
                    </span>
                    <span className={members.go}>
                      <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className={members.foot}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
