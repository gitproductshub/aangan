'use client';

import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Captcha } from '../../../components/Captcha';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { CLOCK, FACE, LOCK } from '../../../lib/page-icons';
import settings from '../Settings.module.css';
import { ControlLines } from './ControlLines';
import lines from './ControlLines.module.css';
import { ControlCard, ControlTable, NameCell, RowButton, useControlTable } from './ControlTable';
import control from './ControlTable.module.css';
import { DaysPick } from './DaysPick';
import styles from './LoginSettings.module.css';
import { adminErrorText, days } from './member-types';
import policy from './Policy.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

const ALL = ['method', 'email', 'remember', 'captcha', 'translation'] as const;
type What = (typeof ALL)[number];
type Values = Record<What, string | null>;
interface LoginSettingsView {
  now: Values;
  defaults: Values;
  can: Record<Exclude<What, 'remember'>, string[]>;
  siteKeys: Partial<Record<string, string>>;
}
const CHOICES: Record<Exclude<What, 'remember'>, string[]> = {
  method: ['email', 'phone', 'both'],
  email: ['brevo', 'smtp'],
  captcha: ['turnstile', 'recaptcha', 'off'],
  translation: ['gemini', 'azure', 'off'],
};
/** V5-26: 7, 15, 30 or any other number. */
const DAYS = [7, 15, 30];
const MAIL = 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6l9-6';
const ICONS: Record<What, string> = { method: FACE, email: MAIL, remember: CLOCK, captcha: LOCK, translation: ICON.globe };

function valueText(m: Messages, locale: string, what: What, value: string | null): string {
  if (value === null) return '—';
  return what === 'remember' ? days(Number(value), locale) : ((m.loginSet.values as Record<string, string>)[value] ?? value);
}

/**
 * Aangan control > "Login and OTP" (V5-20, V5-25 to V5-27; Phase 10.3): five settings, each one line that says what is in force.
 * Changing one opens its choices in the middle; a company is tried there first (a test email, the box to solve).
 */
