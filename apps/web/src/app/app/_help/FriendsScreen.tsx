'use client';

import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { useMessages } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useMember } from '../member-context';
import { useRefresh } from '../_admin/useRefresh';
import { WHATSAPP } from '../_enquiry/ContactLinks';
import find from '../_find/Find.module.css';
import property from '../_property/Property.module.css';
import styles from './Help.module.css';
import { Steps } from './Steps';

/** Answer of GET /referral. */
interface MyReferrals {
  code: string;
  each: number;
  joined: number;
  waiting: number;
  points: number;
}

/** "Invite friends" (Common p3): the own link, and what came of it. */
export function FriendsScreen() {
  const messages = useMessages();
  // A broker invites other brokers (P4 "Referral system"; Phase 5.8), a customer his friends: the same link and points, other words.
  const t = { ...messages.help.friends, ...(useMember().role === 'BROKER' && messages.help.friendsOfBroker) };
  const toast = useToast();
  const [mine, setMine] = useState<MyReferrals | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<MyReferrals>('/referral');
    setFailed(!res.ok);
    if (res.ok) setMine(res.data);
  }, []);
  useRefresh(load);
  if (!mine) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  const link = `${window.location.origin}/register?ref=${mine.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(t.copied);
    } catch {
      toast(messages.help.wrong.FAIL);
    }
  };
  return (
    <div className={styles.two}>
      <div className={styles.column}>
        <section className={`${property.card} ${property.part}`}>
          <h2 className={styles.big}>{t.title}</h2>
          <p className={property.nowText}>{fill(t.sub, { n: mine.each })}</p>
          <p className={styles.link} aria-label={t.link}>
            {link}
          </p>
          <div className={styles.linkActs}>
            <a className={find.goFind} href={`https://wa.me/?text=${encodeURIComponent(fill(t.message, { l: link }))}`} target="_blank" rel="noopener noreferrer">
              <Icon path={WHATSAPP} size={19} strokeWidth={1.8} />
              {t.whatsapp}
            </a>
            <Button variant="outline" onClick={() => void copy()}>
              {t.copy}
            </Button>
          </div>
        </section>
        <dl className={styles.numbers}>
          {(
            [
              [t.points, mine.points],
              [t.joined, mine.joined],
              [t.waiting, mine.waiting],
            ] as const
          ).map(([label, n]) => (
            <div key={label} className={property.card}>
              <dt>{label}</dt>
              <dd>{n}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={styles.column}>
        <Steps title={t.how} list={t.steps} />
        <p className={styles.quiet}>{t.rules}</p>
      </div>
    </div>
  );
}
