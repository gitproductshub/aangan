'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { ADD_ICON, initials } from '../../../lib/panel-nav';
import { DialogFrame } from '../_admin/DialogFrame';
import { Fact, InfoCard } from '../_admin/InfoCard';
import { useRefresh } from '../_admin/useRefresh';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { type ClaimAnswer, claimWrong, type CustomerLine, type PropertyClaims, wantsOf } from './customer-types';
import styles from './Customers.module.css';

/** So many stand there at once; the search finds the others. */
const SHOWN = 10;

/** "Jo pehle register kare, grahak uska" (V3-9; Phase 5.8): on the page of a property that this broker sells. Of another broker only who and when, never which customer. */
export function ClaimsCard({ listingId, open = true }: { listingId: string; /** Live: somebody can be registered now. */ open?: boolean }) {
  const { messages } = usePreferences();
  const t = messages.claims;
  const toast = useToast();
  const [claims, setClaims] = useState<PropertyClaims | null>(null);
  const [asking, setAsking] = useState(false);
  const [taken, setTaken] = useState<(ClaimAnswer & { name: string }) | null>(null);
  const load = useCallback(async () => {
    const res = await api<PropertyClaims>(`/broker/claims?listingId=${listingId}`);
    if (res.ok) setClaims(res.data);
  }, [listingId]);
  useRefresh(load);
  if (!claims?.may || (!open && claims.total === 0)) return null;
  const done = (answer: ClaimAnswer, name: string) => {
    setAsking(false);
    if (answer.state === 'TAKEN') setTaken({ ...answer, name });
    else toast(answer.state === 'SAME' ? t.same : t.done);
    void load();
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.title}>
      <h3 className={property.partTitle}>{claims.total > 0 ? `${t.title} (${claims.total})` : t.title}</h3>
      <p className={property.nowText}>{t.sub}</p>
      {claims.items.length > 0 ? (
        <ul className={styles.claims}>
          {claims.items.map((c) => (
            <li key={c.id}>
              <span>
                {c.customer ? <Link href={`/app/customers/${c.customer.id}`}>{c.customer.name}</Link> : <b>{c.mine ? t.gone : fill(t.of, { n: c.by })}</b>}
                <small>
                  {dateText(c.at)}, {timeText(c.at)}
                </small>
              </span>
              {c.mine ? <Badge tone="ok">{t.yours}</Badge> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <div className={property.acts}>
          <Act icon={ADD_ICON.customer} text={t.add} first onClick={() => setAsking(true)} />
        </div>
      ) : null}
      {asking ? <RegisterDialog path="/broker/claims" about={{ listingId }} onDone={done} onClose={() => setAsking(false)} /> : null}
      {taken ? <TakenCard answer={taken} name={taken.name} onClose={() => setTaken(null)} /> : null}
    </section>
  );
}

/** Somebody was first: which broker and when; or the company of the project knows them already (then nobody can register them; `words` say it). */
export function TakenCard({ answer: { state, by, at }, name, words, onClose }: { answer: ClaimAnswer; name: string; words?: { theirs: string; theirsSub: string }; onClose: () => void }) {
  const { messages } = usePreferences();
  const { claims: t } = messages;
  return (
    <InfoCard
      mark={initials(by ?? name)}
      name={state === 'THEIRS' && words ? words.theirs : t.taken}
      under={by || words ? <p className={styles.takenSub}>{by ? fill(t.takenSub, { n: by }) : words?.theirsSub}</p> : null}
      facts={
        <>
          <Fact label={messages.book.customer}>{name}</Fact>
          {by ? <Fact label={t.first}>{by}</Fact> : null}
          {at ? (
            <Fact label={t.at}>
              {dateText(at)}, {timeText(at)}
            </Fact>
          ) : null}
        </>
      }
      buttons={[
        <Button key="ok" fullWidth onClick={onClose}>
          {messages.common.close}
        </Button>,
      ]}
      onClose={onClose}
    />
  );
}

/** Which of his customers? One with a number: by it the database knows whether somebody else was first. `about`: for which property or project. */
export function RegisterDialog({ path, about, onDone, onClose }: { path: string; about?: object; onDone: (answer: ClaimAnswer, name: string) => void; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.claims;
  const [text, setText] = useState('');
  const [items, setItems] = useState<CustomerLine[] | null>(null);
  const [chosen, setChosen] = useState<CustomerLine | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = text.trim().length >= 2 ? text.trim() : '';
  useEffect(() => {
    let old = false;
    const timer = window.setTimeout(
      () =>
        void api<{ items: CustomerLine[] }>(`/broker/customers?limit=${SHOWN}${q ? `&q=${encodeURIComponent(q)}` : ''}`).then((res) => {
          // A slower, older answer (typed on meanwhile) never replaces a newer one.
          if (old) return;
          if (res.ok) setItems(res.data.items);
          else setError(messages.book.wrong.FAIL);
        }),
      q ? 300 : 0,
    );
    return () => {
      old = true;
      window.clearTimeout(timer);
    };
  }, [q, messages]);
  const go = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    const res = await api<ClaimAnswer>(path, { method: 'POST', body: { ...about, customerId: chosen.id } });
    if (res.ok) return onDone(res.data, chosen.name);
    setBusy(false);
    setError(claimWrong(res.error.code, messages));
  };
  return (
    <DialogFrame title={t.which} icon={ADD_ICON.customer} busy={busy} error={error} onClose={onClose}>
      <TextField label={messages.book.search} type="search" value={text} maxLength={60} autoComplete="off" onChange={(e) => setText(e.target.value)} />
      {items?.length === 0 ? (
        <p className={property.nowText}>{q ? t.nobody : messages.book.none}</p>
      ) : (
        <div role="radiogroup" aria-label={t.which} className={styles.choose}>
          {items?.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={chosen?.id === c.id} disabled={!c.phone} onClick={() => setChosen(c)}>
              <b>{c.name}</b>
              <small>{c.phone ? wantsOf(c, messages, locale) : messages.book.noPhone}</small>
            </button>
          ))}
        </div>
      )}
      <Link href="/app/customers/add" className={styles.newOne}>
        {messages.book.add}
      </Link>
      <Button fullWidth disabled={busy || !chosen} aria-busy={busy} onClick={() => void go()}>
        {t.go}
      </Button>
    </DialogFrame>
  );
}
