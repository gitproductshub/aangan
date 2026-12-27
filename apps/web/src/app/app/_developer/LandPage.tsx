'use client';

import { LAND_PAPERS, type LandFields, type LandPaper } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { CityCell } from '../_admin/ControlTable';
import { DialogFrame } from '../_admin/DialogFrame';
import { useRefresh } from '../_admin/useRefresh';
import { AskCard } from '../_property/AskCard';
import { BIN, PEN } from '../_property/DeleteDraft';
import { PinMap } from '../_property/PinBox';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import dialog from '../Settings.module.css';
import styles from './Land.module.css';
import { LAND_ICON, type LandLine, landSize, landWrong, paperText, stateOf } from './land-types';
import { NoLand } from './LandForm';
import { draftPaper, OnlyYou, PaperBadge, PaperFields, paperGood, paperOf } from './LandParts';
import { saveLand, useLand, useRemoveLand } from './useLands';

/** One land: what and how big it is left, how far its papers are right; one tap changes a paper. */
export function LandPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.lands;
  const router = useRouter();
  const toast = useToast();
  const { land, failed, load } = useLand(id);
  const remove = useRemoveLand(() => router.replace('/app/land'));
  const [asking, setAsking] = useState<LandPaper | 'DELETE' | null>(null);
  useRefresh(load);
  if (!land || failed === 'gone') return <NoLand failed={failed} onRetry={() => void load()} />;
  const facts: [string, string | null][] = [
    [t.survey, land.surveys],
    [t.size, landSize(land, messages)],
    [t.address, land.address],
    [t.since, dateText(land.at)],
  ];
  return (
    <div className={styles.page}>
      <div className={styles.two}>
        <div className={styles.column}>
          <section className={styles.card} aria-label={land.name}>
            <div className={styles.head}>
              <span className={styles.mark} aria-hidden="true">
                <Icon path={LAND_ICON} size={24} strokeWidth={1.7} />
              </span>
              <div>
                <h2>{land.name}</h2>
                <CityCell city={land.place} />
              </div>
            </div>
            <dl className={styles.facts}>
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <div className={property.acts}>
              <Act icon={PEN} text={t.change} first onClick={() => router.push(`/app/land/${id}/edit`)} />
              <Act icon={BIN} text={t.delete} red onClick={() => setAsking('DELETE')} />
            </div>
          </section>
          {land.pin ? (
            <section className={`${styles.card} ${styles.last}`} aria-label={t.map}>
              <h3 className={property.partTitle}>{t.map}</h3>
              <div className={styles.map}>
                <PinMap pin={land.pin} />
              </div>
            </section>
          ) : null}
        </div>
        <div className={styles.column}>
          <section className={styles.card} aria-label={t.papersHead}>
            <h3 className={property.partTitle}>{t.papersHead}</h3>
            <PaperSteps land={land} onChange={setAsking} />
          </section>
          {land.note ? (
            <section className={styles.card} aria-label={t.noteLabel}>
              <h3 className={property.partTitle}>{t.noteLabel}</h3>
              <p className={styles.note}>{land.note}</p>
            </section>
          ) : null}
        </div>
      </div>
      <OnlyYou />
      {asking === 'DELETE' ? <AskCard danger title={t.deleteAsk[0] ?? ''} sub={t.deleteAsk[1] ?? ''} button={t.delete} yes={() => remove(id)} onClose={() => setAsking(null)} /> : null}
      {asking && asking !== 'DELETE' ? (
        <PaperDialog
          land={land}
          paper={asking}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            toast(t.paperSaved);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}

/** The four papers in the order they come, each with its state, number and day. */
export function PaperSteps({ land, onChange }: { land: LandFields; onChange?: (paper: LandPaper) => void }) {
  const t = usePreferences().messages.lands;
  return (
    <ol className={styles.steps}>
      {LAND_PAPERS.map((paper) => {
        const state = stateOf(land, paper);
        return (
          <li key={paper} data-state={state}>
            <div className={styles.stepText}>
              <p>
                <b>{t.papersLong[paper]}</b>
                <PaperBadge state={state} />
              </p>
              {state === 'NONE' ? null : <small>{paperText(land, paper) || t.nothingYet}</small>}
            </div>
            {onChange ? (
              <button type="button" className={styles.changeOne} aria-label={fill(t.paperOf, { p: t.papers[paper] })} onClick={() => onChange(paper)}>
                {t.change}
              </button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function PaperDialog({ land, paper, onDone, onClose }: { land: LandLine; paper: LandPaper; onDone: () => void; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.lands;
  const [draft, setDraft] = useState(() => draftPaper(land.papers[paper]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    const { name, place, address, surveys, size, unit, pin, note } = land;
    const res = await saveLand(land.id, { name, place, address, surveys, size, unit, pin, note, papers: { ...land.papers, [paper]: paperOf(draft) } });
    if (res.ok) return onDone();
    setBusy(false);
    setError(landWrong(res.error.code, t));
  };
  return (
    <DialogFrame title={t.papersLong[paper]} icon={PEN} busy={busy} error={error} onClose={onClose}>
      <PaperFields paper={paper} bare value={draft} onChange={setDraft} />
      <div className={dialog.actions}>
        <button type="button" data-first className={dialog.cancel} disabled={busy} onClick={onClose}>
          {messages.common.cancel}
        </button>
        <Button className={dialog.grow} disabled={busy || !paperGood(paper, draft)} aria-busy={busy} onClick={() => void save()}>
          {messages.settings.save}
        </Button>
      </div>
    </DialogFrame>
  );
}
