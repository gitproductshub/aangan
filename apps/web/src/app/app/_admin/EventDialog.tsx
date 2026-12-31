'use client';

import { useEffect, useRef, useState } from 'react';
import { cleanText, EVENT_KINDS, type EventKind, isBannerLink, isBannerText, LIMITS } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { Switch } from '../../../components/Switch';
import { TextField } from '../../../components/TextField';
import { api, type ApiResult } from '../../../lib/api';
import { minuteText, typeDay } from '../../../lib/date';
import { upload } from '../../../lib/upload';
import { NOTHING, type Three } from '../_content/content-types';
import { WordsDialog } from '../_content/WordsDialog';
import { type Entry, nameIn } from '../_property/property-types';
import { ADD_ICON } from '../../../lib/panel-nav';
import { type AdminEvent, type EventTime, FESTIVALS, isRightDay, momentsOf, timeOf, wrongTime } from './event-types';
import styles from './Events.module.css';
import { type ChosenPhoto, PhotoPick } from './PhotoPick';

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => i * 30);

const three = (names?: { en: string; hi: string | null; gu: string | null }): Three => (names ? { en: names.en, hi: names.hi ?? '', gu: names.gu ?? '' } : NOTHING);

/** A new offer, expo or seminar, or one that is changed: when and where above, its words in three languages below. */
export function EventDialog({ event, onClose, onDone }: { event?: AdminEvent; onClose: () => void; onDone: () => void }) {
  const { messages, locale } = usePreferences();
  const { events: t, banners: b, site } = messages;
  const [kind, setKind] = useState<EventKind>(event?.kind ?? 'OFFER');
  const [time, setTime] = useState<EventTime>(() => timeOf(event));
  const [by, setBy] = useState(event?.by ?? '');
  const [cityId, setCityId] = useState(event?.cityId ?? '');
  const [place, setPlace] = useState(event?.place ?? '');
  const [link, setLink] = useState(event?.link ?? '');
  const [shown, setShown] = useState(event?.shown ?? true);
  const [photo, setPhoto] = useState<ChosenPhoto | null>(null);
  const [cities, setCities] = useState<Entry[]>([]);
  const [left, setLeft] = useState<Partial<Record<'first' | 'last' | 'by' | 'place' | 'link', true>>>({});
  /** Added already; only the photo did not arrive: the next try goes on from there. */
  const added = useRef(event?.id);
  useEffect(() => {
    void api<Entry[]>('/lists/CITY').then((res) => res.ok && setCities(res.data));
  }, []);

  const wrong = wrongTime(kind, time);
  const may = (text: string, most: number) => cleanText(text) === '' || isBannerText(text, most);
  const linkOk = link === '' || isBannerLink(link);
  const start = timeOf(event);
  const changed = !event || photo !== null || kind !== event.kind || JSON.stringify(time) !== JSON.stringify(start) || cleanText(by) !== (event.by ?? '') || cityId !== (event.cityId ?? '') || cleanText(place) !== (event.place ?? '') || link !== (event.link ?? '') || shown !== event.shown;
  const send = async ([title, about]: Three[]): Promise<ApiResult<unknown>> => {
    const body = { kind, title, about, by: cleanText(by) || null, cityId: cityId || null, place: cleanText(place) || null, ...momentsOf(kind, time), link: link || null };
    const res = await api<{ id: string }>(added.current ? `/admin/events/${added.current}` : '/admin/events', { method: 'POST', body });
    if (!res.ok) return res;
    const id = (added.current ??= res.data.id);
    if (photo) {
      const sent = await upload(`/admin/events/${id}/photo`, photo.body, () => undefined);
      if (!sent.ok) return sent;
    }
    return shown === (event?.shown ?? false) ? res : api(`/admin/events/${id}/${shown ? 'on' : 'off'}`, { method: 'POST' });
  };
  const day = (which: 'first' | 'last') => {
    const text = time[which];
    const said = left[which] || text.length === 10;
    const order = which === 'last' && wrong === 'order' && (kind === 'OFFER' || said);
    return (
      <TextField
        label={which === 'first' ? t.firstDay : t.lastDay}
        placeholder="DD/MM/YYYY"
        value={text}
        inputMode="numeric"
        autoComplete="off"
        onChange={(e) => setTime({ ...time, [which]: typeDay(e.target.value) })}
        onBlur={() => setLeft({ ...left, [which]: true })}
        help={which === 'last' ? t.dayHelp : undefined}
        error={said && text !== '' && !isRightDay(text) ? t.dayWrong : order ? t.lastWrong : undefined}
      />
    );
  };
  const hour = (which: 'from' | 'until') => (
    <div>
      <p className={styles.label}>{which === 'from' ? t.startsAt : t.endsAt}</p>
      <SelectBox className={styles.select} label={which === 'from' ? t.startsAt : t.endsAt} text={minuteText(time[which])} value={String(time[which])} options={[...new Set([...HALF_HOURS, time[which]])].sort((a, c) => a - c).map((m) => ({ value: String(m), label: minuteText(m) }))} onChange={(m) => setTime({ ...time, [which]: Number(m) })} />
    </div>
  );
  const everywhere = site.program.everywhere;
  const places = [{ value: '', label: everywhere }, ...cities.map((c) => ({ value: c.id, label: nameIn(c, locale) }))];
  return (
    <WordsDialog
      title={event ? t.changeTitle : t.add}
      icon={ADD_ICON.visit}
      button={messages.staff.save}
      blocked={wrong !== null || !may(by, LIMITS.bannerSmall) || !may(place, LIMITS.eventPlace) || !linkOk}
      changed={changed}
      ready={kind === 'OFFER' ? { label: t.ready, list: FESTIVALS } : undefined}
      fields={[
        { label: b.title_, most: LIMITS.eventTitle, start: three(event?.title) },
        { label: t.about, most: LIMITS.eventAbout, rows: 4, start: three(event?.about) },
      ]}
      top={
        <div className={styles.top}>
          <div className={styles.whole}>
            <p className={styles.label}>{t.kind}</p>
            <OptionGroup label={t.kind} value={kind} onChange={setKind} options={EVENT_KINDS.map((value) => ({ value, label: site.program.kinds[value] }))} />
          </div>
          {day('first')}
          {day('last')}
          {kind === 'OFFER' ? null : (
            <>
              {hour('from')}
              {hour('until')}
            </>
          )}
          <div>
            <p className={styles.label}>{t.city}</p>
            <SelectBox className={styles.select} label={t.city} text={places.find((c) => c.value === cityId)?.label ?? (event?.city ? nameIn(event.city, locale) : '')} value={cityId} options={places} onChange={setCityId} />
          </div>
          <TextField label={t.place} value={place} maxLength={LIMITS.eventPlace} autoComplete="off" onChange={(e) => setPlace(e.target.value)} onBlur={() => setLeft({ ...left, place: true })} help={b.mayBeEmpty} error={left.place && !may(place, LIMITS.eventPlace) ? b.short : undefined} />
          <TextField label={t.by} value={by} maxLength={LIMITS.bannerSmall} autoComplete="off" onChange={(e) => setBy(e.target.value)} onBlur={() => setLeft({ ...left, by: true })} help={b.mayBeEmpty} error={left.by && !may(by, LIMITS.bannerSmall) ? b.short : undefined} />
          <TextField
            label={b.link}
            placeholder="/projects"
            value={link}
            maxLength={LIMITS.bannerLink}
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            onChange={(e) => {
              // Copied from the browser: only the page, so the link still works when the website gets another address.
              const [typed, own] = [e.target.value.trim(), window.location.origin];
              setLink(typed === own ? '/' : typed.startsWith(`${own}/`) ? typed.slice(own.length) : typed);
            }}
            onBlur={() => setLeft({ ...left, link: true })}
            help={t.linkHelp}
            error={left.link && !linkOk ? b.linkHint : undefined}
          />
          <PhotoPick first={false} picture={photo?.url ?? event?.photo?.small} empty={<Icon path={ADD_ICON.visit} size={24} />} words={{ photoAdd: b.photoAdd, photoNext: b.photoNext, photoHelp: t.photoHelp }} onChoose={setPhoto} />
          <Switch label={b.onSite} on={shown} onText={b.on} offText={b.off} onChange={setShown} />
        </div>
      }
      send={send}
      onClose={onClose}
      onDone={onDone}
    />
  );
}
