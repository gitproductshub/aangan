'use client';

import { isPaymentPlan, type PaymentStep, UNITS } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { Fact, InfoCard } from '../_admin/InfoCard';
import { DialogFrame } from '../_admin/DialogFrame';
import { NumberField } from '../_property/fields';
import property from '../_property/Property.module.css';
import { unitFail } from './unit-types';
import styles from './Units.module.css';

const RUPEE = 'M18 5H7h3a4 4 0 0 1 0 8H7l6 6M7 9h11';

/** Sales only reads it. */
export function PlanCard({ plan, onClose }: { plan: PaymentStep[]; onClose: () => void }) {
  const { messages } = usePreferences();
  return (
    <InfoCard mark={<Icon path={RUPEE} size={24} strokeWidth={1.9} />} name={messages.projects.units.plan} under={<p className={styles.planSub}>{messages.site.one.money}</p>} facts={plan.map((s, i) => <Fact key={i} label={s.what}>{s.percent}%</Fact>)} onClose={onClose} />
  );
}

type Row = { key: number; what: string; percent: number | null };
/** When the buyer pays how much (P2 "Payment plan"): steps that make 100%. Only information; Aangan takes no money for anybody. */
export function PlanDialog({ projectId, plan, onClose, onDone }: { projectId: string; plan: PaymentStep[]; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.projects.units;
  const [rows, setRows] = useState<Row[]>(() => (plan.length ? plan : [{ what: '', percent: null }]).map((s, key) => ({ ...s, key })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (key: number, next: Partial<Row>) => setRows((now) => now.map((r) => (r.key === key ? { ...r, ...next } : r)));
  const sum = rows.reduce((n, r) => n + (r.percent ?? 0), 0);
  const steps = rows.filter((r) => r.what.trim() || r.percent !== null).map((r) => ({ what: r.what.trim(), percent: r.percent ?? 0 }));
  const good = isPaymentPlan(steps) && (steps.length > 0 || plan.length > 0);
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api(`/builder/projects/${projectId}/plan`, { method: 'POST', body: { steps } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(unitFail(res.error.code, messages));
  };
  return (
    <DialogFrame title={t.plan} wide="text" busy={busy} error={error} onClose={onClose}>
      <p className={styles.planSub}>{t.planSub}</p>
      <ol className={styles.planRows}>
        {rows.map((r, i) => (
          <li key={r.key}>
            <TextField label={t.step} className={i ? property.bare : undefined} placeholder={i === 0 ? t.stepPh : undefined} value={r.what} maxLength={UNITS.step} autoComplete="off" onChange={(e) => change(r.key, { what: e.target.value })} />
            <NumberField label={t.percent} bare={i > 0} digits={3} value={r.percent} onChange={(percent) => change(r.key, { percent })} />
            <button type="button" className={styles.planBin} aria-label={fill(t.stepRemove, { n: i + 1 })} onClick={() => setRows((now) => now.filter((x) => x.key !== r.key))}>
              <Icon path={ICON.close} size={18} strokeWidth={2.2} />
            </button>
          </li>
        ))}
      </ol>
      <div className={styles.planFoot}>
        {rows.length < UNITS.steps ? (
          <button type="button" className={styles.other} onClick={() => setRows((now) => [...now, { key: Math.max(0, ...now.map((r) => r.key)) + 1, what: '', percent: sum < 100 ? 100 - sum : null }])}>
            {t.stepAdd}
          </button>
        ) : null}
        <p role="status" data-good={sum === 100 || undefined}>
          {steps.length === 0 && plan.length > 0 ? t.planEmpty : fill(t.planSum, { n: sum })}
        </p>
      </div>
      <p className={styles.planSub}>{messages.site.one.money}</p>
      <Button fullWidth disabled={busy || !good} aria-busy={busy} onClick={() => void save()}>
        {t.save}
      </Button>
    </DialogFrame>
  );
}
