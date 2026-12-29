'use client';

import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { useMessages } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import styles from './MyShop.module.css';
import type { OwnShop } from './vendor-types';

/** The "Verified" badge in "My shop" (P6; Phase 8.4): asked with one tap, Super Admin looks at the shop. `unsaved`: what he typed is not the shop yet. */
export function BadgeBox({ shop, unsaved, onChanged }: { shop: OwnShop; unsaved: boolean; onChanged: () => Promise<void> }) {
  const messages = useMessages();
  const t = messages.myShop.badge;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { verified, waiting, refused } = shop.badge;
  const ready = shop.publicId !== null && shop.address !== null && !unsaved;
  const send = async (path: string, done: string) => {
    setBusy(true);
    const res = await api(`/vendor/shop/${path}`, { method: 'POST', body: {} });
    await onChanged();
    setBusy(false);
    toast(res.ok ? done : messages.help.wrong.FAIL);
  };
  return (
    <section className={styles.badge} aria-label={t.title}>
      <h3>
        {t.title}
        {verified ? <Badge tone="verified">{messages.site.vendors.verified}</Badge> : waiting ? <Badge tone="warn">{messages.rera.checking}</Badge> : null}
      </h3>
      <p>{verified ? t.has : waiting ? t.waiting : refused ? fill(t.refused, { r: refused.reason }) : t.none}</p>
      {verified ? null : waiting ? (
        <button type="button" disabled={busy} onClick={() => void send('badge/take-back', t.backDone)}>
          {t.back}
        </button>
      ) : ready ? (
        <button type="button" data-main disabled={busy} onClick={() => void send('badge', t.sent)}>
          {t.ask}
        </button>
      ) : (
        <p className={styles.need}>{t.need}</p>
      )}
    </section>
  );
}
