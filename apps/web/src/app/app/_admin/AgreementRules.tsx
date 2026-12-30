'use client';

import { AANGAN_LINE_LENGTH, AGREEMENT_KINDS, type AgreementKindName, isAanganLine, isAnswerDays } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { Switch } from '../../../components/Switch';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import styles from './AgreementRules.module.css';
import look from './Listings.module.css';
import { NumberSetting } from './ListingSettings';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

const LANGS = ['en', 'hi', 'gu'] as const;
type AanganLine = Record<(typeof LANGS)[number], string>;
/** Answer of GET /admin/agreement-rules. */
interface Rules {
  days: number;
  line: AanganLine;
  off: AgreementKindName[];
}
const send = (change: Partial<Rules>) => (reason: string) => api('/admin/agreement-rules', { method: 'POST', body: { ...change, reason } });

/**
 * Aangan control > "Rules for agreements" (V4-1, V4-5, V4-6; Phase 10.8): the days to answer, Aangan's own line in three languages, and which kinds may be
 * made. Three cards, each with its own Save and "Reset to default". It is only about new ones: a record that stands is never changed.
 */
export function AgreementRules() {
  const { messages } = usePreferences();
  const t = messages.agreementRules;
  const [rules, setRules] = useState<(Rules & { defaults: Rules }) | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Rules & { defaults: Rules }>('/admin/agreement-rules');
    setFailed(!res.ok);
    if (res.ok) setRules(res.data);
  }, []);
  useRefresh(load);
  if (!rules) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const { defaults } = rules;
  return (
    <div className={styles.page}>
      <KindsCard now={rules.off} standard={defaults.off} onSaved={() => void load()} />
      <div className={styles.side}>
        <NumberSetting
          title={t.days}
          sub={t.daysSub}
          label={t.daysLabel}
          hint={t.daysHint}
          ask={t.daysAsk}
          askSub={t.daysAskSub}
          now={rules.days}
          standard={defaults.days}
          usual={[2, 3, 5, 7, 14]}
          allowed={isAnswerDays}
          words={(n) => (n === 1 ? t.daysOne : fill(t.daysN, { n }))}
          send={(days, reason) => send({ days })(reason)}
          onSaved={() => void load()}
        >
          <Link href="/app/agreements" className={`${settings.row} ${settings.link} ${look.toAll}`}>
            {t.records}
            <Icon path={ICON.chevronRight} size={16} />
          </Link>
        </NumberSetting>
        <LineCard now={rules.line} standard={defaults.line} onSaved={() => void load()} />
      </div>
    </div>
  );
}

function KindsCard({ now, standard, onSaved }: { now: AgreementKindName[]; standard: AgreementKindName[]; onSaved: () => void }) {
  const { messages } = usePreferences();
  const t = messages.agreementRules;
  const { on: onText, off: offText } = messages.security;
  const toast = useToast();
  const [changed, setChanged] = useState<AgreementKindName[] | null>(null);
  const [asking, setAsking] = useState(false);
  const off = changed ?? now;
  const other = (a: AgreementKindName[], b: AgreementKindName[]) => AGREEMENT_KINDS.filter((k) => a.includes(k) !== b.includes(k));
  const dirty = other(off, now).length > 0;
  useUnfinished(dirty, 'page');
  const state = (list: AgreementKindName[], k: AgreementKindName) => (list.includes(k) ? offText : onText);
  const done = () => {
    setChanged(null);
    setAsking(false);
    onSaved();
  };
  return (
    <section className={`${settings.card} ${styles.card}`} aria-label={t.kindsTitle}>
      <p className={settings.heading}>{t.kindsTitle}</p>
      <p className={settings.sub}>{t.kindsSub}</p>
      <ul className={styles.kinds}>
        {AGREEMENT_KINDS.map((kind) => (
          <li key={kind}>
            <Switch label={t.kinds[kind][0] ?? kind} on={!off.includes(kind)} onText={onText} offText={offText} onChange={(on) => setChanged(on ? off.filter((k) => k !== kind) : [...off, kind])} />
            <p>{t.kinds[kind][1]}</p>
          </li>
        ))}
      </ul>
      <Button fullWidth disabled={!dirty} onClick={() => setAsking(true)}>
        {t.kindsSave}
      </Button>
      <ResetToDefault sub={t.kindsAskSub} lines={other(now, standard).map((k) => ({ label: t.kinds[k][0] ?? k, now: state(now, k), standard: state(standard, k) }))} send={send({ off: standard })} onDone={done} />
      {asking ? (
        <ReasonDialog
          title={t.kindsAsk}
          sub={`${other(off, now).map((k) => `${t.kinds[k][0]}: ${state(off, k)}`).join(', ')}. ${t.kindsAskSub}`}
          button={t.kindsSave}
          send={send({ off })}
          onClose={() => setAsking(false)}
          onDone={() => {
            toast(messages.settings.saved);
            done();
          }}
        />
      ) : null}
    </section>
  );
}

function LineCard({ now, standard, onSaved }: { now: AanganLine; standard: AanganLine; onSaved: () => void }) {
  const { messages } = usePreferences();
  const t = messages.agreementRules;
  const toast = useToast();
  const [changed, setChanged] = useState<Partial<AanganLine>>({});
  const [asking, setAsking] = useState(false);
  const line = { ...now, ...changed };
  const dirty = LANGS.some((lang) => line[lang].trim() !== now[lang]);
  const good = LANGS.every((lang) => isAanganLine(line[lang]));
  useUnfinished(dirty, 'page');
  const done = () => {
    setChanged({});
    setAsking(false);
    onSaved();
  };
  return (
    <section className={`${settings.card} ${styles.card}`} aria-label={t.line}>
      <p className={settings.heading}>{t.line}</p>
      <p className={settings.sub}>{t.lineSub}</p>
      <div className={styles.texts}>
        {LANGS.map((lang) => (
          <TextArea key={lang} lang={lang} label={t.langs[lang]} rows={3} value={line[lang]} maxLength={AANGAN_LINE_LENGTH[1]} error={isAanganLine(line[lang]) ? undefined : t.lineHint} onChange={(e) => setChanged({ ...changed, [lang]: e.target.value })} />
        ))}
      </div>
      <p className={look.note} role="note">
        {t.lineNote}
      </p>
      <Button fullWidth disabled={!dirty || !good} onClick={() => setAsking(true)}>
        {t.lineSave}
      </Button>
      <ResetToDefault sub={t.lineAskSub} lines={LANGS.filter((lang) => now[lang] !== standard[lang]).map((lang) => ({ label: t.langs[lang], now: now[lang], standard: standard[lang] }))} send={send({ line: standard })} onDone={done} />
      {asking ? (
        <ReasonDialog
          title={t.lineAsk}
          sub={t.lineAskSub}
          button={t.lineSave}
          send={send({ line })}
          onClose={() => setAsking(false)}
          onDone={() => {
            toast(messages.settings.saved);
            done();
          }}
        />
      ) : null}
    </section>
  );
}
