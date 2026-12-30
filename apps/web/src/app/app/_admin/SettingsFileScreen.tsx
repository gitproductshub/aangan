'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText, todayDay } from '../../../lib/date';
import { saveFile } from '../../../lib/save-codes';
import settings from '../Settings.module.css';
import { actionText, factText } from './audit-text';
import type { AuditFact } from './control-types';
import look from './Listings.module.css';
import { adminErrorText } from './member-types';
import { ReasonDialog } from './ReasonDialog';
import styles from './SettingsFile.module.css';

interface Difference {
  action: string;
  facts: AuditFact[];
}
interface Picked {
  text: string;
  at: string;
  changes: Difference[];
}
/** The server takes no longer one. */
const LONGEST = 60_000;

/** Aangan control > "Settings as a file" (P1 Master Control "export / import"; Phase 10.6): keep them, or see what a kept file would change and then use it. */
export function SettingsFileScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.settingsFile;
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [asking, setAsking] = useState(false);

  const keep = async () => {
    setBusy(true);
    setError(null);
    const res = await api<object>('/admin/settings-file');
    setBusy(false);
    if (!res.ok) return setError(adminErrorText(messages, res));
    saveFile(`aangan-settings-${todayDay()}.json`, 'application/json', JSON.stringify(res.data, null, 2));
  };
  const check = async (file: File | undefined) => {
    if (!file) return;
    setPicked(null);
    setError(null);
    if (file.size > LONGEST) return setError(t.errFile);
    setBusy(true);
    const text = await file.text();
    const res = await api<Difference[]>('/admin/settings-file/check', { method: 'POST', body: { file: text } });
    setBusy(false);
    if (!res.ok) return setError(adminErrorText(messages, res));
    setPicked({ text, at: String((JSON.parse(text) as { at?: unknown }).at), changes: res.data });
  };

  return (
    <div className={look.limits}>
      <section className={settings.card} aria-label={t.save}>
        <p className={settings.heading}>{t.save}</p>
        <p className={settings.sub}>{t.saveSub}</p>
        <Button fullWidth disabled={busy} aria-busy={busy} onClick={() => void keep()}>
          {t.saveDo}
        </Button>
        <p className={`${settings.sub} ${styles.history}`}>{t.history}</p>
        <Link href="/app/settings/activity?of=settings" className={`${settings.row} ${settings.link}`}>
          {messages.activity.title}
          <Icon path={ICON.chevronRight} size={16} />
        </Link>
      </section>
      <section className={settings.card} aria-label={t.use}>
        <p className={settings.heading}>{t.use}</p>
        <p className={settings.sub}>{t.useSub}</p>
        <Button variant="outline" fullWidth disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
          {t.pick}
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label={t.pick}
          onChange={(e) => {
            void check(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {error ? <OneLine className={settings.error}>{error}</OneLine> : null}
        {picked ? (
          <div className={styles.found} role="status">
            <p className={styles.head}>{fill(t.from, { d: dateText(picked.at), t: timeText(picked.at) })}</p>
            {picked.changes.length === 0 ? (
              <p className={settings.sub}>{t.same}</p>
            ) : (
              <>
                <p className={settings.sub}>{t.changes}</p>
                <ul className={styles.changes}>
                  {picked.changes.map((change, i) => (
                    <li key={`${change.action} ${i}`}>
                      <b>{actionText(messages, change.action)}</b>
                      {change.facts.map((fact, at) => (
                        <span key={`${fact.what} ${at}`}>{factText(messages, fact, locale)}</span>
                      ))}
                    </li>
                  ))}
                </ul>
                <Button fullWidth onClick={() => setAsking(true)}>
                  {t.useDo}
                </Button>
              </>
            )}
          </div>
        ) : null}
      </section>
      {asking && picked ? (
        <ReasonDialog
          title={t.ask}
          sub={t.askSub}
          button={t.useDo}
          send={(reason) => api('/admin/settings-file', { method: 'POST', body: { file: picked.text, reason } })}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            setPicked(null);
            toast(t.done);
          }}
        />
      ) : null}
    </div>
  );
}
