'use client';

import { REVIEW_STATES, type ReviewState } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import type { BadgeTone } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { STAR } from '../../../lib/page-icons';
import { initials } from '../../../lib/panel-nav';
import { ControlLines } from '../_admin/ControlLines';
import lines from '../_admin/ControlLines.module.css';
import { type Column, ControlCard, ControlTable, NameCell, RowButton, TICK, useControlTable } from '../_admin/ControlTable';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import members from '../_admin/Members.module.css';
import { ReasonDialog } from '../_admin/ReasonDialog';
import records from '../_admin/Records.module.css';
import { FIRST, type Place, useList } from '../_admin/useList';
import { useOpenItem } from '../_admin/useOpenItem';
import { useRefresh } from '../_admin/useRefresh';
import enquiry from '../_enquiry/Enquiry.module.css';
import tickets from '../_tickets/Tickets.module.css';
import styles from './Reviews.module.css';

/** One line of GET /admin/reviews. */
interface Review {
  id: string;
  words: string;
  state: ReviewState;
  at: string;
  stars: number;
  shop: { memberId: string; name: string };
  from: { memberId: string; name: string };
  reason: string | null;
}
const TONE: Record<ReviewState, BadgeTone> = { WAITING: 'warn', SHOWN: 'ok', REFUSED: 'bad' };

function Stars({ n }: { n: number }) {
  const t = usePreferences().messages.reviews;
  return (
    <span className={styles.stars} role="img" aria-label={fill(t.starsN, { n })}>
      <Icon path={STAR} size={15} />
      {n}
    </span>
  );
}

