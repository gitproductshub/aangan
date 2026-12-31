'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { ADD_ICON } from '../../../lib/panel-nav';
import { useRefresh } from '../_admin/useRefresh';
import { PHONE } from '../_enquiry/ContactLinks';
import { whatOf, whoText } from '../_enquiry/enquiry-types';
import { NoteLines } from '../_diary/NoteLines';
import { type BrokerDay, callText } from './customer-types';
import styles from './Customers.module.css';

/** So many lines of each kind; the rest is one tap away. */
const SHOWN = 3;

/** What a broker does today (P4 "follow-up reminder", "Site visit"): who to call, the late ones first, the visits of this week, and what his private diary reminds him of. Nothing to do = no card. */
export function DayCard({ onAll }: { /** On the page of his customers: shows all calls there. */ onAll?: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.book;
  const [day, setDay] = useState<BrokerDay | null>(null);
  const load = useCallback(async () => {
    const res = await api<BrokerDay>('/broker/customers/day');
    if (res.ok) setDay(res.data);
  }, []);
  useRefresh(load);
  if (!day || (day.calls.length === 0 && day.visits.length === 0 && day.notes.length === 0)) return null;
  const all = fill(t.allCalls, { n: day.callsTotal });
  return (
    <section className={`${styles.card} ${styles.day}`} aria-label={t.todayTitle}>
      {day.calls.length > 0 ? (
        <div>
          <h2 className={styles.dayTitle}>{t.callsTitle}</h2>
          <ul className={styles.dayLines}>
            {day.calls.slice(0, SHOWN).map((c) => {
              const when = callText(c.at, t);
              return (
                <li key={c.id}>
                  <Link href={`/app/customers/${c.id}`} className={styles.dayLine}>
                    <b>{c.name}</b>
                    <span className={styles.daySub}>
                      <Badge tone={when.tone}>{when.text}</Badge>
                      {c.about ? <span>{c.about}</span> : null}
                    </span>
                  </Link>
                  {c.phone ? (
                    <a href={`tel:+91${c.phone}`} className={styles.quickCall} aria-label={`${messages.enquiry.call}: ${c.name}`}>
                      <Icon path={PHONE} size={20} strokeWidth={1.9} />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {day.callsTotal > SHOWN ? (
            onAll ? (
              <button type="button" className={styles.allCalls} onClick={onAll}>
                {all}
              </button>
            ) : (
              <Link href="/app/customers?due=1" className={styles.allCalls}>
                {all}
              </Link>
            )
          ) : null}
        </div>
      ) : null}
      {day.visits.length > 0 ? (
        <div>
          <h2 className={styles.dayTitle}>{t.visitsTitle}</h2>
          <ul className={styles.dayLines}>
            {day.visits.slice(0, SHOWN).map((v) => (
              <li key={`${v.id} ${v.at}`}>
                <Link href={v.of === 'customer' ? `/app/customers/${v.id}` : `/app/enquiries/${v.id}`} className={styles.dayLine}>
                  <span className={styles.dayMark}>
                    <Icon path={ADD_ICON.visit} size={20} strokeWidth={1.9} />
                  </span>
                  <span className={styles.dayText}>
                    <b>{whoText(v, messages.enquiry)}</b>
                    <span className={styles.dayWhere}>{callText(v.at, t).text}</span>
                    <span className={styles.dayWhere}>{v.property ? whatOf(v.property, messages, locale) : (v.place ?? t.placeGone)}</span>
                  </span>
                  <Icon path={ICON.chevronRight} size={18} className={styles.go} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {day.notes.length > 0 ? (
        <div>
          <h2 className={styles.dayTitle}>{messages.diary.dayTitle}</h2>
          <NoteLines notes={day.notes.slice(0, SHOWN)} />
          {day.notes.length > SHOWN ? (
            <Link href="/app/diary" className={styles.allCalls}>
              {fill(messages.diary.dayAll, { n: day.notes.length })}
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
