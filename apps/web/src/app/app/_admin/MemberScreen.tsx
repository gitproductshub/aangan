'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { ago } from '../../../lib/ago';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { initials } from '../../../lib/panel-nav';
import settings from '../Settings.module.css';
import state from '../StateScreen.module.css';
import { ActionDialog, type MemberAction } from './ActionDialog';
import { Talks } from '../_care/Talks';
import { LandsOf } from '../_developer/LandsOf';
import { useMember } from '../member-context';
import { ReraNumber } from '../ReraNumber';
import styles from './Admin.module.css';
import { LoadFailed } from '../../../components/LoadFailed';
import { flagTexts, holdActions, type MemberDetail, stateLabel, STATE_TONE } from './member-types';
import { MemberHand } from './MemberHand';
import { MemberTools } from './MemberTools';
import { useRefresh } from './useRefresh';

/** Super Admin > Members > one member (P1 Members): contact, demo, login, history, and the account control buttons. */
export function MemberScreen({ id }: { id: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const superAdmin = useMember().role === 'SUPER_ADMIN';
  const [member, setMember] = useState<MemberDetail | null>(null);
  const [problem, setProblem] = useState<'missing' | 'failed' | null>(null);
  const [action, setAction] = useState<MemberAction | null>(null);

  const load = useCallback(async () => {
    const res = await api<MemberDetail>(`/admin/members/${encodeURIComponent(id)}`);
    if (res.ok) setMember(res.data);
    setProblem(res.ok ? null : res.status === 404 || res.status === 400 ? 'missing' : 'failed');
  }, [id]);
  useRefresh(load);

  if (problem === 'missing' || !member) {
    return (
      <div className={styles.page}>
        {problem === 'missing' ? <EmptyState title={t.notFound} /> : problem ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />}
      </div>
    );
  }

  const line = (label: string, value: ReactNode) => (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
  const check = (ok: boolean) => <Badge tone={ok ? 'verified' : 'warn'}>{ok ? t.verified : t.notVerified}</Badge>;
  const done: Record<string, string> = t.done;
  const buttons = holdActions(member);
  const gone = member.closed?.gone != null;

  return (
    <div className={styles.page}>
      <div className={settings.wrap}>
        <div className={settings.col}>
          <section className={settings.card} aria-label={member.fullName}>
            <div className={styles.head}>
              <span className={styles.avatar} aria-hidden="true">
                {initials(member.fullName)}
              </span>
              <span className={styles.rowText}>
                <h2 className={styles.headName}>{member.fullName}</h2>
                <span className={styles.rowSub}>{[messages.panel.role[member.role], member.city].filter(Boolean).join(' · ')}</span>
              </span>
              <Badge tone={STATE_TONE[member.status]}>{stateLabel(t, member, locale)}</Badge>
            </div>
            {flagTexts(t, member.flags).map((text) => (
              <p key={text} className={styles.flag}>
                {text}
              </p>
            ))}
            {member.status === 'PENDING' ? (
              <div className={`${styles.stack} ${settings.gap}`}>
                <Button fullWidth onClick={() => setAction('approve')}>
                  {t.approve}
                </Button>
                {member.rejected ? null : (
                  <Button variant="secondary" fullWidth onClick={() => setAction('reject')}>
                    {t.reject}
                  </Button>
                )}
              </div>
            ) : null}
          </section>

          {gone ? null : (
          <section className={settings.card} aria-label={t.contact}>
            <p className={settings.heading}>{t.contact}</p>
            <dl className={styles.facts}>
              {line(t.email, <>{member.email} {check(member.emailVerified)}</>)}
              {line(t.phone, member.phone ? <>{member.phone} {check(member.phoneVerified)}</> : t.none)}
              {member.team ? line(messages.myTeam.title, <Link href={`/app/members/${member.team.ownerId}`}>{`${member.team.company ?? '—'}: ${messages.myTeam.roles[member.team.role]}`}</Link>) : null}
              {member.rera.verified ? line(messages.rera.short, <><ReraNumber value={member.rera.verified} /> <Badge tone="verified">{t.verified}</Badge></>) : null}
              {member.rera.waiting ? line(messages.rera.short, <><ReraNumber value={member.rera.waiting} /> <Badge tone="warn">{messages.rera.checking}</Badge></>) : null}
            </dl>
            {member.phone ? (
              <div className={styles.contactRow}>
                <a className={`${state.action} ${state.call}`} href={`tel:${member.phone}`}>
                  {messages.panel.call}
                </a>
                <a className={`${state.action} ${state.whatsapp}`} href={`https://wa.me/${member.phone.replace('+', '')}`} target="_blank" rel="noopener noreferrer">
                  {messages.panel.whatsapp}
                </a>
              </div>
            ) : null}
          </section>
          )}

          <section className={settings.card} aria-label={t.account}>
            <p className={settings.heading}>{t.account}</p>
            <dl className={styles.facts}>
              {line(t.joinedLabel, dateText(member.createdAt))}
              {member.kinds.length > 0 ? line(messages.customer.kindLabel, member.kinds.map((k) => messages.customer.kindNames[k]).join(', ')) : null}
              {member.mergedInto
                ? line(
                    t.mergedInto,
                    <Link href={`/app/members/${member.mergedInto.id}`} prefetch={false} className={styles.link}>
                      {member.mergedInto.fullName}
                    </Link>,
                  )
                : null}
              {member.plan ? line(messages.pay.plan, `${member.plan.name[locale]} · ${Date.parse(member.plan.until) > Date.now() ? fill(messages.plans.mine.until, { d: dateText(member.plan.until) }) : `${t.demoOver} · ${dateText(member.plan.until)}`}`) : null}
              {member.demoDaysLeft !== null && member.demoTotalDays !== null
                ? line(t.demoLabel, fill(t.demoDays, { n: member.demoDaysLeft, t: member.demoTotalDays }))
                : member.status === 'DEMO_EXPIRED' && !member.plan
                  ? line(t.demoLabel, member.demoEndsAt ? `${t.demoOver} · ${dateText(member.demoEndsAt)}` : t.demoOver)
                  : null}
              {member.status === 'SUSPENDED' ? line(t.suspendedUntil, member.suspendedUntil ? dateText(member.suspendedUntil) : t.untilOpened) : null}
              {line(t.twoStep, member.twoFactorOn ? messages.twoFactor.on : messages.twoFactor.off)}
              {line(t.devices, member.devicesLoggedIn)}
              {line(t.lastSeen, member.lastSeenAt ? ago(member.lastSeenAt, locale) || messages.settings.justNow : t.never)}
            </dl>
          </section>
        </div>

        <div className={settings.col}>
          {buttons.length > 0 ? (
            <section className={settings.card} aria-label={t.control}>
              <p className={settings.heading}>{t.control}</p>
              <p className={settings.sub}>{t.controlSub}</p>
              <div className={styles.stack}>
                {buttons.map((b) =>
                  b === 'restore' ? (
                    <Button key={b} fullWidth onClick={() => setAction(b)}>
                      {t.restore}
                    </Button>
                  ) : (
                    <button key={b} type="button" className={settings.logout} onClick={() => setAction(b)}>
                      {t[b]}
                    </button>
                  ),
                )}
              </div>
            </section>
          ) : null}
          {superAdmin ? <MemberHand member={member} onDone={() => void load()} /> : null}
          {member.role === 'DEVELOPER' && superAdmin && !gone ? <LandsOf ownerId={member.id} /> : null}
          {gone ? null : <MemberTools member={member} onDone={() => void load()} />}
          <section className={settings.card} aria-label={t.history}>
            <p className={settings.heading}>{t.history}</p>
            {member.history.length === 0 ? (
              <p className={settings.sub}>{t.historyNone}</p>
            ) : (
              <ul className={styles.history}>
                {member.history.map((h) => (
                  <li key={`${h.at}${h.action}`} className={settings.device}>
                    <div className={settings.deviceText}>
                      <p className={settings.deviceName}>{done[h.action] ?? h.action}</p>
                      <p className={settings.deviceSub}>{[ago(h.at, locale) || messages.settings.justNow, h.reason].filter(Boolean).join(' · ')}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {gone ? null : <Talks id={member.id} />}
        </div>
      </div>
      {action ? (
        <ActionDialog
          action={action}
          member={member}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}
