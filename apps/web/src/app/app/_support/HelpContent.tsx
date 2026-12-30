'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { nowText, timesText, useSupport } from '../../../lib/support-hours';
import { NOTE, TALK } from '../../../lib/page-icons';
import { useRefresh } from '../_admin/useRefresh';
import agreement from '../_agreement/Agreement.module.css';
import help from '../_help/Help.module.css';
import property from '../_property/Property.module.css';
import { ContactButtons } from '../ContactActions';
import styles from './Support.module.css';
import { type HelpArticle, topicOf } from './support-types';
import { useTicketNumbers } from './useTicketNumbers';

const PLAY = 'M7 4v16l13-8z';

/**
 * Help (Common p4): questions with answers (and a video where there is one), "Report a problem", "My tickets", and the way to a person with the hours of support.
 * In the card over a page (`page` = that page) the questions for it stand first and open by themselves.
 */
export function HelpContent({ page, onReport, onLeave }: { page: string | null; onReport: () => void; onLeave?: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.support;
  const { topics, ask } = messages.help.faq;
  const [articles, setArticles] = useState<HelpArticle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const unread = useTicketNumbers();
  const contact = useSupport();
  const load = useCallback(async () => {
    const res = await api<HelpArticle[]>(`/help-articles?lang=${locale}`);
    setFailed(!res.ok);
    if (res.ok) setArticles(res.data);
  }, [locale]);
  useRefresh(load);

  const first = page ? topicOf(page) : null;
  const groups = [...new Set(articles?.map((a) => a.topic))].sort((a, b) => Number(b === first) - Number(a === first)).map((topic) => ({ topic, list: articles?.filter((a) => a.topic === topic) ?? [] }));
  const doors = (
    <div className={styles.doors}>
      <button type="button" className={styles.door} data-first onClick={onReport}>
        <span className={styles.doorIcon}>
          <Icon path={TALK} size={21} strokeWidth={1.9} />
        </span>
        <span className={styles.doorText}>
          <b>{t.report}</b>
          <span>{t.reportSub}</span>
        </span>
        <Icon path={ICON.chevronRight} size={18} />
      </button>
      <Link href="/app/my-tickets" className={styles.door} onClick={onLeave}>
        <span className={styles.doorIcon}>
          <Icon path={NOTE} size={21} strokeWidth={1.9} />
        </span>
        <span className={styles.doorText}>
          <b>{t.mine}</b>
          <span>{t.mineSub}</span>
        </span>
        {unread > 0 ? <span className={agreement.count}>{fill(t.newAnswers, { n: unread })}</span> : null}
        <Icon path={ICON.chevronRight} size={18} />
      </Link>
    </div>
  );
  const person = (
    <section className={`${property.card} ${property.part}`}>
      <h3 className={property.partTitle}>{ask}</h3>
      {contact ? (
        <>
          <p className={property.nowText}>{nowText(messages.supportHours, contact)}</p>
          <p className={styles.hint}>{timesText(messages.supportHours, contact, locale)}</p>
        </>
      ) : null}
      <ContactButtons contact={contact} />
    </section>
  );
  const questions = !articles ? (
    failed ? (
      <LoadFailed onRetry={() => void load()} />
    ) : (
      <SkeletonList rows={3} label={messages.common.loading} />
    )
  ) : (
    groups.map(({ topic, list }) => (
      <section key={topic} className={`${property.card} ${help.faq}`}>
        <h3 className={property.partTitle}>{topics[topic]}</h3>
        {list.map((a) => (
          <details key={a.id}>
            <summary>
              {a.question}
              <Icon path={ICON.chevronDown} size={18} />
            </summary>
            <p>{a.answer}</p>
            {a.video ? (
              <a href={a.video} target="_blank" rel="noopener noreferrer" className={styles.video}>
                <Icon path={PLAY} size={16} />
                {t.video}
              </a>
            ) : null}
          </details>
        ))}
      </section>
    ))
  );
  return page === null ? (
    <div className={styles.helpPage}>
      {doors}
      <div className={help.column}>{questions}</div>
      {person}
    </div>
  ) : (
    <div className={styles.inCard}>
      {doors}
      {questions}
      {person}
    </div>
  );
}
