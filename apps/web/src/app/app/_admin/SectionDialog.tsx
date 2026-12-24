'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  cleanText,
  isPolicyEnglish,
  isPolicySection,
  LIMITS,
  POLICY_LOCALES,
  type PolicyDoc,
  type PolicyLocale,
  policyPoints,
  type PolicySection,
  type PolicySide,
  policySideReady,
  policyTooLong,
  samePolicySection,
} from '@aangan/validation';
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
import { Choices } from './Choices';
import { DialogFrame } from './DialogFrame';
import { adminErrorText } from './member-types';
import styles from './Policy.module.css';
import { blanksIn, needs, type PolicyDraft } from './policy-types';

type Typed = Record<PolicyLocale, { heading: string; text: string }>;
const each = <T,>(make: (l: PolicyLocale) => T): Record<PolicyLocale, T> => ({ en: make('en'), hi: make('hi'), gu: make('gu') });
const nothing: PolicySide = { heading: '', points: [] };
const EMPTY: PolicySection = { en: nothing, hi: nothing, gu: nothing };

/**
 * One section of the Terms / Privacy (owner, 23/12/2026). First the way to write it: "auto" = only English, the server adds Hindi
 * and Gujarati; "own" = all three by hand, so it never depends on the translator. `section` null = a new section at the end:
 * nothing is picked yet. Saves into the draft only; members see nothing.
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
  const need = section && needs(section);
  const [way, setWay] = useState<'auto' | 'own' | null>(section && (need === 'rest' ? 'own' : 'auto'));
  const [typed, setTyped] = useState<Typed>(() => each((l) => ({ heading: start[l].heading, text: start[l].points.join('\n') })));
  /** Phone: the language on the screen. */
  const [language, setLanguage] = useState<PolicyLocale>(locale);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now = each((l): PolicySide => ({ heading: cleanText(typed[l].heading), points: policyPoints(typed[l].text) }));
  const languages: readonly PolicyLocale[] = way === 'own' ? POLICY_LOCALES : way === 'auto' ? ['en'] : [];
  // "Automatic" sends only the English, so only the English counts.
  const written: PolicySection = way === 'own' ? now : { ...start, en: now.en };
  const changed = !samePolicySection(written, start);
  const valid = way === 'own' ? isPolicySection(now) : way === 'auto' && isPolicyEnglish(now.en);
  // A section that still needs a language can be saved as it is: "Automatic" then fills it in.
  const ready = valid && (changed || (way === 'auto' && (need === 'translation' || need === 'rest')));
  const body = way === 'own' ? { section: now } : { english: now.en };
  const empty = languages.filter((l) => !policySideReady(now[l]));
  const uneven = languages.length > 1 && empty.length === 0 && languages.some((l) => now[l].points.length !== now.en.points.length);
  const blanks = blanksIn(...languages.flatMap((l) => [now[l].heading, ...now[l].points]));

  const send = (change: 'save' | 'add' | 'up' | 'down', body: object = {}) =>
    api<PolicyDraft>('/admin/policy/draft', { method: 'POST', body: { rev, doc, change, index, ...body } });
  const go = async (change: 'save' | 'add' | 'up' | 'down') => {
    setBusy(true);
    setError(null);
    const res = await send(change, change === 'save' || change === 'add' ? body : {});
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

  // Taken away without a question (the login ended) while something was typed: it goes into the draft instead of being lost.
  const leaving = useRef<(() => void) | null>(null);
  useEffect(() => {
    leaving.current = ready && changed && !busy ? () => void send(section ? 'save' : 'add', body) : null;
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
      <DialogFrame title={section ? fill(t.section, { n: index + 1 }) : t.newSection} wide={way === 'own' ? 'languages' : 'text'} busy={busy} error={error} onClose={askClose} onLeave={close} leaveText={changed ? { title: t.leaveTitle, sub: t.leaveSub, stay: t.stay, leave: t.leave } : undefined} asking={asking}>
        <form onSubmit={submit} noValidate className={admin.stack}>
          <div className={styles.ways}>
            <Choices
              label={t.way}
              value={way}
              options={[
                { value: 'auto', title: t.auto, sub: t.autoSub },
                { value: 'own', title: t.own, sub: t.ownSub },
              ]}
              onChange={(v) => {
                setWay(v);
                setError(null);
              }}
            />
          </div>
          {way === 'own' ? (
            <div className={styles.phoneOnly}>
              <OptionGroup label={t.language} value={language} onChange={setLanguage} options={POLICY_LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l].label }))} />
            </div>
          ) : null}
          {way ? (
            <div className={styles.fields}>
              {languages.map((l) => {
                const long = policyTooLong(now[l]);
                const name = { l: LOCALE_NAMES[l].label };
                const type = (part: Partial<Typed[PolicyLocale]>) => {
                  setTyped((old) => ({ ...old, [l]: { ...old[l], ...part } }));
                  setError(null);
                };
                return (
                  <div key={l} lang={l} className={styles.side} data-shown={way === 'auto' || l === language}>
                    <TextField
                      label={fill(t.heading, name)}
                      value={typed[l].heading}
                      maxLength={LIMITS.policyHeading}
                      autoComplete="off"
                      onChange={(e) => type({ heading: e.target.value })}
                      error={long === 'heading' ? t.longHeading : undefined}
                    />
                    <TextArea
                      label={fill(t.pointsLabel, name)}
                      help={t.pointsHelp}
                      value={typed[l].text}
                      rows={8}
                      onChange={(e) => type({ text: e.target.value })}
                      error={long === 'points' ? t.longPoints : undefined}
                    />
                  </div>
                );
              })}
            </div>
          ) : null}
          {way === 'own' && changed && empty.length > 0 ? <p className={admin.flag}>{fill(t.stillEmpty, { l: empty.map((l) => LOCALE_NAMES[l].label).join(', ') })}</p> : null}
          {uneven ? <p className={admin.flag}>{t.uneven}</p> : null}
          {blanks.length > 0 ? <p className={admin.flag}>{fill(t.blanks, { b: blanks.join(', ') })}</p> : null}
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
