'use client';

import { MOST_NEEDS, searchMore } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Tag } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { priceText, rupees } from '../../../lib/money';
import { Nothing } from '../_admin/ControlTable';
import { SEARCH } from '../_admin/ListTools';
import { PIN } from '../_admin/MemberRows';
import { FIRST, type Place, useList } from '../_admin/useList';
import { moreAnswers } from '../_find/find-types';
import find from '../_find/Find.module.css';
import { AskCard } from '../_property/AskCard';
import { placeOf, titleOf, typeIcon } from '../_property/property-types';
import { useMember } from '../member-context';
import styles from './Help.module.css';
import { helpWrong, type Need, seeInSearch, wishOf } from './help-types';

/** "My requirements" (P5 Kharidna, Common p3): said once; every card tells how many properties fit now and opens them in the search. */
export function NeedsScreen() {
  const { messages } = usePreferences();
  const t = messages.help.need;
  const { id: memberId } = useMember();
  const toast = useToast();
  const [open, setOpen] = useState(true);
  const [place, setPlace] = useState<Place>(FIRST);
  const [closing, setClosing] = useState<Need | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useList<Need>(open ? '/requirements' : '/requirements?closed=1', place, setPlace);
  const full = open && list.total >= MOST_NEEDS;
  const turn = async (need: Need, to: boolean): Promise<string | null> => {
    setBusy(true);
    const res = await api(`/requirements/${need.id}/open`, { method: 'POST', body: { open: to } });
    setBusy(false);
    if (!res.ok) return helpWrong(res.error.code, messages.help.wrong, MOST_NEEDS);
    toast(to ? t.openDone : t.closedDone);
    void list.load();
    return null;
  };
  const reopen = async (need: Need) => {
    const wrong = await turn(need, true);
    if (wrong) toast(wrong);
  };
  const add = (
    <Link href="/app/requirements/add" className={find.goFind}>
      {t.add}
    </Link>
  );
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div className={styles.tabs}>
          <OptionGroup
            label={t.which}
            look="tabs"
            options={[
              { value: 'open', label: t.open },
              { value: 'closed', label: t.closed },
            ]}
            value={open ? 'open' : 'closed'}
            onChange={(next) => {
              setPlace(FIRST);
              setOpen(next === 'open');
            }}
          />
        </div>
        {full ? <p className={styles.quiet}>{fill(messages.help.wrong.FULL, { n: MOST_NEEDS })}</p> : list.items?.length || !open ? add : null}
      </div>
      {!list.items ? (
        list.failed ? (
          <LoadFailed onRetry={() => void list.load()} />
        ) : (
          <SkeletonList rows={3} label={messages.common.loading} />
        )
      ) : list.items.length === 0 ? (
        <div className={`${find.card} ${find.none}`}>
          <Nothing icon={SEARCH} title={open ? t.none : t.noneClosed} sub={open ? t.noneSub : undefined} />
          {open ? add : null}
        </div>
      ) : (
        <>
          <ul className={styles.needs}>
            {list.items.map((need) => (
              <NeedCard key={need.id} need={need}>
                {need.found === null ? null : (
                  <Link href="/app/find" className={need.found > 0 ? styles.fits : `${styles.fits} ${styles.fitsNone}`} onClick={() => seeInSearch(memberId, need, need.found === 0)}>
                    <b>{need.found > 0 ? fill(t.fits, { n: need.found }) : t.fitsNone}</b>
                    <span>{need.found > 0 ? t.see : t.seeSome}</span>
                    <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
                  </Link>
                )}
                <div className={styles.needActs}>
                  {need.open ? (
                    <>
                      <Link href={`/app/requirements/${need.id}`} className={styles.small}>
                        {t.edit}
                      </Link>
                      <button type="button" className={styles.small} onClick={() => setClosing(need)}>
                        {t.close}
                      </button>
                    </>
                  ) : (
                    <button type="button" className={styles.small} disabled={busy} onClick={() => void reopen(need)}>
                      {t.reopen}
                    </button>
                  )}
                </div>
              </NeedCard>
            ))}
          </ul>
          <div className={find.foot}>
            <ListFooter {...list.pager} />
          </div>
        </>
      )}
      {closing ? (
        <AskCard
          {...t.closeAsk}
          button={t.close}
          yes={async () => {
            const wrong = await turn(closing, false);
            if (wrong === null) setClosing(null);
            return wrong;
          }}
          onClose={() => setClosing(null)}
        />
      ) : null}
    </div>
  );
}

/** What is looked for, where, for how much; under it what can be done. */
function NeedCard({ need, children }: { need: Need; children: ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.help.need;
  const wish = wishOf(need);
  const answers = moreAnswers(messages);
  const money = (n: number) => (need.purpose === 'RENT' ? rupees(n) : priceText(n, messages.money));
  const named = (e: Need['city'] | null) => (e ? { id: '', ...e } : null);
  // The rooms stand in the name already.
  const wants = searchMore(wish).flatMap((key) => {
    const value = key === 'bhk' ? undefined : wish.more[key];
    const label = answers[key].find(([v]) => v === value)?.[1];
    return label ? [key === 'road' ? messages.property.fields.road : label] : [];
  });
  return (
    <li className={`${find.card} ${styles.need}`}>
      <div className={styles.needTop}>
        <span className={styles.mark}>
          <Icon path={typeIcon(need.typeId, need.form)} size={24} strokeWidth={1.8} />
        </span>
        <div className={styles.needText}>
          <h2 className={styles.needName}>{fill(need.purpose === 'RENT' ? t.rent : t.buy, { w: titleOf({ type: named(need.type), bhk: need.bhk }, messages.property, locale) })}</h2>
          <p className={styles.needPlace}>
            <Icon path={PIN} size={15} />
            {placeOf({ area: named(need.area), city: named(need.city) }, locale)}
          </p>
        </div>
      </div>
      <p className={styles.needMoney}>{need.min ? fill(t.between, { a: money(need.min), b: money(need.max) }) : fill(t.upTo, { p: money(need.max) })}</p>
      {wants.length > 0 ? (
        <div className={styles.wants}>
          {wants.map((w) => (
            <Tag key={w}>{w}</Tag>
          ))}
        </div>
      ) : null}
      {need.note ? <p className={styles.needNote}>{need.note}</p> : null}
      <p className={styles.needSince}>{fill(t.since, { d: dateText(need.at) })}</p>
      <div className={styles.needEnd}>{children}</div>
    </li>
  );
}
