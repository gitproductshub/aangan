'use client';

import { useState } from 'react';
import { isDemoDays } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import { Choices } from './Choices';
import { DAY_CHOICES } from './DaysPick';
import styles from './Demo.module.css';
import { DEMO_ROLES, type DemoRole, type DemoSetting, roleName } from './demo-types';
import { DemoApplyDialog } from './DemoApplyDialog';
import { days as daysText } from './member-types';
import { ReasonDialog } from './ReasonDialog';
import { type ResetLine, ResetToDefault } from './ResetToDefault';

/** What the screen holds: undefined = a number that is not right (yet). */
type Form = Omit<DemoSetting, 'platformDays' | 'days'> & { platformDays: number | undefined; days: Record<DemoRole, number | null | undefined> };

function complete(form: Form): DemoSetting | null {
  return form.platformDays !== undefined && DEMO_ROLES.every((r) => form.days[r] !== undefined) ? (form as DemoSetting) : null;
}
const same = (a: Form, b: Form) => a.enabled === b.enabled && a.start === b.start && a.platformDays === b.platformDays && DEMO_ROLES.every((r) => a.days[r] === b.days[r]);

/** One line of days: the usual numbers, any other number, and (for a role) the days of the platform. */
function DaysRow({ label, value, platform, onChange }: { label: string; value: number | null | undefined; platform?: number | undefined; onChange: (value: number | null | undefined) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.demo;
  // The text of another number, or null while one of the usual ones is chosen.
  const [other, setOther] = useState<string | null>(value === null || value === undefined || DAY_CHOICES.includes(value) ? null : String(value));
  const [touched, setTouched] = useState(false);
  const isRole = platform !== undefined || value === null;
  const asPlatform = platform === undefined ? t.asPlatform : fill(t.asPlatformDays, { d: daysText(platform, locale) });
  const type = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 3);
    setOther(digits);
    onChange(isDemoDays(Number(digits)) ? Number(digits) : undefined);
  };
  return (
    <div className={styles.dayRow}>
      <div className={styles.dayLine}>
        <span>{label}</span>
        <SelectBox
          className={styles.select}
          label={`${label}: ${t.daysHead}`}
          text={other !== null ? messages.admin.otherDays : value === null ? asPlatform : daysText(value ?? 0, locale)}
          value={other !== null ? 'other' : String(value)}
          options={[...(isRole ? [{ value: 'null', label: asPlatform }] : []), ...DAY_CHOICES.map((n) => ({ value: String(n), label: daysText(n, locale) })), { value: 'other', label: messages.admin.otherDays }]}
          onChange={(v) => {
            if (v === 'other') return type('');
            setOther(null);
            onChange(v === 'null' ? null : Number(v));
          }}
        />
      </div>
      {other !== null ? (
        <TextField
          label={messages.admin.daysLabel}
          value={other}
          inputMode="numeric"
          autoComplete="off"
          onChange={(e) => type(e.target.value)}
          onBlur={() => setTouched(true)}
          error={touched && value === undefined ? messages.admin.daysHint : undefined}
        />
      ) : null}
    </div>
  );
}

