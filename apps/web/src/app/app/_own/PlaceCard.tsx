'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import agreement from '../_agreement/Agreement.module.css';
import network from '../_network/Network.module.css';
import { AskCard } from '../_property/AskCard';
import { failText } from '../_property/property-errors';
import property from '../_property/Property.module.css';
import { formOf, type OwnAct, type OwnDone } from './own-types';

/** Says what was done; the error line when nothing was. */
export function useOwnToast() {
  const t = usePreferences().messages.own;
  const toast = useToast();
  return (act: OwnAct, { done, left }: OwnDone): string | null => {
    if (done === 0) return t.nothing;
    toast(left.length > 0 ? fill(t.part, { n: done, k: left.length }) : fill(t.done[act], { n: done }));
    return null;
  };
}
/** On the website, or back to "Saved": one or several. */
export function useOwnAct() {
  const { messages } = usePreferences();
  const say = useOwnToast();
  return async (act: 'publish' | 'unpublish', ids: string[], then: () => void): Promise<string | null> => {
    const res = await api<OwnDone>(`/own/${act}`, { method: 'POST', body: { ids } });
    if (!res.ok) return failText(res.error.code, messages);
    const wrong = say(act, res.data);
    if (!wrong) then();
    return wrong;
  };
}

/** On the page of one that is in "Saved" and complete: the three ways out (V4 point 9). */
export function PlaceCard({ id, onChange }: { id: string; onChange: () => Promise<void> }) {
  const t = usePreferences().messages.own;
  const act = useOwnAct();
  const [asking, setAsking] = useState(false);
  const [website, all, one] = (['publish', 'network', 'give'] as const).map((what) => ({ what, title: t.places[what][0] ?? '', sub: t.places[what][1] ?? '' }));
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.place}>
      <h3 className={property.partTitle}>{t.place}</h3>
      <ul className={network.doors}>
        {website ? (
          <li>
            <div>
              <b>{website.title}</b>
              <span>{website.sub}</span>
            </div>
            <button type="button" className={agreement.choose} aria-label={`${t.go.publish}: ${website.title}`} onClick={() => setAsking(true)}>
              {t.go.publish}
            </button>
          </li>
        ) : null}
        {[all, one].map((way) =>
          way && way.what !== 'publish' ? (
            <li key={way.what}>
              <div>
                <b>{way.title}</b>
                <span>{way.sub}</span>
              </div>
              <Link href={formOf(way.what, [id])} className={`${agreement.choose} ${network.go}`} aria-label={`${t.go[way.what]}: ${way.title}`}>
                {t.go[way.what]}
              </Link>
            </li>
          ) : null,
        )}
      </ul>
      {asking ? <AskCard title={t.publishAsk[0] ?? ''} sub={t.publishAsk[1] ?? ''} button={t.publishGo} yes={() => act('publish', [id], () => (setAsking(false), void onChange()))} onClose={() => setAsking(false)} /> : null}
    </section>
  );
}
