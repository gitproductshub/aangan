'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { HomeSetup } from '../../../components/vendor/HomeSetup';
import styles from '../../../components/vendor/HomeSetup.module.css';
import { forgetSetup } from '../../../components/vendor/setup-picks';
import { askText, SETUP_TAP } from '../../../components/vendor/setup-text';
import type { ShopCard } from '../../../components/vendor/shop-look';
import { takeTap } from '../_agreement/then';
import { AskDialog } from '../_enquiry/AskDialog';
import { type EnquiryFull, wordsOf } from '../_enquiry/enquiry-types';
import { SetupDone } from './SetupDone';

/** The Home Setup Package in the panel of a customer (Phase 8.6): what he chose here or on the website, one question to all of these shops, then their numbers. */
export function SetupScreen({ city }: { city?: string }) {
  const { messages } = usePreferences();
  const t = messages.homeSetup;
  const router = useRouter();
  const toast = useToast();
  const [asking, setAsking] = useState(() => takeTap(SETUP_TAP) === 'number');
  const [done, setDone] = useState<EnquiryFull[] | null>(null);
  if (done) return <SetupDone asked={done} onAgain={() => setDone(null)} />;
  const words = { ...wordsOf(messages, 'shop'), ask: t.title, sure: t.sure, openNumber: t.open };
  const ask = (shops: ShopCard[]) => (
    <>
      <button type="button" className={styles.go} disabled={shops.length === 0} aria-haspopup="dialog" onClick={() => setAsking(true)}>
        {shops.length ? askText(shops.length, t) : t.pickFirst}
      </button>
      {asking && shops.length ? (
        <AskDialog
          about={{ shopIds: shops.map((s) => s.id) }}
          words={words}
          onClose={() => setAsking(false)}
          onDone={(asked) => {
            setAsking(false);
            forgetSetup();
            setDone(asked);
            toast(t.opened);
            window.scrollTo({ top: 0 });
          }}
        />
      ) : null}
    </>
  );
  return <HomeSetup panel city={city} onCity={(id) => router.replace(`/app/home-setup?city=${id}`, { scroll: false })} shopHref={(id) => `/app/find/vendors/${id}`} action={ask} />;
}
