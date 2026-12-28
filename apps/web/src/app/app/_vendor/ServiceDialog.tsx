'use client';

import { useRef, useState } from 'react';
import { cleanText, isRate, isServiceAbout, isShop, LIMITS, RATE_UNITS, type RateUnit } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import type { ShopService } from '../../../components/vendor/shop-look';
import { api, type ApiResult } from '../../../lib/api';
import { TAG } from '../../../lib/page-icons';
import { upload } from '../../../lib/upload';
import { type ChosenPhoto, PhotoPick } from '../_admin/PhotoPick';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { NumberField, Pick } from '../_property/fields';
import styles from './Services.module.css';

/** One thing the shop sells or does: only the name is needed; without a rate people ask for the price. */
export function ServiceDialog({ service, onClose, onDone }: { service?: ShopService; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.myServices;
  const [name, setName] = useState(service?.name ?? '');
  const [about, setAbout] = useState(service?.about ?? '');
  const [rate, setRate] = useState<number | null>(service?.rate ?? null);
  const [unit, setUnit] = useState<RateUnit | null>(service?.unit ?? null);
  const [photo, setPhoto] = useState<ChosenPhoto | null>(null);
  const [without, setWithout] = useState(false);
  const [left, setLeft] = useState(false);
  /** Added already; only the photo did not arrive: the next try goes on from there. */
  const added = useRef(service?.id);
  const picture = photo?.url ?? (without ? null : service?.photo);
  const nameOk = isShop(cleanText(name));
  const aboutOk = isServiceAbout(cleanText(about));
  const rateOk = rate === null || isRate(rate);

  const send = async (): Promise<ApiResult<unknown>> => {
    const body = { name, about: cleanText(about) || null, rate, unit: rate === null ? null : unit };
    const res = await api<{ id: string }>(added.current ? `/vendor/services/${added.current}` : '/vendor/services', { method: 'POST', body });
    if (!res.ok) return res;
    const id = (added.current ??= res.data.id);
    if (photo) return upload(`/vendor/services/${id}/photo`, photo.body, () => undefined);
    return without && service?.photo ? api(`/vendor/services/${id}/photo/remove`, { method: 'POST' }) : res;
  };
  return (
    <ReasonDialog title={service ? t.changeTitle : t.add} sub={t.formSub} button={t.save} noReason blocked={!nameOk || !aboutOk || !rateOk || (rate !== null && !unit)} send={send} onClose={onClose} onDone={onDone}>
      <PhotoPick
        picture={picture}
        empty={<Icon path={TAG} size={24} />}
        words={t}
        first={false}
        onChoose={(next) => {
          setPhoto(next);
          setWithout(false);
        }}
      >
        {picture ? (
          <button
            type="button"
            className={styles.photoOff}
            onClick={() => {
              setPhoto(null);
              setWithout(true);
            }}
          >
            {t.photoOff}
          </button>
        ) : null}
      </PhotoPick>
      <TextField label={t.name} placeholder={t.namePh} value={name} maxLength={LIMITS.shop} autoComplete="off" data-first onChange={(e) => setName(e.target.value)} onBlur={() => setLeft(true)} error={left && name !== '' && !nameOk ? t.nameHint : undefined} />
      <NumberField label={t.rate} prefix="₹" digits={7} value={rate} help={t.rateHelp} error={rateOk ? undefined : t.rateHint} onChange={setRate} />
      {rate !== null ? <Pick label={t.unit} options={RATE_UNITS.map((value) => ({ value, label: t.units[value] }))} value={unit} onChange={setUnit} /> : null}
      <TextArea label={t.about} placeholder={t.aboutPh} rows={3} value={about} maxLength={LIMITS.serviceAbout} onChange={(e) => setAbout(e.target.value)} help={t.mayBeEmpty} error={aboutOk ? undefined : t.aboutHint} />
    </ReasonDialog>
  );
}
