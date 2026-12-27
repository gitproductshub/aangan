'use client';

import { isRera } from '@aangan/validation';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { DialogFrame } from '../_admin/DialogFrame';
import { PIN } from '../_admin/MemberRows';
import styles from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { ReraAsk } from './project-steps';
import { projectFail, type ProjectFull } from './project-types';

const MapCard = dynamic(() => import('../_property/MapCard').then((m) => m.MapCard), { ssr: false });
const PAPER = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';

/** RERA number and pin of a project that was sent or is up already (owner, 27/12/2026): only what is still empty, and without a new check. */
export function FillIn({ project, onDone }: { project: ProjectFull; onDone: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.projects.fill;
  const toast = useToast();
  const [open, setOpen] = useState<'rera' | 'pin' | null>(null);
  const [rera, setRera] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (project.rera && project.pin) return null;
  const save = async (body: object) => {
    setBusy(true);
    setError(null);
    const res = await api(`/builder/projects/${project.id}/fill`, { method: 'POST', body });
    setBusy(false);
    if (!res.ok && open === 'rera') return setError(projectFail(res.error.code, messages));
    setOpen(null);
    toast(res.ok ? t.done : projectFail(res.error.code, messages));
    void onDone();
  };
  return (
    <section className={`${styles.card} ${styles.part}`} aria-label={t.title}>
      <h3 className={styles.partTitle}>{t.title}</h3>
      <p className={styles.nowText}>{t.sub}</p>
      <div className={styles.acts}>
        {project.rera ? null : <Act icon={PAPER} text={t.rera} onClick={() => setOpen('rera')} />}
        {project.pin ? null : <Act icon={PIN} text={t.pin} onClick={() => setOpen('pin')} />}
      </div>
      {open === 'rera' ? (
        <DialogFrame title={t.rera} icon={PAPER} busy={busy} error={error} onClose={() => setOpen(null)}>
          <ReraAsk value={rera} onChange={setRera} />
          <Button fullWidth disabled={busy || !rera || !isRera(rera)} aria-busy={busy} onClick={() => void save({ rera })}>
            {t.save}
          </Button>
        </DialogFrame>
      ) : null}
      {open === 'pin' ? <MapCard pin={null} city={project.city?.en ?? null} onSave={(pin) => void save({ pin })} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}
