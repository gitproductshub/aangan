'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { cleanText, isPolicyEnglish, LIMITS, type PolicyDoc, policyPoints, type PolicySide, policyTooLong } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import dialog from '../Settings.module.css';
import admin from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { adminErrorText } from './member-types';
import styles from './Policy.module.css';
import { blanksIn, type PolicyDraft } from './policy-types';

/**
 * One section of the Terms / Privacy, written in English only (owner, 23/12/2026): the server adds Hindi and Gujarati.
 * `english` null = a new section at the end. Saves into the draft only; members see nothing.
 */
export function SectionDialog({
  doc,
  index,
  count,
  english: englishNow,
  rev: revNow,
  onClose,
  onRemove,
  onSaved,
}: {
  doc: PolicyDoc;
  index: number;
  /** Sections of this text now. */
  count: number;
  english: PolicySide | null;
  rev: number;
  onClose: () => void;
  onRemove: () => void;
  onSaved: (draft: PolicyDraft) => void;
}) {
  const { messages } = usePreferences();
  const t = messages.policyEdit;
  // As it was when it opened: changed meanwhile in another window = the server refuses the save (rev), nothing is overwritten.
  const [{ english, rev }] = useState({ english: englishNow, rev: revNow });
  const start = { heading: english?.heading ?? '', text: english?.points.join('\n') ?? '' };
  const [typed, setTyped] = useState(start);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now: PolicySide = { heading: cleanText(typed.heading), points: policyPoints(typed.text) };
  const changed = now.heading !== start.heading || now.points.join('\n') !== start.text;
  const ready = changed && isPolicyEnglish(now);
  const long = policyTooLong(now);
  const blanks = blanksIn(now.heading, ...now.points);
  const type = (part: Partial<typeof typed>) => {
    setTyped((old) => ({ ...old, ...part }));
    setError(null);
  };

  const send = (change: 'save' | 'add' | 'up' | 'down', body: object = {}) =>
    api<PolicyDraft>('/admin/policy/draft', { method: 'POST', body: { rev, doc, change, index, ...body } });
  const go = async (change: 'save' | 'add' | 'up' | 'down') => {
    setBusy(true);
    setError(null);
    const res = await send(change, change === 'save' || change === 'add' ? { english: now } : {});
    if (res.ok) {
      leaving.current = null;
      return onSaved(res.data);
    }
    setBusy(false);
    setError(adminErrorText(messages, res));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !busy) void go(english ? 'save' : 'add');
  };

  // Left with the Back button while something was typed: it goes into the draft instead of being lost.
  const leaving = useRef<(() => void) | null>(null);
  useEffect(() => {
    leaving.current = ready && !busy ? () => void send(english ? 'save' : 'add', { english: now }) : null;
  });
  useEffect(() => () => leaving.current?.(), []);

  const close = () => {
    leaving.current = null;
    onClose();
  };
  const askClose = () => {
    if (asking) return;
    if (changed) setAsking(true);
    else close();
  };

  return (
    <>
      <DialogFrame title={english ? fill(t.section, { n: index + 1 }) : t.newSection} wide busy={busy} error={error} onClose={askClose}>
        <form onSubmit={submit} noValidate className={admin.stack}>
          <p className={dialog.how}>{t.englishOnly}</p>
          <div lang="en" className={styles.fields}>
            <TextField
              label={t.heading}
              value={typed.heading}
              maxLength={LIMITS.policyHeading}
              autoComplete="off"
              onChange={(e) => type({ heading: e.target.value })}
              error={long === 'heading' ? t.longHeading : undefined}
            />
            <TextArea
              label={t.pointsLabel}
              help={t.pointsHelp}
              value={typed.text}
              rows={8}
              onChange={(e) => type({ text: e.target.value })}
              error={long === 'points' ? t.longPoints : undefined}
            />
          </div>
          {blanks.length > 0 ? <p className={admin.flag}>{fill(t.blanks, { b: blanks.join(', ') })}</p> : null}
          <div className={styles.foot}>
            {english ? (
              <div className={styles.tools}>
                <button type="button" className={admin.small} disabled={busy || changed || index === 0} onClick={() => void go('up')}>
                  {t.up}
                </button>
                <button type="button" className={admin.small} disabled={busy || changed || index === count - 1} onClick={() => void go('down')}>
                  {t.down}
                </button>
                <button
                  type="button"
                  className={`${admin.small} ${styles.remove}`}
                  disabled={busy || changed || count === 1}
                  onClick={onRemove}
                >
                  {t.remove}
                </button>
              </div>
            ) : null}
            <div className={`${dialog.actions} ${styles.save}`}>
              <button type="button" className={dialog.cancel} disabled={busy} onClick={askClose}>
                {messages.common.cancel}
              </button>
              <Button type="submit" className={dialog.grow} disabled={!ready || busy} aria-busy={busy}>
                {busy ? messages.common.loading : t.save}
              </Button>
            </div>
          </div>
        </form>
      </DialogFrame>
      {asking ? <ConfirmDialog title={t.leaveTitle} sub={t.leaveSub} stay={t.stay} leave={t.leave} onStay={() => setAsking(false)} onLeave={close} /> : null}
    </>
  );
}