/** "Reviews" (P1; Phase 10.10): what customers write about a shop. Nobody reads it before Super Admin says yes; he can change his mind at any time. */
export function ReviewsScreen({ open }: { open?: string }) {
  const { messages } = usePreferences();
  const { reviews: t } = messages;
  const wide = useControlTable();
  const toast = useToast();
  const [view, setView] = useState<ReviewState>('WAITING');
  const [test, setTest] = useState(false);
  const [place, setPlace] = useState<Place>(FIRST);
  const [numbers, setNumbers] = useState<Record<ReviewState, number> | null>(null);
  const [shown, setShown] = useState<Review | null>(null);
  const [refusing, setRefusing] = useState<Review | null>(null);
  const [showing, setShowing] = useState<Review | null>(null);
  useOpenItem<Review>(open ? `/admin/reviews?state=WAITING&only=${encodeURIComponent(open)}` : null, setShown);
  const load = useCallback(async () => {
    const res = await api<Record<ReviewState, number>>(`/admin/reviews/numbers${test ? '?test=1' : ''}`);
    if (res.ok) setNumbers(res.data);
  }, [test]);
  useRefresh(load);
  const list = useList<Review>(`/admin/reviews?state=${view}${test ? '&test=1' : ''}`, place, setPlace);
  const again = () => {
    void load();
    void list.load();
  };
  const done = (text: string) => {
    toast(text);
    setRefusing(null);
    setShowing(null);
    setShown(null);
    again();
  };
  const tabs = (
    <div role="group" aria-label={t.title} className={members.tabs}>
      {REVIEW_STATES.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          className={members.tab}
          onClick={() => {
            setView(v);
            setPlace(FIRST);
          }}
        >
          {t.views[v]}
          {v === 'WAITING' && numbers ? <span className={members.tabCount}>{numbers.WAITING}</span> : null}
        </button>
      ))}
    </div>
  );
  const tests = (
    <button
      type="button"
      className={records.tests}
      aria-pressed={test}
      onClick={() => {
        setTest(!test);
        setPlace(FIRST);
      }}
    >
      {messages.records.tests}
    </button>
  );
  const none = t.none[view];
  const empty = { icon: view === 'WAITING' ? TICK : STAR, good: view === 'WAITING', title: none[0] ?? '', sub: none[1] };
  const member = (m: { memberId: string; name: string }) => (
    <Link href={`/app/members/${m.memberId}`} className={enquiry.cellLink} prefetch={false}>
      {m.name}
    </Link>
  );
  const card = shown ? (
    <InfoCard
      mark={<Icon path={STAR} size={22} />}
      name={shown.shop.name}
      under={<StateLine tone={TONE[shown.state]} text={t.views[shown.state]} />}
      facts={
        <>
          <Fact label={t.stars}>
            <Stars n={shown.stars} />
          </Fact>
          <Fact label={t.shop}>{member(shown.shop)}</Fact>
          <Fact label={t.by}>{member(shown.from)}</Fact>
          <Fact label={t.since}>{dateText(shown.at)}</Fact>
          {shown.reason ? <Fact label={t.why}>{shown.reason}</Fact> : null}
        </>
      }
      buttons={[
        ...(shown.state === 'REFUSED'
          ? []
          : [
              <Button key="no" variant="secondary" fullWidth onClick={() => setRefusing(shown)}>
                {t.refuse}
              </Button>,
            ]),
        ...(shown.state === 'SHOWN'
          ? []
          : [
              <Button key="yes" fullWidth onClick={() => setShowing(shown)}>
                {t.show}
              </Button>,
            ]),
      ]}
      text={<p className={styles.words}>{shown.words}</p>}
      onClose={() => setShown(null)}
    />
  ) : null;
  const dialogs = (
    <>
      {card}
      {showing ? (
        <ReasonDialog
          title={fill(t.showTitle, { name: showing.shop.name })}
          sub={t.showSub}
          button={t.show}
          noReason
          send={() => api(`/admin/reviews/${showing.id}/show`, { method: 'POST', body: { words: showing.words } })}
          onClose={() => setShowing(null)}
          onDone={() => done(t.shown)}
        >
          <p className={styles.words}>{showing.words}</p>
        </ReasonDialog>
      ) : null}
      {refusing ? (
        <ReasonDialog
          title={t.refuseTitle}
          sub={t.refuseSub}
          button={t.refuse}
          danger
          send={(reason) => api(`/admin/reviews/${refusing.id}/refuse`, { method: 'POST', body: { words: refusing.words, reason } })}
          onClose={() => setRefusing(null)}
          onDone={() => done(t.refused)}
        >
          <p className={styles.words}>{refusing.words}</p>
        </ReasonDialog>
      ) : null}
    </>
  );

  if (wide) {
    const columns: Column<Review>[] = [
      { label: t.shop, width: 250, cell: (r) => <NameCell mark={initials(r.shop.name)} name={member(r.shop)} sub={<Stars n={r.stars} />} /> },
      {
        label: t.words,
        cell: (r) => (
          <div className={styles.cell}>
            <p>{r.words}</p>
            {r.reason ? (
              <span>
                {t.why}: {r.reason}
              </span>
            ) : null}
          </div>
        ),
      },
      { label: t.by, width: 180, cell: (r) => member(r.from) },
      { label: t.since, width: 110, cell: (r) => dateText(r.at) },
    ];
    return (
      <div className={tickets.page}>
        <ControlCard head={tabs} right={tests}>
          <ControlTable
            list={list}
            columns={columns}
            action={{
              label: messages.admin.action,
              width: 230,
              cell: (r) => (
                <div className={styles.buttons}>
                  {r.state === 'SHOWN' ? null : <RowButton text={t.show} name={r.shop.name} onClick={() => setShowing(r)} />}
                  {r.state === 'REFUSED' ? null : <RowButton text={t.refuse} name={r.shop.name} onClick={() => setRefusing(r)} />}
                </div>
              ),
            }}
            empty={empty}
          />
        </ControlCard>
        {dialogs}
      </div>
    );
  }
  return (
    <div className={tickets.page}>
      {tabs}
      {tests}
      <ControlLines
        list={list}
        onOpen={setShown}
        line={(r) => ({
          mark: initials(r.shop.name),
          name: r.shop.name,
          sub: (
            <p className={lines.sub}>
              <Stars n={r.stars} /> · {dateText(r.at)}
            </p>
          ),
          third: <p className={tickets.third}>{r.words}</p>,
        })}
        empty={empty}
      />
      {dialogs}
    </div>
  );
}
