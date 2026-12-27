'use client';

import { AREA_UNITS, type AreaUnit, PARTNER, partnerAnswerOk, type PartnerKind } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { useUnfinished } from '../../../lib/unfinished';
import { useRefresh } from '../_admin/useRefresh';
import guide from '../_customer/Guide.module.css';
import { LAND_ICON } from '../_developer/land-types';
import landForm from '../_developer/Land.module.css';
import { RUPEE } from '../_developer/money-types';
import { Rupees } from '../_developer/MoneyDialogs';
import find from '../_find/Find.module.css';
import styles from '../_locker/Locker.module.css';
import { NumberField } from '../_property/fields';
import property from '../_property/Property.module.css';
import { detailsText, type PartnerPage } from './partner-types';

/** "I want to invest" in a project, or "I have land" for a developer (P3 Investor, V4-7; Phase 7.7): a few words, and then the developer calls. */
export function AskPartner({ kind, id }: { kind: PartnerKind; id: string }) {
  const { messages } = usePreferences();
  const { partner } = messages;
  const t = partner.ask[kind];
  const toast = useToast();
  const path = `/partners/${kind === 'INVEST' ? 'projects' : 'companies'}/${id}`;
  const [data, setData] = useState<PartnerPage | null>(null);
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [again, setAgain] = useState(false);
  const load = useCallback(async () => {
    const res = await api<PartnerPage>(path);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (res.ok) setData(res.data);
  }, [path]);
  useRefresh(load);
  if (failed === 'gone')
    return (
      <EmptyState
        title={partner.gone}
        action={
          <Link href="/projects" prefetch={false} className={find.goFind}>
            {messages.locker.ask.find}
          </Link>
        }
      />
    );
  if (!data) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  const { asked } = data;
  const said = asked && detailsText(asked.details, messages);
  const sent = async () => {
    await load();
    setAgain(false);
    toast(partner.sent);
  };
  let body: ReactNode;
  if (data.own) body = <p className={styles.none}>{partner.own}</p>;
  else if (asked && !again)
    body = (
      <>
        <p className={styles.state}>
          <Badge tone="ok">{partner.sent}</Badge>
          {dateText(asked.at)}
        </p>
        {said ? <p className={property.nowText}>{said}</p> : null}
        {asked.details.words ? <p className={property.nowText}>{asked.details.words}</p> : null}
        <p className={styles.quiet}>{partner.next}</p>
        <div className={styles.acts}>
          {kind === 'LAND' ? (
            <Button variant="secondary" fullWidth onClick={() => setAgain(true)}>
              {partner.otherLand}
            </Button>
          ) : null}
        </div>
      </>
    );
  else body = <Form kind={kind} path={path} onSent={sent} />;
  return (
    <div className={`${styles.page} ${styles.narrow}`}>
      <section className={styles.card} aria-label={t.title}>
        <div className={styles.head}>
          <span className={styles.mark} aria-hidden="true">
            <Icon path={kind === 'INVEST' ? RUPEE : LAND_ICON} size={22} strokeWidth={1.9} />
          </span>
          <div>
            <h2>{data.project ?? data.company}</h2>
            <p>{data.project ? data.company : messages.panel.role.DEVELOPER}</p>
          </div>
        </div>
        {body}
        <Link href={kind === 'INVEST' ? `/projects/${id}` : `/builders/${id}`} prefetch={false} className={styles.link}>
          {kind === 'INVEST' ? messages.locker.ask.see : messages.project.seeCompany}
        </Link>
      </section>
      <p className={styles.quiet}>{partner.care}</p>
    </div>
  );
}

function Form({ kind, path, onSent }: { kind: PartnerKind; path: string; onSent: () => Promise<void> }) {
  const { messages } = usePreferences();
  const { partner, lands } = messages;
  const t = partner.ask[kind];
  const land = kind === 'LAND';
  const [words, setWords] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [place, setPlace] = useState('');
  const [size, setSize] = useState<number | null>(null);
  const [unit, setUnit] = useState<AreaUnit>('VIGHA');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  useUnfinished(words !== '' || amount !== null || place !== '' || size !== null, 'page', { hold: busy });
  const said = { words: words.trim() || null };
  const body = land ? { ...said, place: place.trim(), size, unit: size === null ? null : unit } : { ...said, amount };
  const wordsWrong = !partnerAnswerOk('words', said.words);
  const placeWrong = !partnerAnswerOk('place', place.trim());
  const good = !wordsWrong && (land ? !placeWrong && partnerAnswerOk('size', size) : partnerAnswerOk('amount', amount));
  const send = async () => {
    setBusy(true);
    setWrong(null);
    const res = await api(path, { method: 'POST', body });
    if (res.ok) return onSent();
    setBusy(false);
    setWrong(res.error.code === 'PARTNER_DAY_FULL' ? messages.locker.wrong.DAY : res.error.code === 'PARTNER_GONE' ? partner.gone : messages.locker.wrong.OTHER);
  };
  return (
    <div className={styles.acts}>
      <p className={property.nowText}>{t.sub}</p>
      {land ? (
        <>
          <TextField label={partner.place} star value={place} maxLength={120} autoComplete="off" placeholder={partner.placePh} error={place !== '' && placeWrong ? partner.placeWrong : undefined} onChange={(e) => setPlace(e.target.value)} />
          <div className={property.sizeRow}>
            <NumberField label={lands.size} value={size} decimals digits={8} error={partnerAnswerOk('size', size) ? undefined : lands.missing.size} onChange={setSize} />
            <SelectBox label={lands.unit} className={`${property.unit} ${landForm.unit}`} text={messages.property.units[unit]} value={unit} options={AREA_UNITS.map((u) => ({ value: u, label: messages.property.units[u] }))} onChange={(v) => setUnit(AREA_UNITS.find((u) => u === v) ?? 'VIGHA')} />
          </div>
        </>
      ) : (
        <Rupees label={partner.amount} value={amount} onChange={setAmount} />
      )}
      <TextArea label={partner.words} rows={4} value={words} maxLength={PARTNER.words} autoComplete="off" placeholder={t.wordsPh} onChange={(e) => setWords(e.target.value)} />
      <p className={styles.quiet}>{partner.share}</p>
      {wrong ? <OneLine className={guide.failed}>{wrong}</OneLine> : null}
      <Button fullWidth disabled={busy || !good} aria-busy={busy} onClick={() => void send()}>
        {partner.send}
      </Button>
    </div>
  );
}
