'use client';

import { useState } from 'react';
import { ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { indiaTime, weekdayName } from '../../../lib/date';
import { ADD_ICON } from '../../../lib/panel-nav';
import { TICK } from '../_admin/ControlTable';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import { type EnquiryFull, isAhead, visitText, wrongText } from './enquiry-types';
import styles from './Enquiry.module.css';
import { VisitDialog } from './VisitDialog';

const CALENDAR = ADD_ICON.visit;

/** "Site visit booking" (P5): one proposes a time, the other one says yes or gives another one. */
export function VisitCard({
  enquiry: e,
  open: up,
  path = `/enquiries/${e.id}`,
  words,
  sure = false,
  start = false,
  onChanged,
}: {
  enquiry: Pick<EnquiryFull, 'id' | 'name' | 'side' | 'visit'>;
  /** The property or project is still there to be seen. */
  open: boolean;
  /** Where the answers go; a company has its own address for them (Phase 6.5). */
  path?: string;
  words?: Partial<Messages['enquiry']['visit']>;
  /** Written down by the company: agreed on the phone, nobody has to answer here. */
  sure?: boolean;
  /** "Book a visit" was tapped before the number was open: go straight on. */
  start?: boolean;
  onChanged: () => Promise<void>;
}) {
  const { messages, locale } = usePreferences();
  const t = { ...messages.enquiry.visit, ...words };
  const toast = useToast();
  const [asking, setAsking] = useState<'time' | 'off' | null>(start ? 'time' : null);
  const [busy, setBusy] = useState(false);
  const { visit } = e;
  const n = e.name ?? '';
  const next = isAhead(visit) ? visit : null;
  // Nobody to meet, or nothing to see any more.
  const open = e.name !== null && up;
  const answer = async (yes: boolean): Promise<string | null> => {
    const res = await api(`${path}/visit/answer`, { method: 'POST', body: { at: visit?.at, yes } });
    await onChanged();
    if (!res.ok) return wrongText(res.error.code, messages.enquiry.wrong);
    toast(yes ? t.agreed : t.offDone);
    setAsking(null);
    return null;
  };
  const yes = async () => {
    setBusy(true);
    const wrong = await answer(true);
    setBusy(false);
    if (wrong) toast(wrong);
  };
  if (!open && !next) return null;
  const line = next
    ? next.state === 'AGREED' ? t.fixed : fill(next.mine ? t.waits : t.wants, { n })
    : visit
      ? fill(visit.state === 'OFF' ? t.off : visit.state === 'AGREED' ? t.over : t.silent, { d: visitText(visit.at) })
      : e.side === 'out' ? t.none : fill(t.noneIn, { n });
  const answers = next?.state === 'ASKED' && !next.mine;
  const other = !visit ? (e.side === 'out' ? t.book : t.propose) : next ? t.other : t.again;
  return (
    <section className={`${property.card} ${property.part}`} aria-label={e.side === 'out' ? t.title : t.titleIn}>
      <h3 className={property.partTitle}>{e.side === 'out' ? t.title : t.titleIn}</h3>
      {next ? (
        <p className={`${styles.when} ${next.state === 'AGREED' ? styles.fixed : ''}`}>
          <small>{weekdayName(indiaTime(next.at).day, locale, 'long')}</small>
          <b>{visitText(next.at)}</b>
        </p>
      ) : null}
      <p className={property.nowText}>{line}</p>
      <div className={property.acts}>
        {answers ? <Act icon={TICK} text={t.yes} first disabled={busy} onClick={() => void yes()} /> : null}
        {open ? <Act icon={CALENDAR} text={other} first={!next} onClick={() => setAsking('time')} /> : null}
        {next ? <Act icon={ICON.close} text={answers ? t.no : t.callOff} red onClick={() => setAsking('off')} /> : null}
      </div>
      {asking === 'time' ? (
        <VisitDialog
          path={path}
          title={other}
          send={t.send}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            toast(sure ? t.agreed : t.sent);
            void onChanged();
          }}
        />
      ) : null}
      {asking === 'off' ? <AskCard danger title={t.offAsk} sub={fill(t.offSub, { n })} button={answers ? t.no : t.callOff} yes={() => answer(false)} onClose={() => setAsking(null)} /> : null}
    </section>
  );
}
