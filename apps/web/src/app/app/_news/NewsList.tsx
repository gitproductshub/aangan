'use client';

import type { NewsGroup } from '@aangan/validation';
import Link from 'next/link';
import { useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { BELL, CLOCK, FACE, NOTE, PAPER, SLIDERS, TALK } from '../../../lib/page-icons';
import { REFRESH_EVENT } from '../../../lib/live';
import { ControlTabs, Nothing, TICK } from '../_admin/ControlTable';
import { FIRST, type Place, useList } from '../_admin/useList';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { ASK } from '../_support/icon';
import styles from './News.module.css';

interface NewsLine {
  id: string;
  kind: string;
  title: string;
  text: string;
  link: string;
  createdAt: string;
  read: boolean;
}
const ICONS: Record<NewsGroup, string> = { ACCOUNT: FACE, AGREEMENT: PAPER, LISTING: SECTION_ICON.listings, ENQUIRY: TALK, REMINDER: CLOCK, SUPPORT: ASK, WORK: NOTE };
/** The groups with their own small picture; also on the page where he chooses. */
export const newsIcon = (group: string) => ICONS[group as NewsGroup] ?? BELL;

/** Everything he was told (Common p3 "Notification Center"): new ones first, day by day. A tap opens the thing itself. */
export function NewsList() {
  const { messages, locale } = usePreferences();
  const t = messages.news;
  const [place, setPlace] = useState<Place>(FIRST);
  const [show, setShow] = useState<'ALL' | 'NEW'>('ALL');
  const [busy, setBusy] = useState(false);
  const list = useList<NewsLine>(`/news?locale=${locale}${show === 'NEW' ? '&unread=1' : ''}`, place, setPlace);
  const { items, pager } = list;

  const refresh = () => window.dispatchEvent(new Event(REFRESH_EVENT));
  const readAll = async () => {
    setBusy(true);
    await api('/news/read', { method: 'POST', body: {} });
    setBusy(false);
    refresh();
  };
  const dayOf = (at: string) => {
    const day = dateText(at);
    if (day === dateText(new Date().toISOString())) return t.today;
    return day === dateText(new Date(Date.now() - 86_400_000).toISOString()) ? t.yesterday : day;
  };
  const days: { day: string; lines: NewsLine[] }[] = [];
  for (const line of items ?? []) {
    const day = dayOf(line.createdAt);
    if (days.at(-1)?.day === day) days.at(-1)?.lines.push(line);
    else days.push({ day, lines: [line] });
  }
  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <ControlTabs
          label={t.title}
          value={show}
          onChange={(next) => {
            setShow(next);
            setPlace(FIRST);
          }}
          options={[
            { value: 'ALL', label: t.all },
            { value: 'NEW', label: t.unread },
          ]}
        />
        <div className={styles.tools}>
          <button type="button" className={styles.tool} disabled={busy || !items?.some((n) => !n.read)} onClick={() => void readAll()}>
            <Icon path={TICK} size={16} strokeWidth={2.2} />
            {t.readAll}
          </button>
          <Link href="/app/notifications/choose" prefetch={false} className={`${styles.tool} ${styles.gear}`} aria-label={t.choose}>
            <Icon path={SLIDERS} size={18} strokeWidth={1.9} />
          </Link>
        </div>
      </div>
      {!items ? (
        <div className={styles.quiet}>{list.failed ? <LoadFailed onRetry={() => void list.load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}</div>
      ) : items.length === 0 ? (
        <Nothing icon={BELL} good={show === 'NEW'} title={show === 'NEW' ? t.allRead : t.none} sub={show === 'NEW' ? undefined : t.noneSub} />
      ) : (
        days.map(({ day, lines }) => (
          <section key={day} aria-label={day}>
            <h2 className={styles.day}>{day}</h2>
            <ul className={styles.lines}>
              {lines.map((n) => (
                <li key={n.id} className={n.read ? styles.line : `${styles.line} ${styles.fresh}`}>
                  <span className={styles.mark} aria-hidden="true">
                    <Icon path={newsIcon(n.kind.split('.')[0] ?? '')} size={20} strokeWidth={1.9} />
                  </span>
                  <div className={styles.words}>
                    <Link href={n.link} prefetch={false} className={styles.title} onClick={() => !n.read && void api('/news/read', { method: 'POST', body: { link: n.link } })}>
                      {n.title}
                      {n.read ? null : <span className="visually-hidden"> ({t.unread})</span>}
                    </Link>
                    <p className={styles.text}>{n.text}</p>
                  </div>
                  <span className={styles.time}>{timeText(n.createdAt)}</span>
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} className={styles.arrow} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {items?.length ? (
        <div className={styles.foot}>
          <ListFooter {...pager} />
        </div>
      ) : null}
    </div>
  );
}
