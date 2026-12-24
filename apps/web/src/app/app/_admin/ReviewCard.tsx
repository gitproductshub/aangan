'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { ActionDialog, type MemberAction } from './ActionDialog';
import { Fact, InfoCard, StateLine } from './InfoCard';
import { flagTexts, isWaiting, joinedText, type MemberDetail, type MemberRow, stateLabel, STATE_TONE } from './member-types';
import styles from './Members.module.css';

const phoneText = (phone: string) => phone.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');

/**
 * One member in the middle of the screen (V5-33): role and city, why it needs a look, contact, and Reject / Approve only
 * for a waiting member. X changes nothing.
 */
export function ReviewCard({ member, onClose, onDone }: { member: MemberRow; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState<MemberAction | null>(null);

  const load = useCallback(async () => {
    const res = await api<MemberDetail>(`/admin/members/${member.id}`);
    if (res.ok) setDetail(res.data);
    setFailed(!res.ok);
  }, [member.id]);
  useEffect(() => {
    void load();
  }, [load]);

  if (action) {
    return <ActionDialog action={action} member={{ ...member, demoDays: detail?.demoDays ?? null }} onClose={() => setAction(null)} onDone={onDone} />;
  }

  const waiting = isWaiting(member);
  const line = (label: string, value: string | null | undefined) => (
    <Fact label={label}>{value === undefined ? <span className={styles.wait} aria-label={messages.common.loading} /> : (value ?? t.none)}</Fact>
  );
  return (
    <InfoCard
      mark={initials(member.fullName)}
      name={member.fullName}
      under={<StateLine tone={STATE_TONE[member.status]} text={waiting ? t.waitingLong : stateLabel(t, member, locale)} />}
      who={member}
      alerts={flagTexts(t, member.flags)}
      facts={
        <>
          {failed ? (
            <Fact label={t.loadFail}>
              <button type="button" className={styles.again} onClick={() => void load()}>
                {t.retry}
              </button>
            </Fact>
          ) : (
            <>
              {line(t.phone, detail ? detail.phone && phoneText(detail.phone) : undefined)}
              {line(t.email, detail?.email)}
            </>
          )}
          {line(t.registered, joinedText(t, member.createdAt))}
        </>
      }
      buttons={
        waiting
          ? [
              <Button key="no" variant="secondary" fullWidth onClick={() => setAction('reject')}>
                {t.reject}
              </Button>,
              // The demo days of the role come with the details.
              <Button key="yes" fullWidth disabled={!detail} onClick={() => setAction('approve')}>
                {t.approve}
              </Button>,
            ]
          : []
      }
      onClose={onClose}
    >
      <Link href={`/app/members/${member.id}`} prefetch={false} className={styles.full}>
        {t.fullDetails}
        <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
      </Link>
    </InfoCard>
  );
}
