'use client';

import { isPrivatePage, isTicketText, LIMITS, PERSON_COMPLAINTS, type PersonComplaint, TICKET_CATEGORIES, type TicketCategory } from '@aangan/validation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { OWN_VERSION } from '../../../lib/app-version';
import { dateText, timeText } from '../../../lib/date';
import { lastError } from '../../../lib/last-error';
import { REFRESH_EVENT } from '../../../lib/live';
import { useSupport } from '../../../lib/support-hours';
import { TALK } from '../../../lib/page-icons';
import type { AccountRole } from '../../../lib/panel-nav';
import { TICK } from '../_admin/ControlTable';
import { DialogFrame } from '../_admin/DialogFrame';
import { Fact, InfoCard, StateLine } from '../_admin/InfoCard';
import find from '../_find/Find.module.css';
import property from '../_property/Property.module.css';
import { PictureRow } from './PictureRow';
import styles from './Support.module.css';
import { categoryOf, ticketWrong } from './support-types';
import { usePictures } from './usePictures';

interface Made {
  id: string;
  number: number;
  messageId: string;
  answerBy: string;
}
interface Known {
  people: { id: string; name: string; role: AccountRole }[];
  stars: boolean;
}

/** "Report a problem" (Common p4): what it is about, what happened, pictures if he likes. The page, the phone and the error number go along by themselves. */
export function ReportProblem({ page, onClose }: { /** Where he was. */ page: string; onClose: () => void }) {
  const { support: t, panel, complaints } = useMessages();
  const toast = useToast();
  const [chosen, setCategory] = useState<TicketCategory | null>(() => categoryOf(page));
  const off = useSupport()?.off ?? [];
  // Switched off by Super Admin: he chooses another one.
  const category = chosen && off.includes(chosen) ? null : chosen;
  const [words, setWords] = useState('');
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  // About a person: whom he knows here, and what it is (Phase 9.9).
  const [known, setKnown] = useState<Known | null>(null);
  const [what, setWhat] = useState<PersonComplaint | null>(null);
  const [about, setAbout] = useState('');
  const person = category === 'MEMBER';
  useEffect(() => {
    if (person) void api<Known>('/my-tickets/people').then((res) => res.ok && setKnown(res.data));
  }, [person]);
  const pictures = usePictures();
  const closed = isPrivatePage(page);
  const right = isTicketText(words) && (!person || what !== null);

  const send = async () => {
    if (!category || !right) return;
    setBusy(true);
    setError(null);
    const res = await api<Made>('/my-tickets', { method: 'POST', body: { category, words: words.trim(), page, errorCode: lastError(), appVersion: OWN_VERSION.version, ...(person && what && { complaint: { kind: what, ...(what !== 'RATING' && about && { aboutId: about }) } }) } });
    if (!res.ok) {
      setBusy(false);
      return setError(ticketWrong(t, res.error.code));
    }
    const all = await pictures.send(res.data.id, res.data.messageId);
    setBusy(false);
    setMade(res.data);
    window.dispatchEvent(new Event(REFRESH_EVENT));
    if (!all) toast(t.someFailed);
  };

  if (made)
    return (
      <InfoCard
        mark={<Icon path={TICK} size={24} strokeWidth={2.4} />}
        name={fill(t.sentTitle, { n: made.number })}
        under={<StateLine tone="ok" text={t.sent} />}
        facts={<Fact label={t.answerBy}>{`${dateText(made.answerBy)}, ${timeText(made.answerBy)}`}</Fact>}
        buttons={[
          <Link key="see" href={`/app/my-tickets/${made.id}`} className={`${find.goFind} ${styles.see}`} onClick={onClose}>
            {t.see}
          </Link>,
        ]}
        onClose={onClose}
      >
        <p className={styles.hint}>{t.sentSub}</p>
      </InfoCard>
    );
  return (
    <DialogFrame title={t.report} icon={TALK} busy={busy} error={error} onClose={onClose}>
      <div>
        <p className={styles.label}>{t.about}</p>
        <div role="group" aria-label={t.about} className={styles.kinds}>
          {TICKET_CATEGORIES.filter((kind) => !off.includes(kind)).map((kind) => (
            <button key={kind} type="button" aria-pressed={category === kind} className={property.pick} disabled={busy} onClick={() => setCategory(kind)}>
              {t.kinds[kind]}
            </button>
          ))}
        </div>
      </div>
      {person ? (
        <>
          <div>
            <p className={styles.label}>{complaints.what}</p>
            <ChipGroup label={complaints.what}>
              {PERSON_COMPLAINTS.filter((k) => k !== 'RATING' || known?.stars).map((k) => (
                <Chip key={k} selected={what === k} disabled={busy} onClick={() => setWhat(k)}>
                  {complaints.kinds[k]}
                </Chip>
              ))}
            </ChipGroup>
          </div>
          {what && what !== 'RATING' ? (
            <div>
              <p className={styles.label}>{t.who}</p>
              <SelectBox className={styles.whom} label={t.who} text={known?.people.find((p) => p.id === about)?.name ?? t.whoOther} value={about} options={[{ value: '', label: t.whoOther }, ...(known?.people ?? []).map((p) => ({ value: p.id, label: `${p.name}, ${panel.role[p.role]}` }))]} onChange={setAbout} />
              <p className={styles.hint}>{about ? t.whoSecret : t.whoWrite}</p>
            </div>
          ) : null}
        </>
      ) : null}
      <TextArea label={t.words} rows={4} style={{ minHeight: 108 }} value={words} placeholder={t.wordsPh} maxLength={LIMITS.ticketWords} autoComplete="off" disabled={busy} error={left && words !== '' && !isTicketText(words) ? t.wordsShort : undefined} onBlur={() => setLeft(true)} onChange={(e) => setWords(e.target.value)} />
      {closed ? <p className={styles.hint}>{t.noPicture}</p> : <PictureRow pictures={pictures} disabled={busy} />}
      <p className={styles.hint}>{t.sends}</p>
      <Button fullWidth disabled={!category || !right || busy} aria-busy={busy} onClick={() => void send()}>
        {t.send}
      </Button>
    </DialogFrame>
  );
}
