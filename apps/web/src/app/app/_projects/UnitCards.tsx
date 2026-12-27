'use client';

import { unitAnswerOk, type UnitState, UNITS } from '@aangan/validation';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { KIND_ICON, typeText } from '../../../components/project/project-look';
import { sizeText, YARD, yards } from '../../../components/project/plots';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { priceText } from '../../../lib/money';
import { DialogFrame } from '../_admin/DialogFrame';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import { TickBox } from '../_admin/TickBox';
import { AskCard } from '../_property/AskCard';
import { NumberField } from '../_property/fields';
import { NEXT, UNIT_TONE, unitFail, type UnitLine } from './unit-types';
import styles from './Units.module.css';

/** Everything about one unit, and what can be done with it. */
export function UnitCard({ unit, looks, onTo, onChange, onRemove, onClose }: { unit: UnitLine; /** Sales: nothing to tap. */ looks: boolean; onTo: (to: UnitState) => void; onChange: () => void; onRemove: () => void; onClose: () => void }) {
  const { messages } = usePreferences();
  const { projects, project, property, site } = messages;
  const t = projects.units;
  const since = unit.soldAt ?? unit.bookedAt;
  return (
    <InfoCard
      mark={<Icon path={KIND_ICON[unit.kind]} size={26} strokeWidth={1.7} />}
      name={unit.name}
      under={<StateLine tone={UNIT_TONE[unit.status]} text={t.state[unit.status]} />}
      facts={
        <>
          <Fact label={projects.fields.kinds}>{typeText(unit, project, property)}</Fact>
          <Fact label={t.size}>{unit.area ? sizeText(unit.kind, unit.area, project) : '—'}</Fact>
          <Fact label={t.price}>{unit.price ? priceText(unit.price, site.money) : t.priceOpen}</Fact>
          {unit.customer ? (
            <Fact label={messages.book.customer}>
              <Link href={`/app/enquiries/${unit.customer.id}`}>{unit.customer.name ?? messages.enquiry.away}</Link>
            </Fact>
          ) : null}
          {since ? <Fact label={t.since}>{dateText(since)}</Fact> : null}
        </>
      }
      onClose={onClose}
    >
      {looks ? null : (
      <div className={styles.cardActs}>
        {NEXT[unit.status].map((to, i) => (
          <button key={to} type="button" className={i === 0 && to !== 'AVAILABLE' ? styles.main : styles.other} onClick={() => onTo(to)}>
            {t.act[to]}
          </button>
        ))}
        {unit.status === 'SOLD' ? null : (
          <button type="button" className={styles.other} onClick={onChange}>
            {t.change}
          </button>
        )}
        {unit.status === 'AVAILABLE' ? (
          <button type="button" className={`${styles.other} ${styles.red}`} onClick={onRemove}>
            {property.remove}
          </button>
        ) : null}
      </div>
      )}
    </InfoCard>
  );
}

/** Booked, sold, or free again: asks once. The server says no when somebody else was first. */
export function StatusCard({ projectId, unit, to, onClose, onDone }: { projectId: string; unit: UnitLine; to: UnitState; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.projects.units;
  const [title = '', sub = ''] = t.ask[to];
  const yes = async () => {
    const res = await api(`/builder/projects/${projectId}/units/${unit.id}/status`, { method: 'POST', body: { from: unit.status, to } });
    if (!res.ok) return unitFail(res.error.code, messages);
    onDone();
    return null;
  };
  return <AskCard title={fill(title, { n: unit.name })} sub={sub} button={t.yes[to]} yes={yes} onClose={onClose} />;
}

/** Number, size and price of one; or the same size and price for all free ones of its kind. */
export function ChangeUnit({ projectId, unit, onClose, onDone }: { projectId: string; unit: UnitLine; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const { projects, project, property, site } = messages;
  const t = projects.units;
  const [name, setName] = useState(unit.name);
  const [area, setArea] = useState(unit.area);
  const [price, setPrice] = useState(unit.price);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const good = { name: unitAnswerOk('name', name.trim()), area: unitAnswerOk('area', area), price: unitAnswerOk('price', price) };
  const same = name === unit.name && area === unit.area && price === unit.price && !all;
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/builder/projects/${projectId}/units/${unit.id}/save`, { method: 'POST', body: { kind: unit.kind, bhk: unit.bhk, name: name.trim(), area, price, all } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(unitFail(res.error.code, messages));
  };
  return (
    <DialogFrame title={`${t.change}: ${unit.name}`} busy={busy} error={error} onClose={onClose}>
      <TextField label={t.number} value={name} maxLength={UNITS.name} autoComplete="off" onChange={(e) => setName(e.target.value)} error={good.name ? undefined : t.missing.name} />
      <NumberField label={unit.kind === 'PLOT' ? projects.plots.size : t.sizeSqft} digits={8} value={area && unit.kind === 'PLOT' ? yards(area) : area} onChange={(n) => setArea(n && unit.kind === 'PLOT' ? n * YARD : n)} error={good.area ? undefined : t.missing.size} />
      <NumberField label={t.price} prefix="₹" digits={10} value={price} onChange={setPrice} help={price && good.price ? priceText(price, site.money) : undefined} error={good.price ? undefined : t.missing.price} />
      <button type="button" role="checkbox" aria-checked={all} className={styles.tick} onClick={() => setAll(!all)}>
        <TickBox />
        <span>
          {t.all}
          <small>{typeText(unit, project, property)}</small>
        </span>
      </button>
      <Button fullWidth disabled={busy || same || !Object.values(good).every(Boolean)} aria-busy={busy} onClick={() => void save()}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}
