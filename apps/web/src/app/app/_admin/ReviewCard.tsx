'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { api } from '../../../lib/api';
import { initials } from '../../../lib/panel-nav';
import { ActionDialog, type MemberAction } from './ActionDialog';
import { ALERT, PIN } from './MemberRows';
import { flagTexts, isWaiting, joinedText, type MemberDetail, type MemberRow, stateLabel, STATE_TONE } from './member-types';
import styles from './Members.module.css';

const BAG = 'M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18';
const phoneText = (phone: string) => phone.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');

/**
 * One member in the middle of the screen (V5-33): role and city, why it needs a look, contact, and Reject / Approve only
 * for a waiting member. X changes nothing. With `action` (from the ⋮ menu) it goes straight to that question.
 */
export function ReviewCard({ member, action: first, onClose, onDone }: { member: MemberRow; action: MemberAction | null; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState(first);
  const box = useRef<HTMLElement>(null);
  const showCard = action === null;

  const load = useCallback(async () => {
    const res = await api<MemberDetail>(`/admin/members/${member.id}`);
    if (res.ok) setDetail(res.data);
    setFailed(!res.ok);
  }, [member.id]);
  useEffect(() => {
    if (!first) void load();
  }, [first, load]);
  useEffect(() => {
    if (!showCard) return;
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
    // Once per opening; onClose only writes state.
  }, [showCard]);

  if (action) {
    return <ActionDialog action={action} member={{ ...member, demoDays: detail?.demoDays ?? null }} onClose={() => (first ? onClose() : setAction(null))} onDone={onDone} />;
  }

  const waiting = isWaiting(member);
  const line = (label: string, value: string | null | undefined) => (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{value === undefined ? <span className={styles.wait} aria-label={messages.common.loading} /> : (value ?? t.none)}</dd>
    </div>
  );
  return (
    <div className={styles.backdrop}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={member.fullName} className={styles.dialog}>
        <button type="button" className={styles.close} aria-label={messages.common.close} onClick={onClose}>
          <Icon path={ICON.close} size={20} strokeWidth={2.2} />
        </button>
        <div className={styles.dHead}>
          <span className={`${styles.avatar} ${styles.big}`} aria-hidden="true">
            {initials(member.fullName)}
          </span>
          <div className={styles.whoText}>
            <h2 className={styles.dName}>{member.fullName}</h2>
            <p className={`${styles.dot} ${styles[`${STATE_TONE[member.status]}Text`]}`}>{waiting ? t.waitingLong : stateLabel(t, member, locale)}</p>
          </div>
        </div>
        <div className={styles.pair}>
          {[
            { icon: BAG, label: t.role, value: messages.panel.role[member.role] },
            { icon: PIN, label: t.city, value: member.city ?? '—' },
          ].map((b) => (
            <div key={b.label} className={styles.box}>
              <Icon path={b.icon} size={20} />
              <div className={styles.whoText}>
                <p className={styles.boxLabel}>{b.label}</p>
                <p className={styles.boxValue}>{b.value}</p>
              </div>
            </div>
          ))}
        </div>
        {flagTexts(t, member.flags).map((text) => (
          <p key={text} className={styles.alert}>
            <Icon path={ALERT} size={20} />
            {text}
          </p>
        ))}
        <dl className={styles.facts}>
          {failed ? (
            <div className={styles.fact}>
              <dt>{t.loadFail}</dt>
              <dd>
                <button type="button" className={styles.again} onClick={() => void load()}>
                  {t.retry}
                </button>
              </dd>
            </div>
          ) : (
            <>
              {line(t.phone, detail ? detail.phone && phoneText(detail.phone) : undefined)}
              {line(t.email, detail?.email)}
            </>
          )}
          {line(t.registered, joinedText(t, member.createdAt, locale))}
        </dl>
        {waiting ? (
          <div className={styles.pair}>
            <Button variant="secondary" fullWidth onClick={() => setAction('reject')}>
              {t.reject}
            </Button>
            {/* The demo days of the role come with the details. */}
            <Button fullWidth disabled={!detail} onClick={() => setAction('approve')}>
              {t.approve}
            </Button>
          </div>
        ) : null}
        <Link href={`/app/members/${member.id}`} prefetch={false} className={styles.full}>
          {t.fullDetails}
          <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
        </Link>
      </section>
    </div>
  );
}
