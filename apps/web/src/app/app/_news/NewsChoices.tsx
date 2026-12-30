'use client';

import { NEWS_ALWAYS, type NewsChoice, type NewsGroup, newsGroupsFor } from '@aangan/validation';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { Switch } from '../../../components/Switch';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { LOCK } from '../../../lib/page-icons';
import { isPhone, pushOff, pushOn, type PushState, pushState } from '../../../lib/push';
import { useMember } from '../member-context';
import settings from '../Settings.module.css';
import { newsIcon } from './NewsList';
import styles from './News.module.css';
import type { NewsNumbers } from './useNews';

const locked = (group: NewsGroup): group is (typeof NEWS_ALWAYS)[number] => (NEWS_ALWAYS as readonly string[]).includes(group);

/** "What do you want to hear, and where" (Common p3, notification preferences). Every tap counts at once. */
export function NewsChoices() {
  const { messages, locale } = usePreferences();
  const t = messages.news;
  const toast = useToast();
  const { role } = useMember();
  const [push, setPush] = useState<PushState | null>(null);
  const [key, setKey] = useState('');
  const [off, setOff] = useState<NewsChoice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const [state, numbers, choices] = await Promise.all([pushState(), api<NewsNumbers>('/news/numbers'), api<{ off: NewsChoice[] }>('/news/choices')]);
    if (!numbers.ok || !choices.ok) return setFailed(true);
    // On in the browser, but switched off for this login: off.
    setPush(state === 'ON' && !numbers.data.device ? 'OFF' : state);
    setKey(numbers.data.key);
    setOff(choices.data.off);
  }, []);
  useEffect(() => void load(), [load]);

  const here = async (on: boolean) => {
    setBusy(true);
    const done = on ? await pushOn(key, locale) : (await pushOff()) ? 'OFF' : 'FAILED';
    setBusy(false);
    if (done === 'NO') return;
    if (done === 'FAILED') return toast(t.failed);
    setPush(done);
    toast(done === 'ON' ? t.isOn : done === 'OFF' ? t.isOff : t.blocked);
  };
  const choose = async (group: NewsChoice, on: boolean) => {
    const before = off ?? [];
    const next = on ? before.filter((g) => g !== group) : [...before, group];
    setOff(next);
    const res = await api('/news/choices', { method: 'POST', body: { off: next } });
    if (res.ok) return;
    setOff(before);
    toast(t.failed);
  };

  if (failed) return <LoadFailed onRetry={() => void load()} />;
  if (!off || !push) return <SkeletonList rows={4} label={messages.common.loading} />;
  const words = { onText: messages.security.on, offText: messages.security.off };
  const stuck = push === 'CANNOT' ? [t.cannot, t.cannotSub] : push === 'BLOCKED' ? [t.blocked, t.blockedSub] : null;
  const place = isPhone() ? t.onPhone : t.onComputer;
  return (
    <div className={settings.wrap}>
      <div className={settings.col}>
        <section className={settings.card} aria-label={place}>
          <p className={settings.heading}>{place}</p>
          {stuck ? (
            <div className={styles.stuck}>
              <p>{stuck[0]}</p>
              <p>{stuck[1]}</p>
            </div>
          ) : (
            <>
              <Switch label={t.show} on={push === 'ON'} {...words} onChange={(on) => !busy && void here(on)} />
              <p className={styles.under}>{t.showSub}</p>
            </>
          )}
        </section>
      </div>
      <div className={settings.col}>
        <section className={settings.card} aria-label={t.what}>
          <p className={settings.heading}>{t.what}</p>
          <ul className={styles.groups}>
            {newsGroupsFor(role).map((group) => {
              const [name, sub] = t.groups[group];
              return (
                <li key={group} className={styles.group}>
                  <span className={styles.mark} aria-hidden="true">
                    <Icon path={newsIcon(group)} size={20} strokeWidth={1.9} />
                  </span>
                  <div className={styles.words}>
                    {locked(group) ? (
                      <p className={styles.always}>
                        {name}
                        <span>
                          <Icon path={LOCK} size={14} strokeWidth={2} />
                          {t.always}
                        </span>
                      </p>
                    ) : (
                      <Switch label={name ?? ''} on={!off.includes(group)} {...words} onChange={(on) => void choose(group, on)} />
                    )}
                    <p className={styles.under}>{sub}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
