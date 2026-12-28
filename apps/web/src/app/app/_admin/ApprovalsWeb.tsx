'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { BAG } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { useMedia } from '../../../lib/useMedia';
import styles from './Approvals.module.css';
import { CHECK } from './DialogFrame';
import { MemberSearch, SearchHelp } from './ListTools';
import { LoadFailed } from '../../../components/LoadFailed';
import { flagTexts, isReady, waitedText, type WaitingRow, whenText } from './member-types';
import { ALERT, MemberCell, PIN } from './MemberRows';
import list from './Members.module.css';
import { CLOCK } from './MembersTop';
import { TickBox } from './TickBox';
import { useDecision, useTicked } from './useApprovals';
import { FIRST, useList } from './useList';

/** Computer: "Check these first" as cards with the reason, below them the table "Ready to approve" with tick boxes. */
export function ApprovalsWeb() {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const roomy = useMedia('(min-width: 1400px)');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [flaggedPlace, setFlaggedPlace] = useState(FIRST);
  const [readyPlace, setReadyPlace] = useState(FIRST);
  const flagged = useList<WaitingRow>('/admin/approvals?check=flagged', flaggedPlace, setFlaggedPlace);
  const ready = useList<WaitingRow>(`/admin/approvals?check=ready${q ? `&q=${encodeURIComponent(q)}` : ''}`, readyPlace, setReadyPlace);
  const reload = () => {
    void flagged.load();
    void ready.load();
  };
  const tick = useTicked(ready.items ?? [], isReady);
  const { ask, dialog } = useDecision(() => {
    tick.clear();
    reload();
  });
  const search = (next: string) => {
    setQ(next);
    setReadyPlace(FIRST);
  };

  if (!flagged.items || !ready.items) {
    return flagged.failed || ready.failed ? <LoadFailed onRetry={reload} /> : <SkeletonList rows={5} label={messages.common.loading} />;
  }
  const searching = text !== '' || q !== '';
  if (flagged.total === 0 && ready.total === 0 && !searching) return <EmptyState title={t.queueTitle} sub={t.queueSub} />;

  const go = (m: WaitingRow, small = false) => (
    <button type="button" className={small ? `${list.go} ${list.goSmall}` : list.go} aria-label={`${t.fullDetails}: ${m.fullName}`} onClick={() => ask({ kind: 'card', member: m })}>
      <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
    </button>
  );
  const decide = (m: WaitingRow, kind: 'approve' | 'reject') => ({
    'aria-label': `${t[kind]}: ${m.fullName}`,
    onClick: () => ask({ kind, member: m }),
  });

  return (
    <div className={`${list.page} ${styles.web}`}>
      {flagged.total > 0 ? (
        <section aria-label={t.checkFirst} className={styles.section}>
          <div className={styles.title}>
            <span className={`${styles.titleIcon} ${list.warn}`}>
              <Icon path={ALERT} size={18} />
            </span>
            <h2>{t.checkFirst}</h2>
            <span className={`${styles.count} ${list.warn}`}>{flagged.total}</span>
            <p>{t.checkFirstSub}</p>
          </div>
          <ul className={styles.flagged}>
            {flagged.items.map((m) => (
              <li key={m.id} className={styles.card}>
                <div className={styles.cardHead}>
                  <span className={`${list.avatar} ${styles.avatar}`} aria-hidden="true">
                    {initials(m.fullName)}
                  </span>
                  <div className={list.whoText}>
                    <h3 className={styles.name}>{m.fullName}</h3>
                    <p className={`${list.dot} ${list.warnText} ${styles.state}`}>{t.waitingLong}</p>
                  </div>
                  {go(m)}
                </div>
                <dl className={styles.boxes}>
                  {[
                    { icon: BAG, label: t.role, value: messages.panel.role[m.role] },
                    { icon: PIN, label: t.city, value: m.city ?? '—' },
                    { icon: CLOCK, label: t.registered, value: whenText(t, m.createdAt) },
                  ].map((b) => (
                    <div key={b.label} className={styles.box}>
                      <Icon path={b.icon} size={18} />
                      <div className={list.whoText}>
                        <dt>{b.label}</dt>
                        <dd>{b.value}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
                {flagTexts(t, m.flags).map((reason) => (
                  <p key={reason} className={styles.strip}>
                    <Icon path={ALERT} size={18} />
                    {reason}
                  </p>
                ))}
                <div className={styles.buttons}>
                  <Button variant="secondary" size="md" fullWidth {...decide(m, 'reject')}>
                    {t.reject}
                  </Button>
                  <Button size="md" fullWidth {...decide(m, 'approve')}>
                    {t.approve}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {/* The photo has no footer here; it comes only when there is more than one page. */}
          {flagged.pager.pages > 1 ? <ListFooter {...flagged.pager} /> : null}
        </section>
      ) : null}

      {ready.total > 0 || searching ? (
        <section aria-label={t.ready} className={list.panel}>
          <div className={styles.head}>
            <div className={styles.title}>
              <span className={`${styles.titleIcon} ${list.ok}`}>
                <Icon path={CHECK} size={18} />
              </span>
              <h2>{t.ready}</h2>
              <span className={`${styles.count} ${list.ok}`}>{ready.total}</span>
              {roomy ? <p>{t.readySub}</p> : null}
            </div>
            <div className={styles.headRight}>
              <span className={styles.selected} aria-live="polite">
                {tick.ticked.length > 0 ? fill(t.selected, { n: tick.ticked.length }) : ''}
              </span>
              <Button size="sm" className={styles.approveSelected} disabled={tick.ticked.length === 0} onClick={() => ask({ kind: 'together', members: tick.ticked })}>
                <Icon path={CHECK} size={15} strokeWidth={2.4} />
                {t.approveSelected}
              </Button>
              <MemberSearch text={text} q={q} placeholder={roomy ? t.searchPhWide : t.searchPh} className={styles.search} onText={setText} onSearch={search} />
            </div>
            <SearchHelp text={text} />
          </div>
          {ready.items.length === 0 ? (
            <div className={list.quiet}>
              <EmptyState
                title={t.noneTitle}
                sub={t.noneSub}
                action={
                  <Button
                    size="md"
                    onClick={() => {
                      setText('');
                      search('');
                    }}
                  >
                    {t.clear}
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              <table className={`${list.table} ${styles.table}`}>
                <thead>
                  <tr>
                    <th scope="col">
                      <button type="button" role="checkbox" aria-checked={tick.state} className={styles.all} onClick={tick.toggleAll}>
                        <TickBox size={20} />
                        {t.selectAll}
                      </button>
                    </th>
                    {[t.role, t.city, t.state.PENDING, t.action].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ready.items.map((m) => (
                    <tr key={m.id} className={tick.has(m) ? styles.on : undefined}>
                      <td>
                        <div className={list.who}>
                          <button type="button" role="checkbox" aria-checked={tick.has(m)} aria-label={`${t.select}: ${m.fullName}`} className={styles.tickButton} onClick={() => tick.toggle(m)}>
                            <TickBox size={20} />
                          </button>
                          <MemberCell member={m} />
                        </div>
                      </td>
                      <td>
                        <span className={list.role}>{messages.panel.role[m.role]}</span>
                      </td>
                      <td>
                        <span className={styles.city}>
                          {m.city ? <Icon path={PIN} size={16} /> : null}
                          <span>{m.city ?? '—'}</span>
                        </span>
                      </td>
                      <td>
                        <p className={styles.waited}>{waitedText(m.createdAt, locale)}</p>
                        <p className={list.whoMail}>{whenText(t, m.createdAt)}</p>
                      </td>
                      <td>
                        <div className={list.actions}>
                          <button type="button" className={list.open} {...decide(m, 'reject')}>
                            {t.reject}
                          </button>
                          <button type="button" className={`${list.open} ${styles.yes}`} {...decide(m, 'approve')}>
                            {t.approve}
                          </button>
                          {go(m, true)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className={list.foot}>
                <ListFooter {...ready.pager} />
              </div>
            </>
          )}
        </section>
      ) : null}
      {dialog}
    </div>
  );
}
