'use client';

import { UNITS } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { typeText } from '../../../components/project/project-look';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { priceText } from '../../../lib/money';
import { Choices } from '../_admin/Choices';
import { DialogFrame } from '../_admin/DialogFrame';
import type { UnitLine } from '../_projects/unit-types';
import property from '../_property/Property.module.css';
import { type LeadFull, leadFail, openText } from './lead-types';
import styles from './Leads.module.css';
import { usePeople } from './useOnce';

const NOBODY = 'nobody';

/** P2 "Lead assignment": who of the team looks after this customer from now on. */
export function GiveCard({ lead, onClose, onDone }: { lead: LeadFull; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const { lead: t, myTeam } = messages;
  const people = usePeople(true);
  const now = lead.to?.id ?? null;
  const [to, setTo] = useState<string | null>(now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const give = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/builder/leads/${lead.id}/give`, { method: 'POST', body: { to: to === NOBODY ? null : to } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(leadFail(res.error.code, messages));
  };
  return (
    <DialogFrame title={t.giveTitle} busy={busy} error={error} onClose={onClose}>
      <p className={property.askText}>{t.giveSub}</p>
      {people ? (
        <div className={styles.scroll}>
          <Choices
            label={t.giveTitle}
            value={to}
            options={[...people.map((p) => ({ value: p.id, title: p.name, sub: [p.role === 'OWNER' ? t.owner : myTeam.roles[p.role], openText(p.open, t)].join(' · ') })), ...(now ? [{ value: NOBODY, title: t.nobody, sub: t.nobodyTake }] : [])]}
            onChange={setTo}
          />
        </div>
      ) : (
        <SkeletonList rows={3} label={messages.common.loading} />
      )}
      <Button fullWidth disabled={busy || to === null || to === now} aria-busy={busy} onClick={() => void give()}>
        {t.give}
      </Button>
    </DialogFrame>
  );
}

/** A free unit for this customer. Somebody else was first: the server says no. */
export function BookUnit({ lead, onClose, onDone }: { lead: LeadFull; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const { lead: t, projects, project, property: words, site } = messages;
  const [q, setQ] = useState('');
  const [units, setUnits] = useState<UnitLine[] | null>(null);
  const [round, setRound] = useState(0);
  const [unit, setUnit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let old = false;
    const timer = setTimeout(
      () =>
        void api<{ items: UnitLine[] }>(`/builder/projects/${lead.project.id}/units?${new URLSearchParams({ status: 'AVAILABLE', limit: '20', ...(q.trim() && { q: q.trim() }) })}`).then((res) => {
          if (!old) setUnits(res.ok ? res.data.items : []);
        }),
      q ? 300 : 0,
    );
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [q, round, lead.project.id]);
  const book = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/builder/leads/${lead.id}/unit`, { method: 'POST', body: { unitId: unit } });
    if (res.ok) return onDone();
    setBusy(false);
    setUnit(null);
    setError(leadFail(res.error.code, messages));
    setRound((n) => n + 1);
  };
  return (
    <DialogFrame title={t.bookUnit} busy={busy} error={error} onClose={onClose}>
      <p className={property.askText}>{fill(t.bookSub, { n: lead.name ?? '' })}</p>
      <TextField label={projects.units.search} value={q} maxLength={UNITS.name} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
      {!units ? (
        <SkeletonList rows={3} label={messages.common.loading} />
      ) : units.length === 0 ? (
        <p className={property.nowText}>{t.noFree}</p>
      ) : (
        <div className={styles.scroll}>
          <Choices label={t.bookUnit} value={unit} options={units.map((u) => ({ value: u.id, title: u.name, sub: [typeText(u, project, words), u.price ? priceText(u.price, site.money) : null].filter(Boolean).join(' · ') }))} onChange={setUnit} />
        </div>
      )}
      <Button fullWidth disabled={busy || unit === null} aria-busy={busy} onClick={() => void book()}>
        {t.bookYes}
      </Button>
    </DialogFrame>
  );
}
