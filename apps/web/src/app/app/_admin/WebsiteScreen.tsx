'use client';

import { HOME_NEWEST } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { GLOBE, NOTE, STAR, TALK } from '../../../lib/page-icons';
import { ADD_ICON } from '../../../lib/panel-nav';
import { PIN } from './MemberRows';
import { type OwnGroup, type OwnText, WEBSITE } from './own-texts';
import styles from './OwnTexts.module.css';
import { SaveCard } from './SaveCard';
import { TextGroups } from './TextGroups';
import { useRefresh } from './useRefresh';

const ICONS: Record<(typeof WEBSITE)[number]['id'], string> = { home: GLOBE, explore: STAR, about: TALK, directory: PIN, events: ADD_ICON.visit, end: NOTE };

/** Aangan control > Website (P1 "Home page aur website content control"; Phase 10.11): the words of each page, and how many new properties stand on Home. */
export function WebsiteScreen({ texts }: { texts: Record<string, OwnText> }) {
  const { messages } = usePreferences();
  const t = messages.ownTexts;
  const router = useRouter();
  const groups: OwnGroup[] = WEBSITE.map(({ id, link, keys }) => ({
    id,
    link,
    name: t.site[id],
    icon: ICONS[id],
    // A heading and the words under it ("...0" and "...1" of one place) open together.
    lines: keys.flatMap((key) => {
      const [text, under] = [texts[key], /\.\d+\.0$/.test(key) ? texts[`${key.slice(0, -1)}1`] : undefined];
      return !text || /\.\d+\.1$/.test(key) ? [] : [{ id: key, texts: under ? [text, under] : [text] }];
    }),
  }));
  return (
    <div className={styles.page}>
      <p className={styles.how}>{t.how}</p>
      <TextGroups area="APP" groups={groups} onSaved={() => router.refresh()} />
      <Newest />
    </div>
  );
}

function Newest() {
  const { messages } = usePreferences();
  const t = messages.ownTexts;
  const [saved, setSaved] = useState<{ newest: number; default: number } | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const load = useCallback(async () => {
    const res = await api<{ newest: number; default: number }>('/admin/site-home');
    if (res.ok) setSaved(res.data);
  }, []);
  useRefresh(load);
  if (!saved) return null;
  const words = (n: number) => (n === 0 ? t.noNewest : fill(t.newestN, { n }));
  return (
    <SaveCard<number>
      title={t.newest}
      sub={t.newestSub}
      value={next ?? saved.newest}
      standard={saved.default}
      linesTo={(to) => (to === saved.newest ? [] : [{ label: t.newest, now: words(saved.newest), standard: words(to) }])}
      save={messages.staff.save}
      ask={t.askNewest}
      askSub={t.askNewestSub}
      send={(newest, reason) => api('/admin/site-home', { method: 'POST', body: { newest, reason } })}
      onSaved={() => {
        setNext(null);
        void load();
      }}
    >
      <OptionGroup label={t.newest} value={String(next ?? saved.newest)} onChange={(v) => setNext(Number(v))} options={HOME_NEWEST.map((n) => ({ value: String(n), label: String(n) }))} />
    </SaveCard>
  );
}