export function LoginSettings() {
  const { messages, locale } = usePreferences();
  const t = messages.loginSet;
  const wide = useControlTable();
  const toast = useToast();
  const [saved, setSaved] = useState<LoginSettingsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<What | null>(null);
  const load = useCallback(async () => {
    const res = await api<LoginSettingsView>('/admin/login');
    setFailed(!res.ok);
    if (res.ok) setSaved(res.data);
  }, []);
  useRefresh(load);
  const list = { items: saved ? ALL.map((id) => ({ id })) : null, failed, load };
  const empty = { icon: LOCK, title: t.title };
  const text = (what: What, from: keyof Pick<LoginSettingsView, 'now' | 'defaults'>) => valueText(messages, locale, what, saved?.[from][what] ?? null);
  const mark = (what: What) => <Icon path={ICONS[what]} size={20} strokeWidth={1.9} />;
  return (
    <div className={styles.page}>
      {wide ? (
        <ControlCard head={null}>
          <ControlTable
            list={list}
            empty={empty}
            columns={[
              { label: t.setting, cell: ({ id }) => <NameCell square mark={mark(id)} name={t.names[id]} sub={t.about[id]} /> },
              { label: t.now, width: 190, cell: ({ id }) => <b className={styles.now}>{text(id, 'now')}</b> },
              { label: t.standard, width: 180, cell: ({ id }) => <span className={control.other}>{text(id, 'defaults')}</span> },
            ]}
            action={{ label: messages.admin.action, width: 130, cell: ({ id }) => <RowButton text={t.change} name={t.names[id]} onClick={() => setOpen(id)} /> }}
          />
        </ControlCard>
      ) : (
        <ControlLines list={list} empty={empty} onOpen={({ id }) => setOpen(id)} line={({ id }) => ({ mark: mark(id), name: t.names[id], sub: <p className={lines.small}>{text(id, 'now')}</p> })} />
      )}
      {saved ? (
        <section className={`${settings.card} ${styles.reset}`} aria-label={messages.reset.title}>
          <ResetToDefault
            reason
            sub={t.resetSub}
            lines={ALL.filter((what) => saved.defaults[what] !== null && saved.now[what] !== saved.defaults[what]).map((what) => ({ label: t.names[what], now: text(what, 'now'), standard: text(what, 'defaults') }))}
            send={(reason) => api('/admin/login/reset', { method: 'POST', body: { reason } })}
            onDone={() => void load()}
          />
        </section>
      ) : null}
      {saved && open ? (
        <ChangeDialog
          key={open}
          what={open}
          saved={saved}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            toast(messages.settings.saved);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}

function ChangeDialog({ what, saved, onClose, onDone }: { what: What; saved: LoginSettingsView; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.loginSet;
  const now = saved.now[what];
  // "remember": the number as text; '' = no right number yet.
  const [value, setValue] = useState(now ?? '');
  const [solved, setSolved] = useState(false);
  const mustSolve = what === 'captcha' && value !== now && value !== 'off';
  return (
    <ReasonDialog
      title={t.names[what]}
      sub={t.about[what]}
      button={messages.staff.save}
      blocked={value === '' || value === now || (mustSolve && !solved)}
      send={(reason) => api('/admin/login', { method: 'POST', body: { what, value, reason } })}
      onClose={onClose}
      onDone={onDone}
    >
      {what === 'remember' ? (
        <DaysPick label={messages.admin.daysLabel} choices={DAYS} value={value === '' ? undefined : Number(value)} onChange={(n) => setValue(n === undefined ? '' : String(n))} />
      ) : (
        <Choices
          what={what}
          now={now}
          can={saved.can[what]}
          value={value}
          onChange={(next) => {
            setSolved(false);
            setValue(next);
          }}
        />
      )}
      {what === 'email' && value ? <TestEmail key={value} provider={value} /> : null}
      {mustSolve ? <TestCaptcha key={value} provider={value as 'turnstile' | 'recaptcha'} siteKey={saved.siteKeys[value] ?? null} solved={solved} onSolved={() => setSolved(true)} /> : null}
    </ReasonDialog>
  );
}

/** One line for each company or way; what cannot be chosen says why. */
function Choices({ what, now, can, value, onChange }: { what: Exclude<What, 'remember'>; now: string | null; can: string[]; value: string; onChange: (value: string) => void }) {
  const { messages } = usePreferences();
  const t = messages.loginSet;
  const why = what === 'method' ? t.noSms : messages.maps.noKey;
  const hint = (id: string) => (id === 'off' ? t.offHint[what as keyof typeof t.offHint] : t.hints[id as keyof typeof t.hints]);
  return (
    <>
      <div role="radiogroup" aria-label={t.names[what]} className={policy.choices}>
        {CHOICES[what].map((id) => {
          const ready = can.includes(id);
          return (
            <button key={id} type="button" role="radio" data-first={id === value || undefined} aria-checked={id === value} disabled={!ready} className={`${policy.choice} ${styles.one}`} onClick={() => onChange(id)}>
              <span className={policy.dot} />
              <span className={policy.rowText}>
                <span className={styles.name}>
                  <span className={policy.choiceTitle}>{t.values[id as keyof typeof t.values]}</span>
                  {!ready || id === now ? (
                    <Badge tone={ready ? 'ok' : 'off'} className={styles.state}>
                      {ready ? messages.maps.using : why}
                    </Badge>
                  ) : null}
                </span>
                <span className={policy.choiceSub}>{hint(id)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {can.length < CHOICES[what].length ? <p className={styles.hint}>{what === 'method' ? t.smsHint : messages.maps.keyHint}</p> : null}
    </>
  );
}

function TestEmail({ provider }: { provider: string }) {
  const { messages } = usePreferences();
  const t = messages.loginSet;
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ to: string }>('/admin/login/test-email', { method: 'POST', body: { provider } });
    setBusy(false);
    if (res.ok) setTo(res.data.to);
    else setError(adminErrorText(messages, res));
  };
  return (
    <div className={styles.try}>
      {to ? (
        <p className={styles.good} role="status">
          {fill(t.testSent, { email: to })}
        </p>
      ) : (
        <Button variant="outline" fullWidth disabled={busy} aria-busy={busy} onClick={() => void go()}>
          {t.testEmail}
        </Button>
      )}
      {error ? <OneLine className={settings.error}>{error}</OneLine> : null}
    </div>
  );
}

function TestCaptcha({ provider, siteKey, solved, onSolved }: { provider: 'turnstile' | 'recaptcha'; siteKey: string | null; solved: boolean; onSolved: () => void }) {
  const { messages } = usePreferences();
  const t = messages.loginSet;
  const [error, setError] = useState<string | null>(null);
  const check = async (token: string | null) => {
    if (!token) return;
    const res = await api('/admin/login/test-captcha', { method: 'POST', body: { provider, token } });
    if (res.ok) return onSolved();
    // Not by itself again: a wrong key would ask for ever.
    setError(adminErrorText(messages, res));
  };
  return (
    <div className={styles.try}>
      {solved ? (
        <p className={styles.good} role="status">
          {t.works}
        </p>
      ) : error ? (
        <>
          <OneLine className={settings.error}>{error}</OneLine>
          <Button variant="outline" fullWidth onClick={() => setError(null)}>
            {messages.otp.captchaRetry}
          </Button>
        </>
      ) : (
        <>
          <p className={styles.hint}>{t.solve}</p>
          <Captcha using={{ provider, siteKey }} onToken={(token) => void check(token)} />
        </>
      )}
    </div>
  );
}
