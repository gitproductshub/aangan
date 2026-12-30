'use client';

import { isFreeListings, isPerDay, isVideoMinutes } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import look from './Listings.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

interface Values {
  free: number;
  videoMinutes: number;
  /** Properties and enquiries of one member in one day (V5-24). */
  perDay: Record<Daily, number>;
}
type Daily = 'listings' | 'enquiries';
type Setting = Values & { defaults: Values };

/** Settings > Listings: how many a customer has for free (P5 Bechna), how long a video may be (owner, 25/12/2026), and the numbers of one day (V5-24). */
export function ListingSettings() {
  const { messages } = usePreferences();
  const t = messages.listings;
  const [setting, setSetting] = useState<Setting | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Setting>('/admin/listings/settings');
    setFailed(!res.ok);
    if (res.ok) setSetting(res.data);
  }, []);
  useRefresh(load);
  if (!setting) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={2} label={messages.common.loading} />;
  const { defaults } = setting;
  return (
    <>
      <div className={look.limits}>
        <NumberSetting
          title={t.limitTitle}
          sub={t.limitSub}
          label={t.limitLabel}
          hint={t.limitHint}
          ask={t.limitAsk}
          askSub={t.limitAskSub}
          now={setting.free}
          standard={defaults.free}
          usual={[1, 2, 3, 5, 10]}
          allowed={isFreeListings}
          words={(n) => (n === 1 ? t.limitOne : fill(t.limitN, { n }))}
          send={(free, reason) => api('/admin/listings/settings', { method: 'POST', body: { free, reason } })}
          onSaved={() => void load()}
        >
          <Link href="/app/listings" className={`${settings.row} ${settings.link} ${look.toAll}`}>
            {t.allLink}
            <Icon path={ICON.chevronRight} size={16} />
          </Link>
        </NumberSetting>
        <NumberSetting
          title={t.videoTitle}
          sub={t.videoSub}
          label={t.videoLabel}
          hint={t.videoHint}
          ask={t.videoAsk}
          askSub={t.videoAskSub}
          note={(n) => (n > defaults.videoMinutes ? t.videoLong : null)}
          now={setting.videoMinutes}
          standard={defaults.videoMinutes}
          usual={[1, 2, 4, 6, 10]}
          allowed={isVideoMinutes}
          words={(n) => (n === 1 ? t.videoOne : fill(t.videoN, { n }))}
          send={(minutes, reason) => api('/admin/listings/settings/video', { method: 'POST', body: { minutes, reason } })}
          onSaved={() => void load()}
        />
        {(['listings', 'enquiries'] as const).map((what) => (
          <NumberSetting
            key={what}
            title={what === 'listings' ? t.dayTitle : t.askTitle}
            sub={what === 'listings' ? t.daySub : t.askSub}
            label={t.dayLabel}
            hint={t.dayHint}
            ask={t.dayAsk}
            askSub={t.dayAskSub}
            now={setting.perDay[what]}
            standard={defaults.perDay[what]}
            usual={[3, 5, 10, 20, 50]}
            allowed={isPerDay}
            words={(n) => (what === 'listings' ? (n === 1 ? t.limitOne : fill(t.limitN, { n })) : n === 1 ? t.askOne : fill(t.askN, { n }))}
            send={(most, reason) => api('/admin/listings/settings/per-day', { method: 'POST', body: { what, most, reason } })}
            onSaved={() => void load()}
          />
        ))}
      </div>
    </>
  );
}

/** One whole number of "Aangan control": the usual ones in a list, any other one typed; saved with the authenticator code. */
export function NumberSetting({
  title,
  sub,
  label,
  hint,
  ask,
  askSub,
  note,
  now,
  standard,
  usual,
  allowed,
  words,
  send,
  onSaved,
  children,
}: {
  title: string;
  sub: string;
  label: string;
  hint: string;
  ask: string;
  askSub: string;
  /** What this number means, when there is something to know about it. */
  note?: (n: number) => string | null;
  now: number;
  standard: number;
  usual: readonly number[];
  allowed: (n: number) => boolean;
  words: (n: number) => string;
  send: (n: number, reason: string) => ReturnType<typeof api>;
  onSaved: () => void;
  children?: ReactNode;
}) {
  const { messages } = usePreferences();
  const t = messages.listings;
  const toast = useToast();
  // null = as saved; `other` = the text of a number that is not in the list.
  const [chosen, setChosen] = useState<number | null>(null);
  const [other, setOther] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const [saving, setSaving] = useState(false);
  const next = other !== null ? Number(other) : (chosen ?? now);
  const dirty = (other !== null || chosen !== null) && next !== now;
  const good = allowed(next);
  const about = good ? note?.(next) : null;
  useUnfinished(dirty, 'page');
  const saved = () => {
    setChosen(null);
    setOther(null);
    setSaving(false);
    onSaved();
  };
  return (
    <section className={`${settings.card} ${look.limit}`} aria-label={title}>
      <p className={settings.heading}>{title}</p>
      <p className={settings.sub}>{sub}</p>
      <div className={look.limitForm}>
        <SelectBox
          label={label}
          text={`${label}: ${other !== null ? t.limitOther : words(next)}`}
          value={other !== null ? 'other' : String(next)}
          options={[...[...new Set([...usual, next])].filter(allowed).sort((a, b) => a - b).map((n) => ({ value: String(n), label: words(n) })), { value: 'other', label: t.limitOther }]}
          onChange={(v) => {
            setLeft(false);
            setOther(v === 'other' ? '' : null);
            setChosen(v === 'other' ? null : Number(v));
          }}
        />
        {other !== null ? <TextField label={t.limitOther} value={other} inputMode="numeric" autoComplete="off" help={hint} error={left && !good ? hint : undefined} onBlur={() => setLeft(true)} onChange={(e) => setOther(e.target.value.replace(/\D/g, '').slice(0, 2))} /> : null}
        {about ? (
          <p className={look.note} role="note">
            {about}
          </p>
        ) : null}
      </div>
      <Button fullWidth disabled={!dirty || !good} onClick={() => setSaving(true)}>
        {t.limitSave}
      </Button>
      <ResetToDefault sub={askSub} lines={now === standard ? [] : [{ label, now: words(now), standard: words(standard) }]} send={(reason) => send(standard, reason)} onDone={saved} />
      {children}
      {saving ? (
        <ReasonDialog
          title={ask}
          sub={`${words(now)} → ${words(next)}. ${askSub}`}
          button={t.limitSave}
          send={(reason) => send(next, reason)}
          onClose={() => setSaving(false)}
          onDone={() => {
            toast(messages.settings.saved);
            saved();
          }}
        />
      ) : null}
    </section>
  );
}
