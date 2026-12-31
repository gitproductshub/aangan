'use client';

import { type FormEvent, type ReactNode, useState } from 'react';
import { cleanLines, isHelpText } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Chip } from '../../../components/Chip';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { TwoFactorCode } from '../../../components/TwoFactor';
import { TextField } from '../../../components/TextField';
import { fill, type Locale, LOCALE_NAMES, LOCALES } from '../../../i18n/config';
import { api, type ApiResult } from '../../../lib/api';
import admin from '../_admin/Admin.module.css';
import { DialogFrame } from '../_admin/DialogFrame';
import { adminErrorText } from '../_admin/member-types';
import policy from '../_admin/Policy.module.css';
import dialog from '../Settings.module.css';
import styles from './Content.module.css';
import type { Three } from './content-types';

interface Field {
  label: string;
  most: number;
  /** So many lines; without it one line. */
  rows?: number;
  start: Three;
  /** Aangan's own words: one button brings them back. */
  ours?: Three;
  /** What is wrong with a text; without it: long enough and not too long. */
  wrong?: (text: string, l: Locale) => string | null;
  /** The languages it has; without it all three. */
  only?: readonly Locale[];
}

/**
 * Words in the three languages: side by side on a computer, one at a time on a phone. English first; one button fills in Hindi and Gujarati to be
 * read and corrected, so it also works by hand when the translator is off.
 */
