'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { isReason, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { TwoFactorCode } from '../../../components/TwoFactor';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import dialog from '../Settings.module.css';
import styles from './Admin.module.css';
import { adminErrorText } from './member-types';

export type MemberAction = 'approve' | 'reject' | 'suspend' | 'block' | 'restore';
const CHECK = 'M5 12l5 5l10-10';
const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';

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
  const box = useRef<HTMLElement>(null);
  const danger = action === 'block' || action === 'suspend';
  const title = fill(t[`${action}Title`], { name: member.fullName });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('input, [data-first]')?.focus();
    return () => opener?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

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
    <div className={dialog.backdrop}>
      <section ref={box} role="dialog" aria-modal="true" aria-label={title} className={`${dialog.dialog} ${danger ? '' : dialog.brandDialog}`}>
        <div className={dialog.dHead}>
          <span className={dialog.dIcon}>
            <Icon path={danger ? LOCK : CHECK} size={20} />
          </span>
          <h2 className={`${dialog.dTitle} ${styles.dialogTitle}`}>{title}</h2>
          <button type="button" className={dialog.dClose} aria-label={messages.common.close} disabled={busy} onClick={onClose}>
            <Icon path={ICON.close} size={20} strokeWidth={2.2} />
          </button>
        </div>
        <div className={dialog.dBody}>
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
          {error ? <OneLine className={dialog.error}>{error}</OneLine> : null}
        </div>
      </section>
    </div>
  );
}
