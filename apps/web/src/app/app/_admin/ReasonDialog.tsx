'use client';

import { type FormEvent, type ReactNode, useState } from 'react';
import { isReason, LIMITS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { TwoFactorCode } from '../../../components/TwoFactor';
import { api, type ApiResult } from '../../../lib/api';
import dialog from '../Settings.module.css';
import styles from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { adminErrorText } from './member-types';
import { SuspendDays } from './SuspendDays';

/**
 * One change of Super Admin with its reason (or, with `noReason`, only a question). The server asks for the authenticator
 * code before a big change; then the same dialog shows the code box and goes on. `askDays`: also for how long (Suspend).
 */
export function ReasonDialog<T>({
  title,
  sub,
  button,
  danger = false,
  noReason = false,
  askDays = false,
  blocked = false,
  ready: list = [],
  words,
  children,
  send,
  onClose,
  onDone,
}: {
  title: string;
  sub: string;
  button: string;
  danger?: boolean;
  noReason?: boolean;
  askDays?: boolean;
  /** The choice in `children` is not complete yet. */
  blocked?: boolean;
  /** Reasons to choose from; the chosen one stands in the field and can be changed. */
  ready?: readonly string[];
  /** What the field asks for, when it is not a reason: the answer a member reads. */
  words?: { label: string; placeholder: string };
  /** A choice that belongs to this question; the caller keeps its value. */
  children?: ReactNode;
  /** `days`: only with `askDays`; undefined = until Super Admin opens it. */
  send: (reason: string, days?: number) => Promise<ApiResult<T>>;
  onClose: () => void;
  onDone: (data: T) => void;
}) {
  const { messages } = usePreferences();
  const t = messages.admin;
  const [reason, setReason] = useState('');
  // undefined = nothing chosen (or a wrong number) yet.
  const [days, setDays] = useState<number | 'open' | undefined>();
  const [touched, setTouched] = useState(false);
  const [askCode, setAskCode] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = (noReason || isReason(reason)) && (!askDays || days !== undefined) && !blocked && !busy;

  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await send(reason, days === 'open' ? undefined : days);
    setBusy(false);
    if (res.ok) return onDone(res.data);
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
      return go();
    }
    setBusy(false);
    setCode('');
    setError(adminErrorText(messages, res));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) void go();
  };

  return (
    <DialogFrame title={title} danger={danger} busy={busy} error={error} onClose={onClose}>
      <p className={`${dialog.how} ${styles.how}`}>{askCode ? t.codeSub : sub}</p>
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
      ) : (
        <form onSubmit={submit} noValidate className={styles.stack}>
          {children}
          {askDays ? <SuspendDays value={days} onChange={setDays} /> : null}
          {list.length > 0 ? (
            <SelectBox
              className={styles.readyList}
              label={messages.listingHelp.ready}
              text={messages.listingHelp.ready}
              value=""
              options={[{ value: '', label: messages.listingHelp.ready }, ...list.map((text) => ({ value: text, label: text }))]}
              onChange={(text) => {
                if (text) setReason(text);
                setError(null);
              }}
            />
          ) : null}
          {noReason ? null : (
            <TextField
              label={words?.label ?? t.reason}
              placeholder={words?.placeholder ?? t.reasonPh}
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
          )}
          <div className={dialog.actions}>
            <button type="button" data-first={noReason || undefined} className={dialog.cancel} disabled={busy} onClick={onClose}>
              {messages.common.cancel}
            </button>
            {danger ? (
              <button type="submit" className={dialog.delete} data-ready={ready} disabled={!ready} aria-busy={busy}>
                {button}
              </button>
            ) : (
              <Button type="submit" className={dialog.grow} disabled={!ready} aria-busy={busy}>
                {button}
              </Button>
            )}
          </div>
        </form>
      )}
    </DialogFrame>
  );
}
