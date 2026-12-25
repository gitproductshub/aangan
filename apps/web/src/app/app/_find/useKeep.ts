import { listingFacts } from '@aangan/validation';
import { useCallback } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import type { Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { changeKept, keepProperty, type KeptProperty, keptIds } from '../../../lib/kept';
import { useMember } from '../member-context';
import { depositOf, factsOf, photosOf, placeOf, priceOf, rateText, titleOf, wordsFor } from '../_property/property-types';
import type { OpenPage } from './find-types';

/** So many saved ones that this phone does not have yet are fetched at a time. */
const AT_ONCE = 10;

/** The property as the offline page shows it: only what every buyer sees. */
function keptOf(l: OpenPage, messages: Messages, locale: Locale): KeptProperty {
  const t = wordsFor(messages.property, l);
  const extra = [rateText(l, t), depositOf(l, t)].filter((x) => x !== null).join('  ·  ');
  return {
    id: l.id,
    title: titleOf(l, t, locale),
    price: priceOf(l, messages) + (extra ? `  ·  ${extra}` : ''),
    place: placeOf(l, locale),
    state: l.sold ? t.status.SOLD : l.negotiating ? t.deal.talksChip : '',
    facts: factsOf(l, listingFacts(l), t).map((f) => [f.label, f.value]),
    words: l.description ?? '',
    saved: l.saved,
  };
}

/** Keeps what this member opens and saves for "no internet" (Common p4; Phase 3.10). In Lite mode without photos. */
export function useKeep() {
  const { messages, locale, lite } = usePreferences();
  const { id: memberId, sessionKind, test } = useMember();
  // Without "Remember me" nothing stays on the device after the browser is closed.
  const on = sessionKind === 'remembered' || test === true;
  const keep = useCallback(
    async (listing: OpenPage) => {
      if (!on || listing.mine) return;
      await keepProperty(memberId, keptOf(listing, messages, locale), lite ? [] : photosOf(listing).map((p) => p.small ?? p.url));
    },
    [on, memberId, messages, locale, lite],
  );
  /** Saved ones, also from another phone. */
  const keepSaved = useCallback(
    async (ids: readonly string[]) => {
      if (!on || typeof caches === 'undefined') return;
      const have = await keptIds(memberId);
      for (const id of ids.filter((one) => !have?.includes(one)).slice(0, AT_ONCE)) {
        const res = await api<OpenPage>(`/properties/${id}`);
        if (res.ok) await keep(res.data);
      }
    },
    [on, memberId, keep],
  );
  const saved = useCallback(
    async (id: string, yes: boolean) => {
      await changeKept(id, { saved: yes });
      if (yes) await keepSaved([id]);
    },
    [keepSaved],
  );
  return { keep, keepSaved, saved };
}
