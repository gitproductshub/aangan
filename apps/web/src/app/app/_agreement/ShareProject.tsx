'use client';

import type { ProjectKind } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { placeText, type ProjectTileLine, typeText } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText } from '../../../lib/money';
import { useUnfinished } from '../../../lib/unfinished';
import { Choices } from '../_admin/Choices';
import enquiry from '../_enquiry/Enquiry.module.css';
import { PickMany } from '../_property/fields';
import property from '../_property/Property.module.css';
import { ProjectPicture } from './AboutPicture';
import styles from './Agreement.module.css';
import { shareWords, unitsOf } from './agreement-types';
import { OfferToAll } from '../_sales/OfferToAll';
import { ToBroker } from './ToBroker';

/** Answer of GET /builder/projects/:id/to-share (apps/api/src/agreements/project-shares.service.ts). */
interface ToShare {
  project: ProjectTileLine;
  units: { id: string; name: string; kind: ProjectKind; bhk: number | null; price: number | null }[];
}
/** So many of one kind are shown at first. */
const SHOWN = 24;

/** A project to a broker (P2 Broker ko Project Share; Phase 6.6, of a developer 7.10): first the whole project or some units, then a broker, then the commission for each unit. */
export function ShareProject({ id, all = false }: { id: string; /** To every broker, on terms that are fixed (Phase 6.7). */ all?: boolean }) {
  const { messages, locale } = usePreferences();
  const router = useRouter();
  const [given, setGiven] = useState<ToShare | null>(null);
  const [failed, setFailed] = useState(false);
  const [how, setHow] = useState<'whole' | 'some' | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    const res = await api<ToShare>(`/builder/projects/${id}/to-share`);
    if (!res.ok && res.status !== 0 && res.status < 500) return router.replace('/app/projects');
    setFailed(!res.ok);
    if (res.ok) setGiven(res.data);
  }, [id, router]);
  useEffect(() => void load(), [load]);
  useUnfinished(!ready && chosen.length > 0, 'page');
  if (!given) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;

  const { project, units } = given;
  const t = shareWords(messages.agreement, project.kinds);
  const some = how === 'some' ? units.filter((u) => chosen.includes(u.id)) : null;
  const prices = (some ?? units).flatMap((u) => u.price ?? []);
  const from = prices.length ? Math.min(...prices) : null;
  const which = (
    <section className={`${property.card} ${enquiry.line}`} aria-label={t.glimpse}>
      <span className={enquiry.shot}>
        <ProjectPicture cover={project.cover} kind={project.kinds[0]} />
      </span>
      <span className={enquiry.lineText}>
        <b>{project.name}</b>
        <span className={enquiry.lineSub}>{placeText(project, locale)}</span>
        {ready ? <span className={enquiry.lineSub}>{unitsOf(some?.map((u) => u.name) ?? null, messages.agreement, project.kinds)}</span> : null}
        {from ? <span className={enquiry.price}>{fill(messages.project.from, { p: priceText(from, messages.site.money) })}</span> : null}
      </span>
      {ready ? (
        <button type="button" className={styles.choose} onClick={() => setReady(false)}>
          {t.other}
        </button>
      ) : null}
    </section>
  );
  if (ready && all) return <OfferToAll id={id} price={from} which={which} unitIds={some?.map((u) => u.id) ?? null} />;
  if (ready)
    return <ToBroker kind="PROJECT" purpose="SELL" price={from} which={which} quiet={t.hidden} list={`/brokers?projectId=${id}&`} send={(answer) => api<{ id: string }>(`/builder/projects/${id}/brokers`, { method: 'POST', body: { unitIds: some?.map((u) => u.id) ?? null, ...answer } })} />;
  const types = new Map<string, ToShare['units']>();
  for (const u of units) {
    const name = typeText(u, messages.project, messages.property);
    types.set(name, [...(types.get(name) ?? []), u]);
  }
  const good = how === 'whole' || (some?.length ?? 0) > 0;
  return (
    <div className={styles.form}>
      <div className={styles.first}>
        {which}
        <section className={`${property.card} ${property.part}`}>
          <h2 className={property.partTitle}>{t.what}</h2>
          <div className={styles.search}>
            <Choices
              label={t.what}
              value={how}
              options={[
                { value: 'whole', title: t.whole, sub: units.length ? fill(t.wholeSub, { n: units.length }) : t.wholeNone },
                ...(units.length ? [{ value: 'some' as const, title: t.some, sub: t.someSub }] : []),
              ]}
              onChange={setHow}
            />
          </div>
        </section>
      </div>
      <div className={styles.second}>
        {how === 'some' ? [...types].map(([name, list]) => <Units key={name} name={name} list={list} chosen={chosen} onChange={setChosen} />) : null}
        <section className={`${property.card} ${styles.foot}`}>
          {good ? null : (
            <OneLine className={property.leftLine} role="status">
              {how === 'some' ? t.needUnit : t.needWhat}
            </OneLine>
          )}
          <Button fullWidth disabled={!good} onClick={() => setReady(true)}>
            {all ? messages.sales.all.next : t.next}
          </Button>
        </section>
      </div>
    </div>
  );
}

/** The free units of one kind and size, to tap one by one or all together. */
function Units({ name, list, chosen, onChange }: { name: string; list: ToShare['units']; chosen: string[]; onChange: (next: string[]) => void }) {
  const t = usePreferences().messages.agreement.share;
  const [all, setAll] = useState(false);
  const ids = list.map((u) => u.id);
  const mine = ids.filter((id) => chosen.includes(id));
  const set = (next: string[]) => onChange([...chosen.filter((id) => !ids.includes(id)), ...next]);
  const full = mine.length === ids.length;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={name}>
      <div className={styles.unitHead}>
        <h3 className={property.partTitle}>{name}</h3>
        <button type="button" className={styles.choose} onClick={() => set(full ? [] : ids)}>
          {full ? t.nobody : fill(t.all, { n: ids.length })}
        </button>
      </div>
      <PickMany bare label={name} options={(all ? list : list.slice(0, SHOWN)).map((u) => ({ value: u.id, label: u.name }))} value={mine} onChange={(next) => set(all ? next : [...next, ...mine.filter((id) => ids.indexOf(id) >= SHOWN)])} />
      {all || list.length <= SHOWN ? null : (
        <button type="button" className={styles.unitMore} onClick={() => setAll(true)}>
          {fill(t.showAll, { n: list.length })}
        </button>
      )}
    </section>
  );
}