export function WordsDialog({
  title,
  icon,
  fields,
  top,
  bottom,
  ready: titles,
  button,
  blocked = false,
  changed: other = false,
  send,
  onClose,
  onDone,
}: {
  title: string;
  icon: string;
  fields: Field[];
  top?: ReactNode;
  bottom?: (texts: Three[]) => ReactNode;
  /** Words for the first field to choose from, in all three languages at once. */
  ready?: { label: string; list: readonly Three[] };
  button: string;
  /** What stands in `top` is not complete yet. */
  blocked?: boolean;
  /** ... or was changed. */
  changed?: boolean;
  send: (texts: Three[]) => Promise<ApiResult<unknown>>;
  onClose: () => void;
  onDone: () => void;
}) {
  const { messages, locale } = usePreferences();
  const t = messages.helpContent;
  const [texts, setTexts] = useState<Three[]>(() => fields.map((f) => f.start));
  const [language, setLanguage] = useState<Locale>(locale);
  const [left, setLeft] = useState<string[]>([]);
  const [busy, setBusy] = useState<'save' | 'fill' | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The server wants the authenticator code first; null = not asked. */
  const [code, setCode] = useState<string | null>(null);

  const has = (f: Field | undefined, l: Locale) => !f?.only || f.only.includes(l);
  const ok = (i: number, l: Locale) => {
    const [f, text] = [fields[i], cleanLines(texts[i]?.[l] ?? '')];
    return !has(f, l) || (f?.wrong ? f.wrong(text, l) === null : isHelpText(text, f?.most ?? 0));
  };
  const done = (l: Locale) => fields.every((_, i) => ok(i, l));
  const empty = LOCALES.filter((l) => !done(l));
  const changed = other || fields.some((f, i) => LOCALES.some((l) => cleanLines(texts[i]?.[l] ?? '') !== f.start[l]));
  const ready = empty.length === 0 && changed && !blocked && !busy;

  const fillIn = async () => {
    setBusy('fill');
    setError(null);
    const res = await api<{ hi: string[]; gu: string[] }>('/help-content/translate', { method: 'POST', body: { texts: texts.map((x) => cleanLines(x.en)) } });
    setBusy(null);
    if (!res.ok) return setError(adminErrorText(messages, res));
    setTexts((old) => old.map((x, i) => ({ en: x.en, hi: res.data.hi[i] ?? x.hi, gu: res.data.gu[i] ?? x.gu })));
    if (language === 'en') setLanguage('hi');
  };
  const save = async () => {
    setBusy('save');
    setError(null);
    const res = await send(texts.map((x) => ({ en: cleanLines(x.en), hi: cleanLines(x.hi), gu: cleanLines(x.gu) })));
    if (res.ok) return onDone();
    setBusy(null);
    if (res.error.code === 'TWO_FACTOR_REQUIRED') return setCode('');
    setError(adminErrorText(messages, res));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) void save();
  };
  const confirm = async (value: string) => {
    setBusy('save');
    setError(null);
    const res = await api('/admin/2fa/confirm', { method: 'POST', body: { code: value } });
    setCode(res.ok ? null : '');
    if (res.ok) return save();
    setBusy(null);
    setError(adminErrorText(messages, res));
  };
  const notOurs = fields.some((f, i) => f.ours && LOCALES.some((l) => has(f, l) && cleanLines(texts[i]?.[l] ?? '') !== f.ours?.[l]));

  if (code !== null) {
    return (
      <DialogFrame title={title} icon={icon} busy={busy !== null} error={error} onClose={onClose}>
        <p className={`${dialog.how} ${admin.how}`}>{messages.admin.codeSub}</p>
        <TwoFactorCode
          value={code}
          onChange={(v) => {
            setCode(v);
            if (v) setError(null);
          }}
          onSubmit={(v) => void confirm(v)}
          busy={busy !== null}
          button={messages.admin.confirm}
        />
      </DialogFrame>
    );
  }

  return (
    <DialogFrame title={title} icon={icon} wide="languages" busy={busy !== null} error={error} onClose={onClose}>
      <form onSubmit={submit} noValidate className={admin.stack}>
        {top}
        {titles?.list.length ? (
          <div>
            <p className={styles.label}>{titles.label}</p>
            <div className={styles.chips}>
              {titles.list.map((one) => (
                <Chip key={one.en} selected={texts[0]?.en === one.en} onClick={() => setTexts((old) => [one, ...old.slice(1)])}>
                  {one[locale]}
                </Chip>
              ))}
            </div>
          </div>
        ) : null}
        <div className={policy.phoneOnly}>
          <OptionGroup label={messages.policyEdit.language} value={language} onChange={setLanguage} options={LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l].label }))} />
        </div>
        <div className={policy.fields}>
          {LOCALES.map((l) => (
            <div key={l} lang={l} className={policy.side} data-shown={l === language}>
              {fields.map((f, i) => {
                const { label, most, rows } = f;
                if (!has(f, l)) return null;
                const key = `${i}${l}`;
                const value = texts[i]?.[l] ?? '';
                const same = {
                  label: `${label} (${LOCALE_NAMES[l].label})`,
                  value,
                  onBlur: () => setLeft((old) => [...old, key]),
                  error: f.wrong ? f.wrong(cleanLines(value), l) ?? undefined : left.includes(key) && value !== '' && !ok(i, l) ? (cleanLines(value).length > most ? fill(t.long, { n: most }) : t.short) : undefined,
                };
                const type = (next: string) => {
                  setTexts((old) => old.map((x, at) => (at === i ? { ...x, [l]: next } : x)));
                  setError(null);
                };
                return rows ? <TextArea key={key} {...same} rows={rows} onChange={(e) => type(e.target.value)} /> : <TextField key={key} {...same} maxLength={most} autoComplete="off" onChange={(e) => type(e.target.value)} />;
              })}
            </div>
          ))}
        </div>
        <button type="button" className={`${admin.small} ${styles.fill}`} disabled={!done('en') || busy !== null} aria-busy={busy === 'fill'} onClick={() => void fillIn()}>
          {busy === 'fill' ? messages.common.loading : t.fillIn}
        </button>
        {notOurs ? (
          <button type="button" className={`${admin.small} ${styles.fill}`} disabled={busy !== null} onClick={() => setTexts((old) => old.map((x, i) => fields[i]?.ours ?? x))}>
            {messages.ownTexts.ours}
          </button>
        ) : null}
        {bottom?.(texts)}
        {empty.length > 0 && empty.length < LOCALES.length ? <p className={admin.flag}>{fill(messages.policyEdit.stillEmpty, { l: empty.map((l) => LOCALE_NAMES[l].label).join(', ') })}</p> : null}
        <div className={`${dialog.actions} ${styles.actions}`}>
          <button type="button" className={dialog.cancel} disabled={busy !== null} onClick={onClose}>
            {messages.common.cancel}
          </button>
          <Button type="submit" className={dialog.grow} disabled={!ready} aria-busy={busy === 'save'}>
            {busy === 'save' ? messages.common.loading : button}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
