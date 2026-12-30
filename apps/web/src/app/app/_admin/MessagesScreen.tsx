'use client';

import { NEWS_ALWAYS, NEWS_CHOICES, type NewsGroup } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import type { Locale } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { LETTER, LOCK, PAPER, TALK } from '../../../lib/page-icons';
import { SHARE } from '../_board/ReachCard';
import { newsIcon } from '../_news/NewsList';
import { ControlTabs } from './ControlTable';
import { type OwnGroup, type OwnText, WHATSAPP_TEXTS } from './own-texts';
import styles from './OwnTexts.module.css';
import { TextGroups } from './TextGroups';
import { useRefresh } from './useRefresh';

/** One line of GET /admin/texts. */
interface ServerText {
  key: string;
  was: Record<Locale, string | null>;
  now: Record<Locale, string | null>;
}
const WHATSAPP_ICONS = { ask: TALK, share: SHARE, invite: PAPER };
type Tab = 'NEWS' | 'EMAIL' | 'WHATSAPP';
/** Emails with a code, and the ones that tell something. */
const CODE_MAILS = ['COMMON', 'LOGIN', 'REGISTER', 'ACCOUNT_DELETE', 'EMAIL_CHANGE_OLD', 'EMAIL_CHANGE_NEW'];

/** Aangan control > Messages (P1 "Notification, email, WhatsApp templates (language-wise)"; Phase 10.11): what Aangan writes to members, in three languages. */
export function MessagesScreen({ whatsapp }: { whatsapp: Record<string, OwnText> }) {
  const { messages } = usePreferences();
  const t = messages.ownTexts;
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('NEWS');
  return (
    <div className={styles.page}>
      <ControlTabs<Tab>
        label={t.messages}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'NEWS', label: t.tabs.NEWS },
          { value: 'EMAIL', label: t.tabs.EMAIL },
          { value: 'WHATSAPP', label: t.tabs.WHATSAPP },
        ]}
      />
      <p className={styles.how}>{t.tabHow[tab]}</p>
      {tab === 'WHATSAPP' ? (
        <TextGroups
          area="APP"
          groups={(['ask', 'share', 'invite'] as const).map((id) => ({
            id,
            name: t.ready[id],
            icon: WHATSAPP_ICONS[id],
            lines: WHATSAPP_TEXTS[id].flatMap(([line, key]) => (whatsapp[key] ? [{ id: line, label: t.whatsapp[line], texts: [whatsapp[key]] }] : [])),
          }))}
          onSaved={() => router.refresh()}
        />
      ) : (
        <ServerTexts key={tab} area={tab} />
      )}
    </div>
  );
}

function ServerTexts({ area }: { area: 'NEWS' | 'EMAIL' }) {
  const { messages } = usePreferences();
  const t = messages.ownTexts;
  const [items, setItems] = useState<ServerText[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<{ items: ServerText[] }>(`/admin/texts?area=${area}`);
    setFailed(!res.ok);
    if (res.ok) setItems(res.data.items);
  }, [area]);
  useRefresh(load);
  if (!items) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={6} label={messages.common.loading} />;
  const text = ({ key, was, now }: ServerText): OwnText => ({ keys: [key], was, now });
  const of = (start: string) => items.filter((x) => x.key.startsWith(`${start}.`));
  let groups: OwnGroup[];
  if (area === 'NEWS') {
    // "ENQUIRY.NEW.0" is the title and "ENQUIRY.NEW.1" the text under it.
    groups = [...NEWS_ALWAYS, ...NEWS_CHOICES].map((id: NewsGroup) => {
      const kinds = [...new Set(of(id).map((x) => x.key.replace(/\.\d$/, '')))];
      return { id, name: messages.news.groups[id][0] ?? id, icon: newsIcon(id), lines: kinds.map((kind) => ({ id: kind, texts: of(kind).map(text) })) };
    });
  } else {
    groups = (Object.keys(t.mails) as (keyof typeof t.mails)[]).map((id) => ({
      id,
      name: t.mails[id],
      icon: CODE_MAILS.includes(id) ? LOCK : LETTER,
      lines: of(id).map((x) => ({ id: x.key, label: t.parts[(x.key.split('.')[1] ?? '') as keyof typeof t.parts] ?? t.words, texts: [text(x)] })),
    }));
  }
  return <TextGroups area={area} groups={groups} onSaved={() => void load()} />;
}
