'use client';

import { STAFF_DAYS } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { Chip, ChipGroup } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill, type Locale, LOCALE_NAMES, LOCALES } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText, timeText } from '../../../lib/date';
import { lookWasOver } from '../../../lib/look';
import { SECTION_ICON } from '../../../lib/panel-nav';
import { endUnfinished } from '../../../lib/unfinished';
import { whenText } from '../_admin/member-types';
import { ReasonDialog } from '../_admin/ReasonDialog';
import property from '../_property/Property.module.css';
import support from '../_support/Support.module.css';
import { openAnew } from '../TestBar';
import styles from './Care.module.css';
import type { CareHelp, CareMemberFull } from './care-types';

const EYE = 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0-4 0M21 12c-2.400 4-5.400 6-9 6s-6.600-2-9-6c2.400-4 5.400-6 9-6s6.600 2 9 6';
const OUT = 'M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12l-3-3M18 15l3-3';
const UNLINK = 'M17 22v-2M9 15l6-6M11 6l.5-.5a5 5 0 0 1 7 7l-.5.5M13 18l-.5.5a5 5 0 0 1-7-7l.5-.5M20 17h2M2 7h2M7 2v2';
const GIFT = 'M3 9a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.500 8a2.500 2.500 0 0 1 0-5C10 3 12 8 12 8s2-5 4.500-5a2.500 2.500 0 0 1 0 5';
const PAUSE = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M10 9v6M14 9v6';
const KEY = 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6l9-6';
const DAY_MS = 86_400_000;
const DAYS = Array.from({ length: STAFF_DAYS }, (_, i) => i + 1);

/** The steps, with the address of each on the server. */
const PATH = { code: 'code', look: 'look', open: 'open', logOut: 'log-out', google: 'google-off', freeDays: 'free-days', suspend: 'suspend', again: 'open-again' } as const;
type Step = keyof typeof PATH;
const MARK: Record<Step, string> = { code: KEY, look: EYE, open: SECTION_ICON.approvals, logOut: OUT, google: UNLINK, freeDays: GIFT, suspend: PAUSE, again: SECTION_ICON.approvals };

/** What staff may do for this member (P7 "Member"; Phase 9.6): only what their rights and the state of the account allow, each with a reason. */
export function HelpCard({ member, help, onDone }: { member: CareMemberFull; help: CareHelp; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const { memberHelp: t, admin: a, look } = messages;
  const toast = useToast();
  const [step, setStep] = useState<Step | null>(null);
  const [words, setWords] = useState<Locale>(locale);
  const [days, setDays] = useState<number>();
  useEffect(() => {
    if (lookWasOver()) toast(look.over);
  }, [toast, look]);
  // One after the other: what opens the account, his screens, the login, the days, the hold. A text = why it is not theirs.
  const { code } = help;
  const wait = code?.waitUntil ? fill(code.why === 'WRONG' ? t.codeWrong : t.codeMany, { t: timeText(code.waitUntil) }) : null;
  const rows: [Step, true | string][] = [
    ...(help.open ? [['open', help.open === 'YES' || t.openAdmin] as [Step, true | string]] : []),
    ...(help.openAgain ? [['again', help.openAgain === 'YES' || t.againAdmin] as [Step, true | string]] : []),
    ...(code ? [['code', wait ?? true] as [Step, true | string]] : []),
    ...(help.look ? [['look', true] as [Step, true]] : []),
    ...(help.logOut ? [['logOut', true] as [Step, true]] : []),
    ...(help.google ? [['google', true] as [Step, true]] : []),
    ...(help.freeDays ? [['freeDays', help.freeDays === 'YES' || t.given] as [Step, true | string]] : []),
    ...(help.suspend ? [['suspend', true] as [Step, true]] : []),
  ];
  if (rows.length === 0) return null;
  const asksDays = step === 'freeDays' || step === 'suspend';
  const lastCode = code?.sentAt ? fill(code.used ? t.codeUsed : t.codeLast, { d: whenText(a, code.sentAt) }) : t.codeNone;
  const open = (next: Step) => {
    setDays(undefined);
    setStep(next);
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-label={t.title}>
      <h2 className={property.partTitle}>{t.title}</h2>
      <p className={styles.quiet}>{t.sub}</p>
      <ul className={styles.helps}>
        {rows.map(([key, may]) => {
          const inside = (
            <>
              <span className={styles.helpMark} aria-hidden="true">
                <Icon path={MARK[key]} size={19} strokeWidth={2} />
              </span>
              <span className={styles.helpText}>
                <b>{t[key][0]}</b>
                {may === true ? key === 'code' ? <small>{lastCode}</small> : null : <small>{may}</small>}
              </span>
            </>
          );
          return (
            <li key={key}>
              {may === true ? (
                <button type="button" data-danger={key === 'suspend' || undefined} onClick={() => open(key)}>
                  {inside}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
                </button>
              ) : (
                <div>{inside}</div>
              )}
            </li>
          );
        })}
      </ul>
      {step ? (
        <ReasonDialog
          key={step}
          title={t[step][0] ?? ''}
          sub={t[step][1] ?? ''}
          button={step === 'look' ? t.lookOpen : step === 'code' ? t.codeSend : (t[step][0] ?? '')}
          danger={step === 'suspend'}
          blocked={asksDays && days === undefined}
          send={(reason) => api(`/care/members/${member.id}/${PATH[step]}`, { method: 'POST', body: { reason, ...(asksDays && { days }), ...(step === 'code' && { locale: words }) } })}
          onClose={() => setStep(null)}
          onDone={() => {
            // From here on this browser shows the member's screens.
            if (step === 'look') return void endUnfinished().then(() => openAnew('/app'));
            setStep(null);
            toast({ name: member.fullName, text: t.done[step] });
            onDone();
          }}
        >
          {step === 'code' ? (
            <div className={styles.days}>
              <p className={support.label}>{t.codeIn}</p>
              <OptionGroup label={t.codeIn} options={LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value].label }))} value={words} onChange={setWords} />
            </div>
          ) : null}
          {asksDays ? (
            <div className={styles.days}>
              <p className={support.label}>{t.days}</p>
              <ChipGroup label={t.days}>
                {DAYS.map((d) => (
                  <Chip key={d} selected={days === d} onClick={() => setDays(d)}>
                    {d}
                  </Chip>
                ))}
              </ChipGroup>
              {step === 'suspend' && days ? <p className={styles.quiet}>{fill(a.opensOn, { d: dateText(new Date(Date.now() + days * DAY_MS).toISOString()) })}</p> : null}
            </div>
          ) : null}
        </ReasonDialog>
      ) : null}
    </section>
  );
}
