'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { isFreeListings } from '@aangan/validation';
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
import { BackToSettings } from './BackToSettings';
import look from './Listings.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

interface Setting {
  free: number;
  defaults: { free: number };
}
const USUAL = [1, 2, 3, 5, 10];

/** Settings > Listings: how many a customer has for free (P5 Bechna; owner, 25/12/2026: starts with 3, Super Admin changes it). */
export function ListingSettings() {
  const { messages } = usePreferences();
  const t = messages.listings;
  const toast = useToast();
  const [setting, setSetting] = useState<Setting | null>(null);
  const [failed, setFailed] = useState(false);
  // null = as saved; `other` = the text of a number that is not in the list.
  const [chosen, setChosen] = useState<number | null>(null);
  const [other, setOther] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Setting>('/admin/listings/settings');
    setFailed(!res.ok);
    if (res.ok) setSetting(res.data);
  }, []);
  useRefresh(load);
  const next = other !== null ? Number(other) : (chosen ?? setting?.free ?? 0);
  const dirty = setting !== null && (other !== null || chosen !== null) && next !== setting.free;
  useUnfinished(dirty, 'page');
  if (!setting) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={2} label={messages.common.loading} />;
  const words = (n: number) => (n === 1 ? t.limitOne : fill(t.limitN, { n }));
  const good = isFreeListings(next);
  const save = (free: number) => api(`/admin/listings/settings`, { method: 'POST', body: { free } });
  const saved = () => {
    setChosen(null);
    setOther(null);
    setSaving(false);
    void load();
  };
  return (
    <>
      <BackToSettings />
      <section className={`${settings.card} ${look.limit}`} aria-label={t.limitTitle}>
        <p className={settings.heading}>{t.limitTitle}</p>
        <p className={settings.sub}>{t.limitSub}</p>
        <div className={look.limitForm}>
          <SelectBox
            label={t.limitLabel}
            text={`${t.limitLabel}: ${other !== null ? t.limitOther : words(next)}`}
            value={other !== null ? 'other' : String(next)}
            options={[...[...new Set([...USUAL, next])].filter(isFreeListings).sort((a, b) => a - b).map((n) => ({ value: String(n), label: words(n) })), { value: 'other', label: t.limitOther }]}
            onChange={(v) => {
              setLeft(false);
              setOther(v === 'other' ? '' : null);
              setChosen(v === 'other' ? null : Number(v));
            }}
          />
          {other !== null ? (
            <TextField label={t.limitOther} value={other} inputMode="numeric" autoComplete="off" help={t.limitHint} error={left && !good ? t.limitHint : undefined} onBlur={() => setLeft(true)} onChange={(e) => setOther(e.target.value.replace(/\D/g, '').slice(0, 2))} />
          ) : null}
        </div>
        <Button fullWidth disabled={!dirty || !good} onClick={() => setSaving(true)}>
          {t.limitSave}
        </Button>
        <ResetToDefault sub={t.limitAskSub} lines={setting.free === setting.defaults.free ? [] : [{ label: t.limitLabel, now: words(setting.free), standard: words(setting.defaults.free) }]} send={() => save(setting.defaults.free)} onDone={saved} />
        <Link href="/app/listings" className={`${settings.row} ${settings.link} ${look.toAll}`}>
          {t.allLink}
          <Icon path={ICON.chevronRight} size={16} />
        </Link>
      </section>
      {saving ? (
        <ReasonDialog
          title={t.limitAsk}
          sub={`${words(setting.free)} → ${words(next)}. ${t.limitAskSub}`}
          button={t.limitSave}
          noReason
          send={() => save(next)}
          onClose={() => setSaving(false)}
          onDone={() => {
            toast(messages.settings.saved);
            saved();
          }}
        />
      ) : null}
    </>
  );
}