/** The rules for new members (P1 Demo): ON / OFF, when a demo starts, how many days; and "Apply to running demos". */
export function DemoRules({ setting, defaults, onSaved, onApplied }: { setting: DemoSetting; defaults: DemoSetting; onSaved: (setting: DemoSetting) => void; onApplied: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const t = messages.demo;
  const toast = useToast();
  // null = nothing changed here: the screen shows what is saved (also when it changed on another device).
  const [draft, setDraft] = useState<Form | null>(null);
  const [round, setRound] = useState(0);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const form = draft ?? setting;
  const change = (next: Partial<Form>) => setDraft({ ...form, ...next });
  const next = complete(form);
  const dirty = draft !== null && !same(draft, setting);
  useUnfinished(dirty, 'page');
  const done = (saved: DemoSetting) => {
    setDraft(null);
    setRound((n) => n + 1);
    onSaved(saved);
  };
  const roleDays = (s: DemoSetting, role: DemoRole) => (s.days[role] === null ? fill(t.asPlatformDays, { d: daysText(s.platformDays, locale) }) : daysText(s.days[role], locale));
  const line = (label: string, text: (s: DemoSetting) => string): ResetLine => ({ label, now: text(setting), standard: text(defaults) });
  const back = [
    line(t.mode, (s) => (s.enabled ? t.on : t.off)),
    line(t.startHead, (s) => (s.start === 'APPROVAL' ? t.startApp : t.startReg)),
    line(t.platform, (s) => daysText(s.platformDays, locale)),
    ...DEMO_ROLES.map((role) => line(roleName(messages, role), (s) => roleDays(s, role))),
  ].filter((l) => l.now !== l.standard);

  return (
    <div className={styles.columns}>
      <div className={styles.column}>
        <section className={settings.card} aria-label={t.mode}>
          <p className={settings.heading}>{t.mode}</p>
          <OptionGroup
            label={t.mode}
            value={form.enabled ? 'on' : 'off'}
            onChange={(v) => change({ enabled: v === 'on' })}
            options={[
              { value: 'on', label: t.on },
              { value: 'off', label: t.off },
            ]}
          />
          <p className={styles.note}>{form.enabled ? t.onSub : t.offSub}</p>
          {form.enabled ? (
            <>
              <p className={settings.heading}>{t.startHead}</p>
              <Choices
                label={t.startHead}
                value={form.start}
                options={[
                  { value: 'REGISTRATION', title: t.startReg, sub: t.startRegSub },
                  { value: 'APPROVAL', title: t.startApp, sub: t.startAppSub },
                ]}
                onChange={(start) => change({ start })}
              />
            </>
          ) : null}
          <p className={styles.note}>{t.endNote}</p>
        </section>
      </div>
      <div className={styles.column}>
        <section className={settings.card} aria-label={t.daysHead} key={round}>
          <p className={settings.heading}>{t.daysHead}</p>
          <p className={settings.sub}>{t.daysSub}</p>
          <div className={styles.dayRows}>
            <DaysRow label={t.platform} value={form.platformDays} onChange={(v) => change({ platformDays: v ?? undefined })} />
            {DEMO_ROLES.map((role) => (
              <DaysRow key={role} label={roleName(messages, role)} value={form.days[role]} platform={form.platformDays} onChange={(v) => change({ days: { ...form.days, [role]: v } })} />
            ))}
          </div>
          <Button fullWidth className={styles.save} disabled={!dirty || !next} onClick={() => setSaving(true)}>
            {t.save}
          </Button>
          <ResetToDefault<DemoSetting> sub={t.newOnly} lines={back} send={(reason) => api('/admin/demo/setting', { method: 'POST', body: { ...defaults, reason } })} onDone={done} />
          <p className={styles.note}>{t.newOnly}</p>
        </section>
        <section className={settings.card} aria-label={t.apply}>
          <p className={settings.heading}>{t.apply}</p>
          <p className={settings.sub}>{t.applySub}</p>
          <Button variant="outline" fullWidth disabled={dirty} onClick={() => setApplying(true)}>
            {t.applyLook}
          </Button>
          {dirty ? <p className={styles.note}>{t.saveFirst}</p> : null}
        </section>
      </div>
      {saving && next ? (
        <ReasonDialog<DemoSetting>
          title={t.saveTitle}
          sub={form.enabled || !setting.enabled ? t.newOnly : t.saveOffSub}
          button={t.save}
          send={(reason) => api('/admin/demo/setting', { method: 'POST', body: { ...next, reason } })}
          onClose={() => setSaving(false)}
          onDone={(saved) => {
            setSaving(false);
            toast(messages.settings.saved);
            done(saved);
          }}
        />
      ) : null}
      {applying ? (
        <DemoApplyDialog
          onClose={() => setApplying(false)}
          onDone={() => {
            setApplying(false);
            void onApplied();
          }}
        />
      ) : null}
    </div>
  );
}
