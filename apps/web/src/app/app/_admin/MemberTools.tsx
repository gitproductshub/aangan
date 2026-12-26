'use client';

import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { ago } from '../../../lib/ago';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import settings from '../Settings.module.css';
import styles from './Admin.module.css';
import type { MemberDetail, MemberDevice, OldEmail } from './member-types';
import { MergeDialog } from './MergeDialog';
import { ReasonDialog } from './ReasonDialog';

type Tool = { kind: 'logout'; device?: MemberDevice } | { kind: 'reset' } | { kind: 'back' | 'free'; old: OldEmail } | { kind: 'merge' };

/**
 * The tools on one member's page (P1 Members, V5-23; Phase 2.2): where the member is logged in (log out one or all, reset
 * two-step login), the reserved old emails (give back, free) and closing a duplicate account. A card only when it has a use.
 */
export function MemberTools({ member, onDone }: { member: MemberDetail; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.admin;
  const toast = useToast();
  const [tool, setTool] = useState<Tool | null>(null);
  const closed = member.status === 'CLOSED';
  const name = member.fullName;
  const deviceName = (d: MemberDevice) => d.label || (d.kind === 'PHONE' ? messages.settings.kindPhone : messages.settings.kindComputer);

  const dialogProps = (path: string, action: keyof typeof t.done, body?: object) => ({
    send: (reason: string) => api(`/admin/members/${member.id}/${path}`, { method: 'POST', body: body ?? { reason } }),
    onClose: () => setTool(null),
    onDone: () => {
      setTool(null);
      toast({ name, text: t.done[action] });
      onDone();
    },
  });

  return (
    <>
      {member.devices.length > 0 || member.twoFactorOn ? (
        <section className={settings.card} aria-label={t.loginCard}>
          <p className={settings.heading}>{t.loginCard}</p>
          <ul className={styles.history}>
            {member.devices.map((d) => (
              <li key={d.id} className={settings.device}>
                <div className={settings.deviceText}>
                  <p className={settings.deviceName}>{deviceName(d)}</p>
                  <p className={settings.deviceSub}>{fill(messages.settings.lastUsed, { t: ago(d.lastSeenAt, locale) || messages.settings.justNow })}</p>
                </div>
                <button type="button" className={styles.small} aria-label={`${t.logoutOne}: ${deviceName(d)}`} onClick={() => setTool({ kind: 'logout', device: d })}>
                  {t.logoutOne}
                </button>
              </li>
            ))}
          </ul>
          <div className={`${styles.stack} ${settings.gap}`}>
            {member.devices.length > 1 ? (
              <Button variant="outline" size="md" fullWidth onClick={() => setTool({ kind: 'logout' })}>
                {t.logoutAll}
              </Button>
            ) : null}
            {member.twoFactorOn ? (
              <Button variant="outline" size="md" fullWidth onClick={() => setTool({ kind: 'reset' })}>
                {t.resetTwoStep}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      {member.oldEmails.length > 0 ? (
        <section className={settings.card} aria-label={t.oldEmails}>
          <p className={settings.heading}>{t.oldEmails}</p>
          <p className={settings.sub}>{t.oldEmailsSub}</p>
          <ul className={styles.history}>
            {member.oldEmails.map((old) => (
              <li key={old.changeId} className={`${settings.device} ${styles.oldEmail}`}>
                <div className={settings.deviceText}>
                  <p className={`${settings.deviceName} ${styles.oldAddress}`}>{old.email}</p>
                  <p className={settings.deviceSub}>{fill(t.changedOn, { d: dateText(old.changedAt) })}</p>
                </div>
                <div className={styles.smalls}>
                  {closed ? null : (
                    <button type="button" className={styles.small} aria-label={`${t.emailBack}: ${old.email}`} onClick={() => setTool({ kind: 'back', old })}>
                      {t.emailBack}
                    </button>
                  )}
                  <button type="button" className={styles.small} aria-label={`${t.emailFree}: ${old.email}`} onClick={() => setTool({ kind: 'free', old })}>
                    {t.emailFree}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {closed ? null : (
        <section className={settings.card} aria-label={t.duplicate}>
          <p className={settings.heading}>{t.duplicate}</p>
          <p className={settings.sub}>{t.duplicateSub}</p>
          <Button variant="outline" size="md" fullWidth onClick={() => setTool({ kind: 'merge' })}>
            {t.mergeFind}
          </Button>
        </section>
      )}

      {tool?.kind === 'logout' ? (
        <ReasonDialog
          noReason
          title={fill(t.logoutTitle, { name })}
          sub={tool.device ? fill(t.logoutSub, { d: deviceName(tool.device) }) : t.logoutAllSub}
          button={t.logoutOne}
          {...dialogProps('logout', 'member.logout', tool.device ? { deviceId: tool.device.id } : {})}
        />
      ) : tool?.kind === 'reset' ? (
        <ReasonDialog title={fill(t.resetTitle, { name })} sub={t.resetSub} button={t.confirm} danger {...dialogProps('2fa-reset', 'member.two_factor_reset')} />
      ) : tool?.kind === 'back' ? (
        <ReasonDialog
          title={fill(t.emailBackTitle, { name })}
          sub={fill(t.emailBackSub, { e: tool.old.email })}
          button={t.emailBack}
          {...dialogProps(`old-emails/${tool.old.changeId}/give-back`, 'member.email_back')}
        />
      ) : tool?.kind === 'free' ? (
        <ReasonDialog
          title={t.emailFreeTitle}
          sub={fill(t.emailFreeSub, { e: tool.old.email })}
          button={t.emailFree}
          danger
          {...dialogProps(`old-emails/${tool.old.changeId}/free`, 'member.email_free')}
        />
      ) : tool ? (
        <MergeDialog member={member} {...dialogProps('merge', 'member.merge')} />
      ) : null}
    </>
  );
}
