'use client';

import { useState } from 'react';
import { Chip } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { api } from '../../../lib/api';
import admin from './Admin.module.css';
import { days as daysText } from './member-types';
import { ReasonDialog } from './ReasonDialog';

const DAYS = [1, 7, 30];
/** Rough shape only; the server decides. */
const LOOKS_RIGHT = /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f:]{3,45}(\/64)?)$/i;

/** Block one internet connection (P1 Security): from an alert its address is there already. A day first: many people can share one. */
export function BlockDialog({ address, onClose, onDone }: { address?: string; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.watch;
  const [text, setText] = useState(address ?? '');
  const [touched, setTouched] = useState(false);
  const [days, setDays] = useState<number | null>(1);
  const right = LOOKS_RIGHT.test(text.trim());
  return (
    <ReasonDialog
      title={t.blockNew}
      sub={t.blockSub}
      button={t.block}
      danger
      blocked={!right}
      send={(reason) => api('/admin/watch/blocked', { method: 'POST', body: { address: text.trim(), reason, ...(days === null ? {} : { days }) } })}
      onClose={onClose}
      onDone={onDone}
    >
      <TextField label={t.address} placeholder={t.addressHint} value={text} readOnly={address !== undefined} maxLength={45} inputMode="text" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={() => setTouched(true)} error={touched && text !== '' && !right ? t.errAddress : undefined} />
      <div className={admin.daysBox}>
        <p className={admin.daysLabel}>{t.howLong}</p>
        <div role="group" aria-label={t.howLong} className={`${admin.dayChips} ${admin.dayThree}`}>
          {DAYS.map((n) => (
            <Chip key={n} className={admin.dayChip} selected={days === n} onClick={() => setDays(n)}>
              {daysText(n, locale)}
            </Chip>
          ))}
        </div>
        <Chip selected={days === null} onClick={() => setDays(null)}>
          {t.untilOpen}
        </Chip>
      </div>
    </ReasonDialog>
  );
}
