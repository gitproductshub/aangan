'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '../../../components/Chip';
import { ListFooter } from '../../../components/ListFooter';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { ADD_ICON } from '../../../lib/panel-nav';
import { FIRST, useList } from '../_admin/useList';
import { RegisterDialog, TakenCard } from '../_customers/ClaimsCard';
import { type ClaimAnswer, claimWrong } from '../_customers/customer-types';
import { STATE_TONE, VISIT_TONE, visitText } from '../_enquiry/enquiry-types';
import { UNIT_TONE } from '../_projects/unit-types';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import styles from './Sales.module.css';
import { salesWords, type SellerCustomer } from './sales-types';

/** Whom a broker brings to the project of a builder or a developer (V3-9; Phase 6.7, 7.10): first to register has them; name and number go to the company with one tap, then he reads how it goes on. */
export function SellerCustomers({ id, company, developer = false, active }: { /** The agreement. */ id: string; company: string; developer?: boolean; active: boolean }) {
  const { messages } = usePreferences();
  const { claims, enquiry, projects } = messages;
  const t = salesWords(messages, developer).customers;
  const toast = useToast();
  const path = `/agreements/${id}/customers`;
  const [place, setPlace] = useState(FIRST);
  const [adding, setAdding] = useState(false);
  const [taken, setTaken] = useState<{ answer: ClaimAnswer; name: string } | null>(null);
  const [giving, setGiving] = useState<{ id: string; name: string } | null>(null);
  const list = useList<SellerCustomer>(path, place, setPlace);
  if (!list.items || (!active && list.items.length === 0)) return null;
  const added = (answer: ClaimAnswer, name: string) => {
    setAdding(false);
    if (answer.state === 'TAKEN' || answer.state === 'THEIRS') setTaken({ answer, name });
    else toast(answer.state === 'SAME' ? claims.same : claims.done);
    void list.load();
  };
  const give = async (): Promise<string | null> => {
    const res = await api(`${path}/${giving?.id}/give`, { method: 'POST', body: {} });
    void list.load();
    if (!res.ok) return claimWrong(res.error.code, messages);
    toast(t.given);
    setGiving(null);
    return null;
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.title}>
      <h3 className={property.partTitle}>{t.title}</h3>
      <p className={property.nowText}>{t.sub}</p>
      {list.items.length > 0 ? (
        <>
          <ul className={styles.people}>
            {list.items.map(({ id: claim, customer, at, givenAt, now }) => (
              <li key={claim}>
                <div className={styles.dealTop}>
                  <span>
                    {customer ? <Link href={`/app/customers/${customer.id}`}>{customer.name}</Link> : <b>{claims.gone}</b>}
                    <small>{givenAt ? fill(t.givenOn, { d: dateText(givenAt) }) : `${dateText(at)}, ${timeText(at)}`}</small>
                    {givenAt ? null : <small>{t.waits}</small>}
                  </span>
                  {!givenAt && active && customer ? (
                    <button type="button" className={styles.give} aria-label={`${t.give}: ${customer.name}`} onClick={() => setGiving({ id: claim, name: customer.name })}>
                      {t.give}
                    </button>
                  ) : now ? (
                    <Badge tone={STATE_TONE[now.status]}>{enquiry.states[now.status]}</Badge>
                  ) : null}
                </div>
                {now && (now.visit || now.units.length > 0) ? (
                  <p className={styles.steps}>
                    {now.visit ? <Badge tone={VISIT_TONE[now.visit.state]}>{now.visit.state === 'AGREED' ? fill(t.visit, { d: visitText(now.visit.at) }) : enquiry.visit.chip[now.visit.state]}</Badge> : null}
                    {now.units.map((u) => (
                      <Badge key={u.name} tone={UNIT_TONE[u.status]}>
                        {u.name}: {projects.units.state[u.status]}
                      </Badge>
                    ))}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          <ListFooter {...list.pager} />
        </>
      ) : null}
      {active ? (
        <div className={property.acts}>
          <Act icon={ADD_ICON.customer} text={claims.add} first onClick={() => setAdding(true)} />
        </div>
      ) : null}
      {adding ? <RegisterDialog path={path} onDone={added} onClose={() => setAdding(false)} /> : null}
      {taken ? <TakenCard {...taken} words={t} onClose={() => setTaken(null)} /> : null}
      {giving ? <AskCard title={fill(t.giveAsk[0] ?? '', { n: giving.name })} sub={fill(t.giveAsk[1] ?? '', { b: company })} button={t.give} yes={give} onClose={() => setGiving(null)} /> : null}
    </section>
  );
}
