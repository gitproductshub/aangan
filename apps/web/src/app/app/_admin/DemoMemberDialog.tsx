'use client';

import { useState } from 'react';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { Choices } from './Choices';
import { DaysPick } from './DaysPick';
import styles from './Demo.module.css';
import type { DemoRow } from './demo-types';
import { ReasonDialog } from './ReasonDialog';

type Change = 'give' | 'add' | 'less' | 'end' | 'activate';
const DAY_MS = 24 * 60 * 60 * 1000;
const needsDays = (c: Change | null) => c === 'give' || c === 'add' || c === 'less';

/** One member's own demo (P1 Demo): longer, shorter, end now, give again, make Active. With a reason and the authenticator code. */
export function DemoMemberDialog({ member, onClose, onDone }: { member: DemoRow; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.demo;
  const toast = useToast();
  const [change, setChange] = useState<Change | null>(null);
  const [days, setDays] = useState<number | undefined>();
  const running = member.status === 'DEMO';
  const endsAt = running && member.demoEndsAt ? new Date(member.demoEndsAt).getTime() : null;
  const options: Change[] = running ? ['add', 'less', 'end', 'activate'] : ['give', 'activate'];

  // Said before the button is pressed: until when the demo runs then.
  const until = !needsDays(change) || days === undefined ? null : new Date((change === 'give' || endsAt === null ? Date.now() : endsAt) + (change === 'less' ? -days : days) * DAY_MS);
  const tooShort = until !== null && until.getTime() <= Date.now();
  const sub = running && member.demoEndsAt ? fill(t.endsOn, { d: dateText(member.demoEndsAt) }) : member.demoEndsAt ? fill(t.endedOn, { d: dateText(member.demoEndsAt) }) : t.ended;

  return (
    <ReasonDialog
      title={fill(t.changeTitle, { name: member.fullName })}
      sub={`${sub}. ${t.changeSub}`}
      button={t.changeDo}
      blocked={change === null || (needsDays(change) && days === undefined) || tooShort}
      send={(reason) => api(`/admin/members/${member.id}/demo`, { method: 'POST', body: { change, reason, ...(needsDays(change) ? { days } : {}) } })}
      onClose={onClose}
      onDone={() => {
        toast(t.changed);
        onDone();
      }}
    >
      <Choices
        label={t.change}
        value={change}
        options={options.map((c) => ({ value: c, title: t.changes[c][0] ?? '', sub: t.changes[c][1] ?? '' }))}
        onChange={(c) => {
          setChange(c);
          setDays(undefined);
        }}
      />
      {needsDays(change) ? <DaysPick key={change} label={t.howMany} value={days} onChange={setDays} /> : null}
      {until ? (
        <OneLine className={tooShort ? styles.tooShort : styles.until} role="status">
          {tooShort ? t.errShort : fill(t.runsTill, { d: dateText(until.toISOString()) })}
        </OneLine>
      ) : null}
    </ReasonDialog>
  );
}
