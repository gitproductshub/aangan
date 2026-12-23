'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { cleanText, isPolicySection, LIMITS, POLICY_LOCALES, type PolicyDoc, type PolicyLocale, policyPoints, type PolicySection, policyTooLong, samePolicySection } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { fill, LOCALE_NAMES } from '../../../i18n/config';
import { api } from '../../../lib/api';
import dialog from '../Settings.module.css';
import admin from './Admin.module.css';
import { DialogFrame } from './DialogFrame';
import { adminErrorText } from './member-types';
import styles from './Policy.module.css';
import { blanksIn, type PolicyDraft } from './policy-types';

type Typed = Record<PolicyLocale, { heading: string; text: string }>;
const EMPTY: PolicySection = { en: { heading: '', points: [] }, hi: { heading: '', points: [] }, gu: { heading: '', points: [] } };
const each = <T,>(make: (l: PolicyLocale) => T) => Object.fromEntries(POLICY_LOCALES.map((l) => [l, make(l)])) as Record<PolicyLocale, T>;

/**
 * One section of the Terms / Privacy in all three languages: side by side on a computer, one after the other (tabs) on a
 * phone. `section` null = a new one at the end. Saves into the draft only; members see nothing.
 */
export function SectionDialog({
  doc,
  index,
  count,
  section: sectionNow,
  rev: revNow,
  onClose,
  onRemove,
  onSaved,
}: {
  doc: PolicyDoc;
  index: number;
  /** Sections of this text now. */
  count: number;
  section: PolicySection | null;
  rev: number;
  onClose: () => void;
  onRemove: () => void;
  onSaved: (draft: PolicyDraft) => void;
}) {
  const { messages, locale } = usePreferences();
  const t = messages.policyEdit;
  // As it was when it opened: changed meanwhile in another window = the server refuses the save (rev), nothing is overwritten.
  const [{ section, rev }] = useState({ section: sectionNow, rev: revNow });
  const start = section ?? EMPTY;
  const [typed, setTyped] = useState<Typed>(() => each((l) => ({ heading: start[l].heading, text: start[l].points.join('\n') })));
  const [language, setLanguage] = useState<PolicyLocale>(locale);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now = each((l) => ({ heading: cleanText(typed[l].heading), points: policyPoints(typed[l].text) }));
  const changed = !samePolicySection(now, start);
  const ready = changed && isPolicySection(now);

  const send = (change: 'save' | 'add' | 'up' | 'down', body: object = {}) =>
    api<PolicyDraft>('/admin/policy/draft', { method: 'POST', body: { rev, doc, change, index, ...body } });
  const go = async (change: 'save' | 'add' | 'up' | 'down') => {
    setBusy(true);
    setError(null);
    const res = await send(change, change === 'save' || change === 'add' ? { section: now } : {});
    if (res.ok) {
      leaving.current = null;
      return onSaved(res.data);
    }
    setBusy(false);
    setError(adminErrorText(messages, res));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !busy) void go(section ? 'save' : 'add');
  };

  // Left with the Back button while something was typed: it goes into the draft instead of being lost.
  const leaving = useRef<(() => void) | null>(null);
  useEffect(() => {
    leaving.current = ready && !busy ? () => void send(section ? 'save' : 'add', { section: now }) : null;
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
      <DialogFrame title={section ? fill(t.section, { n: index + 1 }) : t.newSection} wide busy={busy} error={error} onClose={askClose}>
        <form onSubmit={submit} noValidate className={admin.stack}>
          <div className={styles.phoneOnly}>
            <OptionGroup label={t.language} value={language} onChange={setLanguage} options={POLICY_LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l].label }))} />
          </div>
          <div className={styles.sides}>
            {POLICY_LOCALES.map((l) => {
              const long = policyTooLong(now[l]);
              const blanks = blanksIn(now[l].heading, ...now[l].points);
              const set = (part: Partial<Typed[PolicyLocale]>) => {
                setTyped((old) => ({ ...old, [l]: { ...old[l], ...part } }));
                setError(null);
              };
              return (
                <div key={l} lang={l} className={styles.side} data-shown={l === language}>
                  <TextField
                    label={fill(t.heading, { l: LOCALE_NAMES[l].label })}
                    value={typed[l].heading}
                    maxLength={LIMITS.policyHeading}
                    autoComplete="off"
                    onChange={(e) => set({ heading: e.target.value })}
                    error={long === 'heading' ? t.longHeading : undefined}
                  />
                  <TextArea
                    label={fill(t.pointsLabel, { l: LOCALE_NAMES[l].label })}
                    help={t.pointsHelp}
                    value={typed[l].text}
                    rows={8}
                    onChange={(e) => set({ text: e.target.value })}
                    error={long === 'points' ? t.longPoints : undefined}
                  />
                  {blanks.length > 0 ? <p className={admin.flag}>{fill(t.blanks, { b: blanks.join(', ') })}</p> : null}
                </div>
              );
            })}
          </div>
          <div className={styles.foot}>
            {section ? (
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
                {t.save}
              </Button>
            </div>
          </div>
        </form>
      </DialogFrame>
      {asking ? <ConfirmDialog title={t.leaveTitle} sub={t.leaveSub} stay={t.stay} leave={t.leave} onStay={() => setAsking(false)} onLeave={close} /> : null}
    </>
  );
}
