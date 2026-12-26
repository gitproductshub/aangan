'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { endUnfinished } from '../../../lib/unfinished';
import type { PrivateFull } from '../_diary/diary-types';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { failText } from '../_property/property-errors';
import { STATUS_TONE } from '../_property/property-types';
import styles from './Network.module.css';

const DOORS = ['WEBSITE', 'NETWORK'] as const;

/** On a private property of the diary: "one tap: website or Broker Network" (P4). It becomes a draft that he completes and sends; the private page stays. */
export function PutUp({ property: p }: { property: PrivateFull }) {
  const { messages } = usePreferences();
  const t = messages.network.diary;
  const router = useRouter();
  const toast = useToast();
  const [door, setDoor] = useState<(typeof DOORS)[number] | null>(null);
  const go = async (): Promise<string | null> => {
    const res = await api<{ id: string }>(`/broker/diary/property/${p.id}/put-up`, { method: 'POST', body: { door } });
    if (!res.ok) return failText(res.error.code, messages);
    toast(t.made);
    await endUnfinished();
    router.push(`/app/listings/${res.data.id}/edit`);
    return null;
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={p.listing ? t.there : t.title}>
      <h3 className={property.partTitle}>{p.listing ? t.there : t.title}</h3>
      {p.listing ? <Badge tone={STATUS_TONE[p.listing.status]}>{messages.property.status[p.listing.status]}</Badge> : null}
      <p className={property.nowText}>{p.listing ? t.thereSub : t.sub}</p>
      {p.listing ? (
        <div className={property.acts}>
          <Link href={`/app/listings/${p.listing.id}`} className={`${property.act} ${property.first}`}>
            {t.open}
          </Link>
        </div>
      ) : (
        <div className={styles.up}>
          {DOORS.map((d) => (
            <Button key={d} fullWidth variant="secondary" onClick={() => setDoor(d)}>
              {t[d]}
            </Button>
          ))}
        </div>
      )}
      {door ? <AskCard title={t.ask[door]} sub={t.askSub} button={t.go} yes={go} onClose={() => setDoor(null)} /> : null}
    </section>
  );
}
