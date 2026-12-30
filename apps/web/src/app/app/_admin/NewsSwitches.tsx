'use client';

import { useCallback, useState } from 'react';
import type { NewsGroup } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { Switch } from '../../../components/Switch';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import { newsIcon } from '../_news/NewsList';
import settings from '../Settings.module.css';
import styles from './NewsSwitches.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

interface NewsKindsView {
  kinds: { kind: string; group: NewsGroup; title: string; text: string }[];
  off: string[];
  defaults: string[];
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

/**
 * Aangan control > Notifications (V4-11: every kind ON / OFF; Phase 10.2). On a computer the subjects stand left and the
 * kinds of the chosen one right; on a phone a subject opens under itself. Nothing changes until Save, reason and code.
 */
export function NewsSwitches() {
  const { messages, locale } = usePreferences();
  const t = messages.newsSwitch;
  const { on: onText, off: offText } = messages.security;
  const toast = useToast();
  const [saved, setSaved] = useState<NewsKindsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [changed, setChanged] = useState<string[] | null>(null);
  const [open, setOpen] = useState<NewsGroup>('ACCOUNT');
  // Only a phone folds it: a computer always shows the kinds of one subject.
  const [folded, setFolded] = useState(true);
  const [asking, setAsking] = useState(false);
  const load = useCallback(async () => {
    const res = await api<NewsKindsView>(`/admin/news?locale=${locale}`);
    setFailed(!res.ok);
    if (res.ok) setSaved(res.data);
  }, [locale]);
  useRefresh(load);
  const dirty = saved !== null && changed !== null && !same(changed, saved.off);
  useUnfinished(dirty, 'page');

  if (!saved) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={6} label={messages.common.loading} />;
  const off = dirty ? changed : saved.off;
  const groups = [...new Set(saved.kinds.map((k) => k.group))];
  const count = [...off, ...saved.off].filter((k) => off.includes(k) !== saved.off.includes(k)).length;
  const send = (next: string[]) => (reason: string) => api('/admin/news', { method: 'POST', body: { off: next, reason } });
  const done = (next: string[]) => {
    setSaved({ ...saved, off: next });
    setChanged(null);
    setAsking(false);
  };

  return (
    <div className={styles.page}>
      <div className={styles.grid}>
        {groups.map((group) => {
          const kinds = saved.kinds.filter((k) => k.group === group);
          const quiet = kinds.filter((k) => off.includes(k.kind)).length;
          const chosen = group === open;
          const [name] = messages.news.groups[group];
          return (
            <div key={group} className={styles.subject}>
              <button
                type="button"
                className={styles.name}
                aria-expanded={chosen}
                data-folded={folded}
                onClick={() => {
                  setFolded(chosen && !folded);
                  setOpen(group);
                }}
              >
                <span className={styles.mark} aria-hidden="true">
                  <Icon path={newsIcon(group)} size={20} strokeWidth={1.9} />
                </span>
                <span className={styles.words}>
                  <span>{name}</span>
                  <span className={quiet ? styles.some : undefined}>{quiet ? fill(t.someOff, { n: quiet, all: kinds.length }) : fill(t.allOn, { n: kinds.length })}</span>
                </span>
                <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} className={styles.arrow} />
              </button>
              {chosen ? (
                <section className={styles.kinds} aria-label={name} data-folded={folded}>
                  <p className={styles.head}>{name}</p>
                  {kinds.map(({ kind, title, text }) => (
                    <div key={kind} className={styles.kind}>
                      <Switch label={title} on={!off.includes(kind)} onText={onText} offText={offText} onChange={(on) => setChanged(on ? off.filter((k) => k !== kind) : [...off, kind])} />
                      <p>{text}</p>
                    </div>
                  ))}
                </section>
              ) : null}
            </div>
          );
        })}
      </div>
      <section className={`${settings.card} ${styles.save}`} aria-label={t.save}>
        <p>{dirty ? fill(t.changed, { n: count }) : t.how}</p>
        <div>
          <Button fullWidth disabled={!dirty} onClick={() => setAsking(true)}>
            {t.save}
          </Button>
          <ResetToDefault
            reason
            sub={t.askSub}
            lines={saved.kinds.filter((k) => saved.off.includes(k.kind) !== saved.defaults.includes(k.kind)).map((k) => ({ label: k.title, now: saved.off.includes(k.kind) ? offText : onText, standard: saved.defaults.includes(k.kind) ? offText : onText }))}
            send={send(saved.defaults)}
            onDone={() => done(saved.defaults)}
          />
        </div>
      </section>
      {asking ? (
        <ReasonDialog
          title={t.ask}
          sub={t.askSub}
          button={t.save}
          send={send(off)}
          onClose={() => setAsking(false)}
          onDone={() => {
            done(off);
            toast(messages.settings.saved);
          }}
        />
      ) : null}
    </div>
  );
}
