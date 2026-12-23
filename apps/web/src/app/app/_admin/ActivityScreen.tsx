'use client';

import { useState } from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { timeText } from '../../../lib/date';
import { useMedia } from '../../../lib/useMedia';
import { actionText, byDay, detailLines } from './audit-text';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import type { AuditPerson, AuditRow } from './control-types';
import demo from './Demo.module.css';
import { FILTER, MemberSearch, SearchHelp } from './ListTools';
import members from './Members.module.css';
import { dayText } from './member-types';
import { FIRST, type Place, useList } from './useList';

const GROUPS = ['all', 'members', 'demo', 'settings', 'team', 'accounts'] as const;
type Group = (typeof GROUPS)[number];

/** Super Admin > Settings > "Who changed what" (P1 Security): the days as headings; on a phone a tap shows the details. */
export function ActivityScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.activity;
  const wide = useMedia('(min-width: 1200px)');
  const [group, setGroup] = useState<Group>('all');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [place, setPlace] = useState<Place>(FIRST);
  const [opened, setOpened] = useState<string | null>(null);
  const query = new URLSearchParams({ ...(group === 'all' ? {} : { group }), ...(q ? { q } : {}) }).toString();
  const list = useList<AuditRow>(`/admin/audit${query ? `?${query}` : ''}`, place, setPlace);
  const person = (p: AuditPerson) => `${p.fullName} (${messages.panel.role[p.role]})`;
  const who = (row: AuditRow) => (row.by ? person(row.by) : t.self);
  const days = byDay(list.items ?? []);

  const details = (row: AuditRow) =>
    detailLines(messages, row, locale).map((line) => (
      <span key={line} className={styles.detail}>
        {line}
      </span>
    ));
  const line = (row: AuditRow) => {
    const more = row.facts.length > 0 || row.reason !== null;
    const open = opened === row.id;
    const body = (
      <>
        <span className={styles.entryText}>
          <span className={styles.entryWhat}>{actionText(messages, row.action)}</span>
          {row.on ? <span className={styles.entryOn}>{person(row.on)}</span> : null}
          <span className={styles.entryBy}>
            {timeText(row.at)} · {row.by ? fill(t.byName, { name: row.by.fullName }) : t.self}
          </span>
          {open ? details(row) : null}
        </span>
        {more ? <Icon path={ICON.chevronDown} size={18} /> : null}
      </>
    );
    return more ? (
      <button type="button" className={styles.entry} aria-expanded={open} onClick={() => setOpened(open ? null : row.id)}>
        {body}
      </button>
    ) : (
      <div className={styles.entry}>{body}</div>
    );
  };

  return (
    <div className={demo.page}>
      <BackToSettings />
      <div className={members.panel}>
        <div className={members.tools}>
          <div className={`${members.filterRow} ${styles.filters}`}>
            <MemberSearch
              text={text}
              q={q}
              placeholder={t.searchPh}
              onText={setText}
              onSearch={(next) => {
                setPlace(FIRST);
                setQ(next);
              }}
            />
            <SelectBox
              label={t.group}
              text={t.groups[group]}
              icon={FILTER}
              value={group}
              options={GROUPS.map((g) => ({ value: g, label: t.groups[g] }))}
              onChange={(g) => {
                setPlace(FIRST);
                setGroup(g as Group);
              }}
            />
          </div>
          <SearchHelp text={text} />
        </div>
        {!list.items ? (
          <div className={members.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={6} label={messages.common.loading} />}</div>
        ) : list.items.length === 0 ? (
          <div className={members.quiet}>
            <EmptyState title={t.none} sub={t.noneSub} />
          </div>
        ) : (
          <>
            {wide ? (
              <table className={`${members.table} ${styles.log}`}>
                <thead>
                  <tr>
                    {[t.time, t.what, t.on, t.by, t.more].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                {days.map((d) => (
                  <tbody key={d.day}>
                    <tr>
                      <th colSpan={5} scope="rowgroup" className={styles.dayHead}>
                        {dayText(messages.admin, d.rows[0]?.at ?? '')}
                      </th>
                    </tr>
                    {d.rows.map((row) => (
                      <tr key={row.id}>
                        <td>{timeText(row.at)}</td>
                        <td className={styles.strong}>{actionText(messages, row.action)}</td>
                        <td>{row.on ? person(row.on) : row.action.startsWith('account.') || row.action === 'auth.register' ? t.own : '—'}</td>
                        <td>{who(row)}</td>
                        <td className={styles.more}>{details(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            ) : (
              days.map((d) => (
                <section key={d.day} className={styles.day}>
                  <h2 className={styles.dayTitle}>{dayText(messages.admin, d.rows[0]?.at ?? '')}</h2>
                  <ul className={members.lines}>
                    {d.rows.map((row) => (
                      <li key={row.id}>{line(row)}</li>
                    ))}
                  </ul>
                </section>
              ))
            )}
            <div className={members.foot}>
              <ListFooter {...list.pager} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
