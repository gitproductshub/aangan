'use client';

import { type FormEvent, useState } from 'react';
import { isReason, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { TwoFactorCode } from '../../../components/TwoFactor';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import dialog from '../Settings.module.css';
import styles from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { adminErrorText } from './member-types';

export type MemberAction = 'approve' | 'reject' | 'suspend' | 'block' | 'restore';

/**
 * One decision about a member: approve (demo or open), or reject / suspend / block / open again with a reason. The
 * server asks for the authenticator code before a big change; then the same dialog shows the code box and goes on.
 */
export function ActionDialog({
  action,
  member,
  onClose,
  onDone,
}: {
  action: MemberAction;
  member: { id: string; fullName: string; demoDays: number | null };
  onClose: () => void;
  onDone: () => void;
}) {
  const { messages } = usePreferences();
  const t = messages.admin;
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [askCode, setAskCode] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const danger = action === 'block' || action === 'suspend';
  const title = fill(t[`${action}Title`], { name: member.fullName });

  const send = async (body: object) => {
    setBusy(true);
    setError(null);
    const res = await api(`/admin/members/${member.id}/${action}`, { method: 'POST', body });
    setBusy(false);
    if (res.ok) {
      toast(`${member.fullName}: ${t.done[`member.${action}`]}`);
      return onDone();
    }
    if (res.error.code === 'TWO_FACTOR_REQUIRED') {
      setCode('');
      return setAskCode(true);
    }
    setError(adminErrorText(messages, res));
  };

  const confirmCode = async (value: string) => {
    setBusy(true);
    setError(null);
    const res = await api('/admin/2fa/confirm', { method: 'POST', body: { code: value } });
    if (res.ok) {
      setAskCode(false);
      return send({ reason });
    }
    setBusy(false);
    setCode('');
    setError(adminErrorText(messages, res));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (isReason(reason) && !busy) void send({ reason });
  };

  return (
    <DialogFrame title={title} danger={danger} busy={busy} error={error} onClose={onClose}>
      <p className={dialog.how}>{askCode ? t.codeSub : t[`${action}Sub`]}</p>
      {askCode ? (
        <TwoFactorCode
          value={code}
          onChange={(v) => {
            setCode(v);
            if (v) setError(null);
          }}
          onSubmit={(v) => void confirmCode(v)}
          busy={busy}
          button={t.confirm}
        />
      ) : action === 'approve' ? (
        <div className={styles.stack}>
          {member.demoDays !== null ? (
            <Button data-first fullWidth disabled={busy} onClick={() => void send({ as: 'demo' })}>
              {fill(t.startDemo, { n: member.demoDays })}
            </Button>
          ) : null}
          <Button data-first variant={member.demoDays !== null ? 'outline' : 'primary'} fullWidth disabled={busy} onClick={() => void send({ as: 'active' })}>
            {t.makeActive}
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className={styles.stack}>
          <TextField
            label={t.reason}
            placeholder={t.reasonPh}
            value={reason}
            maxLength={LIMITS.reason}
            autoComplete="off"
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            onBlur={() => setTouched(true)}
            error={touched && reason !== '' && !isReason(reason) ? t.reasonHint : undefined}
          />
          <div className={dialog.actions}>
            <button type="button" className={dialog.cancel} disabled={busy} onClick={onClose}>
              {messages.common.cancel}
            </button>
            {danger ? (
              <button type="submit" className={dialog.delete} data-ready={isReason(reason) && !busy} disabled={!isReason(reason) || busy} aria-busy={busy}>
                {t[action]}
              </button>
            ) : (
              <Button type="submit" className={dialog.grow} disabled={!isReason(reason) || busy} aria-busy={busy}>
                {t[action]}
              </Button>
            )}
          </div>
        </form>
      )}
    </DialogFrame>
  );
}
