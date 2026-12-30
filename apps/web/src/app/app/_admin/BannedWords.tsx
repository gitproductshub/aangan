'use client';

import { cleanBannedWord, isBannedWord, LIMITS, MOST_BANNED_WORDS } from '@aangan/validation';
import Link from 'next/link';
import { type FormEvent, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { SEARCH } from '../../../lib/page-icons';
import settings from '../Settings.module.css';
import rules from './AgreementRules.module.css';
import styles from './BannedWords.module.css';
import { Nothing, TICK } from './ControlTable';
import look from './Listings.module.css';
import { SaveCard } from './SaveCard';
import { useRefresh } from './useRefresh';

/** One line of GET /admin/words/places. */
interface WordPlace {
  kind: 'LISTING' | 'PROJECT' | 'SHOP';
  id: string;
  memberId: string;
  name: string;
  text: string;
}
const WHERE: Record<WordPlace['kind'], (p: WordPlace) => string> = { LISTING: (p) => `/app/listings/${p.id}`, PROJECT: (p) => `/app/projects/${p.id}`, SHOP: (p) => `/app/members/${p.memberId}` };

/** Aangan control > "Words not allowed" (P1 "Badword filter"; Phase 10.10): the list for all members, and where a word of it stands already. */
export function BannedWords() {
  const { messages } = usePreferences();
  const t = messages.bannedWords;
  const [saved, setSaved] = useState<{ words: string[]; defaults: string[] } | null>(null);
  const [failed, setFailed] = useState(false);
  /** null = as it is saved. */
  const [next, setNext] = useState<string[] | null>(null);
  const [typed, setTyped] = useState('');
  const [looked, setLooked] = useState<{ word: string; items: WordPlace[] | null; failed?: boolean } | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ words: string[]; defaults: string[] }>('/admin/words');
    setFailed(!res.ok);
    if (res.ok) setSaved(res.data);
  }, []);
  useRefresh(load);
  if (!saved) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const words = next ?? saved.words;
  const word = cleanBannedWord(typed);
  const twice = words.includes(word);
  const full = words.length >= MOST_BANNED_WORDS;
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!isBannedWord(word) || twice || full) return;
    setNext([word, ...words]);
    setTyped('');
  };
  const find = async (one: string) => {
    setLooked({ word: one, items: null });
    const res = await api<{ items: WordPlace[] }>(`/admin/words/places?word=${encodeURIComponent(one)}`);
    // Meanwhile he may have tapped another one.
    setLooked((now) => (now?.word !== one ? now : res.ok ? { word: one, items: res.data.items } : { word: one, items: null, failed: true }));
  };
  const linesTo = (to: string[]) => [
    ...to.filter((w) => !saved.words.includes(w)).map((w) => ({ label: w, now: t.notIn, standard: t.inList })),
    ...saved.words.filter((w) => !to.includes(w)).map((w) => ({ label: w, now: t.inList, standard: t.notIn })),
  ];
  return (
    <div className={rules.page}>
      <SaveCard<string[]>
        title={t.list}
        sub={t.listSub}
        value={words}
        standard={saved.defaults}
        linesTo={linesTo}
        save={t.save}
        ask={t.ask}
        askSub={t.askSub}
        send={(list, reason) => api('/admin/words', { method: 'POST', body: { words: list, reason } })}
        onSaved={() => {
          setNext(null);
          void load();
        }}
      >
        <form className={styles.add} onSubmit={add}>
          <TextField label={t.word} placeholder={t.wordPh} autoComplete="off" maxLength={LIMITS.bannedWord} value={typed} error={twice && typed ? t.twice : full ? fill(t.full, { n: MOST_BANNED_WORDS }) : undefined} onChange={(e) => setTyped(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={!isBannedWord(word) || twice || full}>
            {t.add}
          </Button>
        </form>
        {words.length ? (
          <>
            <p className={styles.count}>{fill(t.count, { n: words.length })}</p>
            <ul className={styles.words}>
              {words.map((w) => (
                <li key={w} data-new={!saved.words.includes(w) || undefined} data-on={looked?.word === w || undefined}>
                  <button type="button" aria-pressed={looked?.word === w} onClick={() => void find(w)}>
                    {w}
                  </button>
                  <button type="button" aria-label={fill(t.off, { w })} onClick={() => setNext(words.filter((x) => x !== w))}>
                    <Icon path={ICON.close} size={14} strokeWidth={2.4} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className={styles.count}>{t.none}</p>
        )}
      </SaveCard>
      <section className={`${settings.card} ${rules.card}`} aria-label={t.where} aria-live="polite">
        <p className={settings.heading}>{t.where}</p>
        <p className={settings.sub}>{t.whereSub}</p>
        {!looked ? (
          <Nothing icon={SEARCH} title={t.where} />
        ) : looked.failed ? (
          <LoadFailed onRetry={() => void find(looked.word)} />
        ) : !looked.items ? (
          <SkeletonList rows={2} label={messages.common.loading} />
        ) : looked.items.length === 0 ? (
          <Nothing icon={TICK} good title={fill(t.nowhere, { w: looked.word })} />
        ) : (
          <>
            <p className={styles.count}>{fill(t.found, { w: looked.word, n: looked.items.length })}</p>
            <ul className={styles.places}>
              {looked.items.map((p) => (
                <li key={`${p.kind} ${p.id}`}>
                  <Link href={WHERE[p.kind](p)} prefetch={false} className={`${settings.row} ${settings.link} ${look.toAll}`}>
                    <span className={styles.place}>
                      <small>{t.places[p.kind]}</small>
                      <b>{p.name}</b>
                      <span>{p.text}</span>
                    </span>
                    <Icon path={ICON.chevronRight} size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
