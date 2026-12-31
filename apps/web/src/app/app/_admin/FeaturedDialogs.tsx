'use client';

import { FEATURED_DAYS, isDemoDays } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { placeText } from '../../../components/project/project-look';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { addDays, dayDate, todayDay } from '../../../lib/date';
import dialog from '../Settings.module.css';
import admin from './Admin.module.css';
import { DaysPick } from './DaysPick';
import { DialogFrame } from './DialogFrame';
import { type AnySpot, FEATURED_OF, type FeaturedAsked, type FeaturedOf, type FeaturedSpot } from './featured-types';
import type { AdminListingLine } from './listing-types';
import { areaOf, nameOf } from './listing-types';
import { MemberSearch, SearchHelp } from './ListTools';
import type { AdminProjectLine } from './project-types';
import { ReasonDialog } from './ReasonDialog';
import { SpotMark } from './SpotMark';
import styles from './Featured.module.css';

interface Asks {
  onClose: () => void;
  onDone: (text: string) => void;
}
/** The days, and the date that comes out of them. */
function Days({ days, onDays }: { days: number | undefined; onDays: (days: number | undefined) => void }) {
  const t = usePreferences().messages.featured;
  return (
    <div>
      <DaysPick label={t.days} choices={[...FEATURED_DAYS]} value={days} onChange={onDays} />
      {days !== undefined && isDemoDays(days) ? <p className={styles.until}>{fill(t.until, { d: dayDate(addDays(todayDay(), days)) })}</p> : null}
    </div>
  );
}

/** "Make Featured": first which one, then for how long and why. */
export function FeaturedAdd({ onClose, onDone }: Asks) {
  const { messages, locale } = usePreferences();
  const { featured: t, admin: a, project } = messages;
  const [of, setOf] = useState<FeaturedOf>('property');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ key: string; items: AnySpot[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<AnySpot | null>(null);
  const [days, setDays] = useState<number | undefined>(7);
  const key = `/admin/${of === 'property' ? 'listings' : 'projects'}?${new URLSearchParams({ status: 'LIVE', limit: '10', ...(q && { q }) })}`;
  useEffect(() => {
    let active = true;
    void api<{ items: (AdminListingLine | AdminProjectLine)[] }>(key).then((res) => {
      if (!active) return;
      setFailed(!res.ok);
      if (res.ok) setFound({ key, items: res.data.items.map((line) => (of === 'property' ? { listing: line as AdminListingLine, project: null, owner: line.owner } : { listing: null, project: line as AdminProjectLine, owner: line.owner })) });
    });
    return () => {
      active = false;
    };
  }, [key, of]);
  const name = (s: AnySpot) => (s.listing ? nameOf(s.listing, messages, locale) : (s.project?.name ?? project.noName));
  const sub = (s: AnySpot) => [s.listing ? areaOf(s.listing, messages, locale) : s.project && placeText(s.project, locale), s.project?.owner.company ?? s.owner.fullName].filter(Boolean).join(' · ');
  if (picked) {
    return (
      <ReasonDialog
        title={t.add}
        sub={t.addSub}
        button={t.add}
        words={{ label: a.reason, placeholder: t.reasonPh }}
        blocked={days === undefined}
        send={(reason) => api('/admin/featured', { method: 'POST', body: { ...(picked.listing ? { listingId: picked.listing.id } : { projectId: picked.project?.id }), days, reason } })}
        onClose={onClose}
        onDone={() => onDone(t.added)}
      >
        <div className={styles.picked}>
          <SpotMark spot={picked} />
          <p>
            <b>{name(picked)}</b>
            <span>{sub(picked)}</span>
            <button type="button" onClick={() => setPicked(null)}>
              {t.another}
            </button>
          </p>
        </div>
        <Days days={days} onDays={setDays} />
      </ReasonDialog>
    );
  }
  const items = found?.key === key ? found.items : null;
  return (
    <DialogFrame title={t.add} busy={false} error={failed ? a.failed : null} onClose={onClose}>
      <p className={dialog.how}>{t.addSub}</p>
      <OptionGroup label={t.what} value={of} onChange={setOf} options={FEATURED_OF.map((value) => ({ value, label: t.of[value] }))} />
      <MemberSearch text={text} q={q} label={t.find} placeholder={t.find} className={`${admin.find} ${styles.find}`} onText={setText} onSearch={setQ} />
      <SearchHelp text={text} />
      {items?.length === 0 ? <p className={dialog.how}>{t.findNone}</p> : null}
      {items?.length ? (
        <ul className={`${admin.history} ${admin.results}`}>
          {items.map((s) => (
            <li key={s.listing?.id ?? s.project?.id}>
              <button type="button" className={`${dialog.device} ${admin.result}`} onClick={() => setPicked(s)}>
                <SpotMark spot={s} />
                <span className={dialog.deviceText}>
                  <span className={`${dialog.deviceName} ${admin.resultLine}`}>{name(s)}</span>
                  <span className={`${dialog.deviceSub} ${admin.resultLine}`}>{sub(s)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </DialogFrame>
  );
}

/** Other days, or an end now. */
export function FeaturedChange({ spot, stop, name, onClose, onDone }: Asks & { spot: FeaturedSpot; stop: boolean; name: string }) {
  const { featured: t } = usePreferences().messages;
  const [days, setDays] = useState<number | undefined>(stop ? 1 : undefined);
  return (
    <ReasonDialog title={stop ? t.stopTitle : t.changeTitle} sub={`${name}. ${stop ? t.stopSub : t.changeSub}`} button={stop ? t.stop : t.change} danger={stop} blocked={days === undefined} send={(reason) => api(`/admin/featured/${spot.id}/${stop ? 'end' : 'days'}`, { method: 'POST', body: stop ? { reason } : { days, reason } })} onClose={onClose} onDone={() => onDone(stop ? t.stopped : t.changed)}>
      {stop ? null : <Days days={days} onDays={setDays} />}
    </ReasonDialog>
  );
}

/** The answer to what support handed on. The member reads it in his ticket. */
export function FeaturedAnswer({ asked, yes, name, onClose, onDone }: Asks & { asked: FeaturedAsked; yes: boolean; name: string }) {
  const t = usePreferences().messages.featured;
  const [days, setDays] = useState<number | undefined>(7);
  return (
    <ReasonDialog title={yes ? t.yesTitle : t.noTitle} sub={`${name}. ${t.answerSub}`} button={yes ? t.yes : t.no} blocked={yes && days === undefined} words={{ label: t.answer, placeholder: t.answerPh }} ready={yes ? t.readyYes : t.readyNo} send={(reason) => api(`/admin/featured/asked/${asked.id}/${yes ? 'yes' : 'no'}`, { method: 'POST', body: yes ? { days, reason } : { reason } })} onClose={onClose} onDone={() => onDone(yes ? t.added : t.answered)}>
      {yes ? <Days days={days} onDays={setDays} /> : null}
    </ReasonDialog>
  );
}
