'use client';

import type { SetupKind } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { useAnswer } from '../../app/(site)/_site/useAnswer';
import { usePlaces } from '../../app/(site)/_site/usePlaces';
import { directoryPath } from '../../app/(site)/_site/site-links';
import { SITE_ICON } from '../../app/(site)/_site/site-icons';
import { nameIn } from '../../app/app/_property/property-types';
import { fill } from '../../i18n/config';
import { BrokerFace } from '../broker/BrokerFace';
import { EmptyState } from '../EmptyState';
import { Icon, ICON } from '../icons';
import { LoadFailed } from '../LoadFailed';
import { usePreferences } from '../PreferencesProvider';
import { SelectBox } from '../SelectBox';
import { SkeletonList } from '../Skeleton';
import styles from './HomeSetup.module.css';
import { type HomeSetupData, setupCity, useSetupPicks } from './setup-picks';
import type { ShopCard } from './shop-look';
import { ShopMarks } from './ShopMarks';

export const SETUP_ICON: Record<SetupKind, string> = {
  INTERIOR: 'M8.500 4h7l3 8h-13zM12 12v8M8 20h8',
  FURNITURE: 'M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2',
  ELECTRIC: 'M13 3v7h6l-8 11v-7H5z',
  PAINT: 'M5 4h12v5H5zM17 6h2a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-7v3M10 15h4v6h-4z',
};
const AT_FIRST = 3;

interface Props {
  /** From the address of the page; without one the city he was choosing in, else the first of the list. */
  city?: string;
  /** What the server put into the page. */
  initial?: HomeSetupData | null;
  /** The page itself: `?city=` is added when he chooses another one. */
  onCity: (city: string) => void;
  shopHref: (id: string) => string;
  /** Under the list of what he chose: the button that asks these shops. */
  action: (shops: ShopCard[]) => ReactNode;
  /** In a panel: the page has a heading of its own. */
  panel?: boolean;
}

/**
 * "Home Setup Package" (P6; Phase 8.6): for a new home the shops for interior, furniture, electrical work and paint in one place. He chooses one for each
 * work, or only for some, and asks all of them at once. The same on the website and in the panel of a customer; no price of the package: there is none.
 */
export function HomeSetup({ city: asked, initial = null, onCity, shopHref, action, panel = false }: Props) {
  const { messages, locale } = usePreferences();
  const t = messages.homeSetup;
  const cities = usePlaces();
  const [before] = useState(() => (panel ? setupCity() : ''));
  const wanted = asked ?? before;
  const { data, failed, again } = useAnswer(initial, `/site/home-setup${wanted ? `?city=${wanted}` : ''}`);
  const cityId = data?.city?.id ?? '';
  const { picks, pick } = useSetupPicks(cityId);
  if (!data) return failed ? <LoadFailed onRetry={again} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const cityName = data.city ? nameIn(data.city, locale) : '';
  const Title = panel ? 'h3' : 'h2';
  const chosen = data.steps.map(({ kind, shops }) => ({ kind, shop: shops.find((s) => s.id === picks[kind]) }));
  const shops = chosen.flatMap(({ shop }, i) => (shop && chosen.findIndex((c) => c.shop?.id === shop.id) === i ? [shop] : []));
  const nobody = data.steps.every((step) => step.shops.length === 0);
  return (
    <div className={styles.page} data-panel={panel || undefined}>
      <div className={styles.top}>
        <p>{t.how}</p>
        {cities.length ? <SelectBox label={messages.site.vendors.city} icon={SITE_ICON.pin} text={cityName || messages.site.vendors.city} value={cityId} options={cities.map((c) => ({ value: c.id, label: nameIn(c, locale) }))} onChange={onCity} /> : null}
      </div>
      {nobody ? (
        <EmptyState
          title={fill(t.nobody, { c: cityName })}
          sub={t.nobodySub}
          action={
            <Link href={directoryPath('vendors')} className={styles.goAll}>
              {messages.site.vendors.showAll}
            </Link>
          }
        />
      ) : (
        <div className={styles.split}>
          <div className={styles.steps}>
            {data.steps.map((step) => (
              <Step key={`${cityId} ${step.kind}`} step={step} title={Title} picked={picks[step.kind]} onPick={(id) => pick(step.kind, id)} shopHref={shopHref} city={cityName} />
            ))}
          </div>
          <section className={styles.mine} aria-label={t.mine}>
            <Title>{t.mine}</Title>
            <ul>
              {chosen.map(({ kind, shop }) => (
                <li key={kind} data-on={shop ? '' : undefined}>
                  <Icon path={shop ? SITE_ICON.tick : SETUP_ICON[kind]} size={18} strokeWidth={shop ? 2.8 : 1.8} />
                  <span>{t.kinds[kind][0]}</span>
                  <b>{shop?.name ?? t.notYet}</b>
                </li>
              ))}
            </ul>
            {action(shops)}
            <p>{messages.enquiry.ofShop.outside}</p>
          </section>
        </div>
      )}
    </div>
  );
}

function Step({ step: { kind, shops }, title: Title, picked, onPick, shopHref, city }: { step: HomeSetupData['steps'][number]; title: 'h2' | 'h3'; picked: string | undefined; onPick: (id: string | null) => void; shopHref: (id: string) => string; city: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.homeSetup;
  const [all, setAll] = useState(false);
  const [name, about] = t.kinds[kind];
  // One he chose before stays in sight.
  const shown = all ? shops : shops.filter((s, i) => i < AT_FIRST || s.id === picked);
  return (
    <section className={styles.step} aria-label={name}>
      <header>
        <span className={styles.mark}>
          <Icon path={SETUP_ICON[kind]} size={22} strokeWidth={1.8} />
        </span>
        <div>
          <Title>{name}</Title>
          <p>{about}</p>
        </div>
      </header>
      {shops.length === 0 ? <p className={styles.none}>{fill(t.none, { c: city })}</p> : null}
      <ul className={styles.shops}>
        {shown.map((s) => (
          <li key={s.id} data-on={s.id === picked ? '' : undefined}>
            <button type="button" aria-pressed={s.id === picked} onClick={() => onPick(s.id === picked ? null : s.id)}>
              <span className={styles.dot} aria-hidden="true">
                {s.id === picked ? <Icon path={SITE_ICON.tick} size={13} strokeWidth={3.4} /> : null}
              </span>
              <BrokerFace name={s.name} photo={s.photo} className={styles.face} />
              <span className={styles.text}>
                <b>{s.name}</b>
                <span>{s.areas.length ? s.areas.map((a) => nameIn(a, locale)).join(', ') : messages.site.vendors.whole}</span>
                <ShopMarks verified={s.verified} rating={s.rating} />
              </span>
            </button>
            <Link href={shopHref(s.id)} prefetch={false} aria-label={`${messages.site.vendors.view}: ${s.name}`}>
              <Icon path={ICON.chevronRight} size={18} strokeWidth={2.2} />
            </Link>
          </li>
        ))}
      </ul>
      {shown.length < shops.length ? (
        <button type="button" className={styles.more} onClick={() => setAll(true)}>
          {fill(messages.site.vendors.more, { n: shops.length })}
        </button>
      ) : null}
    </section>
  );
}
