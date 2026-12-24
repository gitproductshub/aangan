'use client';

import { useCallback, useState } from 'react';
import { LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { Switch } from '../../../components/Switch';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './Control.module.css';
import type { SecuritySettings, SecurityView } from './control-types';
import demo from './Demo.module.css';
import { MEMBER_ROLES, type MemberRole } from './member-types';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

const NUMBERS = Array.from({ length: LIMITS.devices }, (_, i) => i + 1);
function devicesText(t: Messages['security'], role: MemberRole, n: number): string {
  if (role !== 'CUSTOMER') return fill(t.each, { n });
  return n === 1 ? t.device : fill(t.devices, { n });
}

/** Two-step login and number of devices per role (V5-23). Nothing changes until "Save" and the authenticator code. */
export function SecurityScreen() {
  const { messages } = usePreferences();
  const t = messages.security;
  const toast = useToast();
  const [saved, setSaved] = useState<SecurityView | null>(null);
  const [failed, setFailed] = useState(false);
  // null = nothing changed here: the screen shows what is saved.
  const [twoFactor, setTwoFactor] = useState<SecuritySettings['twoFactor'] | null>(null);
  const [devices, setDevices] = useState<SecuritySettings['devices'] | null>(null);
  const [asking, setAsking] = useState<'two-factor' | 'devices' | null>(null);
  const load = useCallback(async () => {
    const res = await api<SecurityView>('/admin/security');
    setFailed(!res.ok);
    if (res.ok) setSaved(res.data);
  }, []);
  useRefresh(load);
  const twoChanged = saved !== null && twoFactor !== null && MEMBER_ROLES.some((r) => twoFactor[r] !== saved.twoFactor[r]);
  const devChanged = saved !== null && devices !== null && MEMBER_ROLES.some((r) => devices[r] !== saved.devices[r]);
  useUnfinished(twoChanged || devChanged, 'page');

  if (!saved) {
    return (
      <div className={demo.page}>
        <BackToSettings />
        {failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}
      </div>
    );
  }
  const two = twoFactor ?? saved.twoFactor;
  const dev = devices ?? saved.devices;
  const { defaults } = saved;
  const role = messages.panel.role;
  const onOff = (on: boolean) => (on ? t.on : t.off);

  return (
    <div className={demo.page}>
      <BackToSettings />
      <div className={demo.columns}>
        <section className={settings.card} aria-label={t.twoHead}>
          <p className={settings.heading}>{t.twoHead}</p>
          <p className={settings.sub}>{t.twoSub}</p>
          <div className={styles.lines}>
            {MEMBER_ROLES.map((r) => (
              <Switch key={r} label={role[r]} on={two[r]} onText={t.on} offText={t.off} onChange={(on) => setTwoFactor({ ...two, [r]: on })} />
            ))}
            <p className={styles.fixed}>
              <span>{t.team}</span>
              <span>{t.always}</span>
            </p>
          </div>
          <Button fullWidth className={demo.save} disabled={!twoChanged} onClick={() => setAsking('two-factor')}>
            {t.save}
          </Button>
          <ResetToDefault
            sub={t.twoSave}
            lines={MEMBER_ROLES.filter((r) => saved.twoFactor[r] !== defaults.twoFactor[r]).map((r) => ({ label: role[r], now: onOff(saved.twoFactor[r]), standard: onOff(defaults.twoFactor[r]) }))}
            send={() => api('/admin/security/two-factor', { method: 'POST', body: defaults.twoFactor })}
            onDone={() => {
              setSaved({ ...saved, twoFactor: defaults.twoFactor });
              setTwoFactor(null);
            }}
          />
        </section>
        <section className={settings.card} aria-label={t.devHead}>
          <p className={settings.heading}>{t.devHead}</p>
          <p className={settings.sub}>{t.devSub}</p>
          <div className={styles.lines}>
            {MEMBER_ROLES.map((r) => (
              <div key={r} className={styles.pick}>
                <span>{role[r]}</span>
                <SelectBox
                  className={styles.select}
                  label={`${role[r]}: ${t.devHead}`}
                  text={devicesText(t, r, dev[r])}
                  value={String(dev[r])}
                  options={NUMBERS.map((n) => ({ value: String(n), label: devicesText(t, r, n) }))}
                  onChange={(n) => setDevices({ ...dev, [r]: Number(n) })}
                />
              </div>
            ))}
            <p className={styles.fixed}>
              <span>{t.team}</span>
              <span>{fill(t.each, { n: 1 })}</span>
            </p>
          </div>
          <Button fullWidth className={demo.save} disabled={!devChanged} onClick={() => setAsking('devices')}>
            {t.save}
          </Button>
          <ResetToDefault
            sub={t.devSave}
            lines={MEMBER_ROLES.filter((r) => saved.devices[r] !== defaults.devices[r]).map((r) => ({ label: role[r], now: devicesText(t, r, saved.devices[r]), standard: devicesText(t, r, defaults.devices[r]) }))}
            send={() => api('/admin/security/devices', { method: 'POST', body: defaults.devices })}
            onDone={() => {
              setSaved({ ...saved, devices: defaults.devices });
              setDevices(null);
            }}
          />
        </section>
      </div>
      {asking ? (
        <ReasonDialog
          title={asking === 'devices' ? t.devTitle : t.twoTitle}
          sub={asking === 'devices' ? t.devSave : t.twoSave}
          button={t.save}
          noReason
          send={() => api(`/admin/security/${asking}`, { method: 'POST', body: asking === 'devices' ? dev : two })}
          onClose={() => setAsking(null)}
          onDone={() => {
            setSaved(asking === 'devices' ? { ...saved, devices: dev } : { ...saved, twoFactor: two });
            (asking === 'devices' ? setDevices : setTwoFactor)(null);
            setAsking(null);
            toast(messages.settings.saved);
          }}
        />
      ) : null}
    </div>
  );
}
