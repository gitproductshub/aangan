'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { lookWasOver } from '../../../lib/look';
import { endUnfinished } from '../../../lib/unfinished';
import care from '../_care/Care.module.css';
import { PEN } from '../_property/DeleteDraft';
import settings from '../Settings.module.css';
import { openAnew } from '../TestBar';
import styles from './Admin.module.css';
import { EditMember } from './MemberForm';
import type { MemberDetail } from './member-types';
import { STOP } from './MembersTop';
import { ReasonDialog } from './ReasonDialog';

const EYE = 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0-4 0M21 12c-2.400 4-5.400 6-9 6s-6.600-2-9-6c2.400-4 5.400-6 9-6s6.600 2 9 6';

type Step = 'look' | 'edit' | 'close' | 'open' | 'forget';
const PATH = { look: 'look', close: 'close', open: 'open-closed', forget: 'delete' } as const;

/** Super Admin's own hand on this account (P1 Master Control; Phase 10.7): see what the member sees, put details right, close it; a closed one: open it again or, after 30 days, delete it. */
export function MemberHand({ member, onDone }: { member: MemberDetail; onDone: () => void }) {
  const { messages } = usePreferences();
  const { memberControl: t, look } = messages;
  const toast = useToast();
  const [step, setStep] = useState<Step | null>(null);
  useEffect(() => {
    if (lookWasOver()) toast(look.over);
  }, [toast, look]);
  const { closed } = member;
  const name = member.fullName;
  const shut = () => setStep(null);
  const over = closed !== null && Date.parse(closed.until) <= Date.now();
  const row = (key: 'look' | 'edit' | 'close', icon: string) => (
    <li>
      <button type="button" data-danger={key === 'close' || undefined} onClick={() => setStep(key)}>
        <span className={care.helpMark} aria-hidden="true">
          <Icon path={icon} size={19} strokeWidth={2} />
        </span>
        <span className={care.helpText}>
          <b>{t[key]}</b>
        </span>
        <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
      </button>
    </li>
  );
  const fact = (label: string, value: ReactNode) => (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
  const words =
    step === 'look'
      ? { title: t.lookTitle, sub: t.lookSub, button: t.lookOpen, done: '' }
      : step === 'close'
        ? { title: t.closeTitle, sub: t.closeSub, button: t.close, done: messages.admin.done['member.close'] }
        : step === 'open'
          ? { title: t.openTitle, sub: t.openSub, button: t.open, done: messages.admin.done['member.open_closed'] }
          : { title: t.forgetTitle, sub: t.forgetSub, button: t.forget, done: messages.admin.done['member.forget'] };
  return (
    <>
      {closed ? (
        <section className={settings.card} aria-label={t.card}>
          <p className={settings.heading}>{t.card}</p>
          {closed.gone ? (
            <p className={settings.sub}>{fill(t.gone, { d: dateText(closed.gone) })}</p>
          ) : (
            <>
              <dl className={styles.facts}>
                {fact(t.who, t.by[closed.by])}
                {fact(t.on, dateText(closed.at))}
                {over ? fact(t.until, <Badge tone="warn">{t.over}</Badge>) : fact(t.until, dateText(closed.until))}
              </dl>
              <div className={`${styles.stack} ${settings.gap}`}>
                {over ? (
                  <button type="button" className={settings.logout} onClick={() => setStep('forget')}>
                    {t.forget}
                  </button>
                ) : (
                  <Button fullWidth onClick={() => setStep('open')}>
                    {t.open}
                  </Button>
                )}
              </div>
            </>
          )}
        </section>
      ) : (
        <section className={settings.card} aria-label={t.hand}>
          <p className={settings.heading}>{t.hand}</p>
          <ul className={care.helps}>
            {row('look', EYE)}
            {row('edit', PEN)}
            {row('close', STOP)}
          </ul>
        </section>
      )}
      {step === 'edit' ? (
        <EditMember
          member={member}
          onClose={shut}
          onDone={() => {
            shut();
            onDone();
          }}
        />
      ) : step ? (
        <ReasonDialog
          key={step}
          title={fill(words.title, { name })}
          sub={words.sub}
          button={words.button}
          danger={step === 'close' || step === 'forget'}
          send={(reason) => api(`/admin/members/${member.id}/${PATH[step]}`, { method: 'POST', body: { reason } })}
          onClose={shut}
          onDone={() => {
            // From here on this browser shows the member's screens.
            if (step === 'look') return void endUnfinished().then(() => openAnew('/app'));
            shut();
            toast({ name, text: words.done });
            onDone();
          }}
        />
      ) : null}
    </>
  );
}
